import { query, queryOne } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { asyncHandler } from './http.js';
import { dateRange, datePredicate } from './date-filters.js';
import { authorizedTeamIds, authorizedWorkspaceIds, authorizedProductIds } from './access.js';

export function registerMetricsRoutes(router) {
  router.get(
    '/metrics',
    requireAuth,
    requireRoles('product_owner', 'project_manager'),
    asyncHandler(async (req, res) => {
      const { from, to } = dateRange(req, 'Metrics period');
      const workspaceIds = await authorizedWorkspaceIds(req.user);
      const productIds = await authorizedProductIds(req.user);
      if (!workspaceIds.length || !productIds.length) {
        const error = new Error('Não tem acesso a um espaço de trabalho autorizado');
        error.status = 403;
        throw error;
      }
      const submittedPeriod = datePredicate('p.data_submissao', from, to);
      const decidedPeriod = datePredicate('p.decidido_em', from, to);
      const assignmentPeriod = datePredicate('rf.incluida_em', from, to);
      const featurePeriod = datePredicate('f.criada_em', from, to);
      const votePeriod = datePredicate('v.data_hora', from, to);
      const submitted = Number((await queryOne(
        `SELECT COUNT(*) AS c FROM pedidos p
       WHERE p.produto_id IN (${productIds.map(() => '?').join(',')}) ${submittedPeriod.sql}`,
        [...productIds, ...submittedPeriod.params],
      )).c);
      const pending = Number((await queryOne(
        `SELECT COUNT(*) AS c FROM pedidos p
       WHERE p.produto_id IN (${productIds.map(() => '?').join(',')})
         AND p.estado = 'PENDENTE_ANALISE' ${submittedPeriod.sql}`,
        [...productIds, ...submittedPeriod.params],
      )).c);
      const admitted = Number((await queryOne(
        `SELECT COUNT(*) AS c FROM pedidos p
       WHERE p.produto_id IN (${productIds.map(() => '?').join(',')})
         AND p.estado = 'ADMITIDO_ANALISE' ${decidedPeriod.sql}`,
        [...productIds, ...decidedPeriod.params],
      )).c);
      const rejected = Number((await queryOne(
        `SELECT COUNT(*) AS c FROM pedidos p
       WHERE p.produto_id IN (${productIds.map(() => '?').join(',')})
         AND p.estado = 'REJEITADO' ${decidedPeriod.sql}`,
        [...productIds, ...decidedPeriod.params],
      )).c);
      const leadTime = await queryOne(
        `SELECT AVG(TIMESTAMPDIFF(SECOND, p.data_submissao, p.decidido_em)) / 86400 AS average
       FROM pedidos p
       WHERE p.produto_id IN (${productIds.map(() => '?').join(',')})
         AND p.decidido_em IS NOT NULL ${decidedPeriod.sql}`,
        [...productIds, ...decidedPeriod.params],
      );
      const completionPeriod = datePredicate('f.data_conclusao', from, to);
      const cycleTime = await queryOne(
        `SELECT AVG(TIMESTAMPDIFF(SECOND, f.data_inicio, f.data_conclusao)) / 86400 AS average
       FROM funcionalidades f
       WHERE f.espaco_id IN (${workspaceIds.map(() => '?').join(',')})
         AND f.data_inicio IS NOT NULL AND f.data_conclusao IS NOT NULL ${completionPeriod.sql}`,
        [...workspaceIds, ...completionPeriod.params],
      );
      const featuresPerRelease = (
        await query(
          `SELECT r.nome AS name, COUNT(f.id) AS c
         FROM releases r
         LEFT JOIN release_funcionalidades rf
           ON rf.release_id = r.id AND rf.retirada_em IS NULL ${assignmentPeriod.sql}
         LEFT JOIN funcionalidades f ON f.id = rf.funcionalidade_id
           AND f.espaco_id IN (${workspaceIds.map(() => '?').join(',')})
         WHERE r.produto_id IN (${productIds.map(() => '?').join(',')})
         GROUP BY r.id`,
          [...assignmentPeriod.params, ...workspaceIds, ...productIds],
        )
      ).map((r) => ({ name: r.name, c: Number(r.c) }));
      const teamIds = await authorizedTeamIds(req.user);
      if (!teamIds.length) return res.status(403).json({ error: 'Não pertence a uma equipa autorizada' });
      const workload = (
        await query(
          `SELECT COALESCE(e.nome, 'Sem equipa') AS team, COUNT(*) AS c,
           SUM(COALESCE(f.estimativa_esforco,0)) AS points
         FROM funcionalidades f
         LEFT JOIN equipas e ON e.id = f.equipa_id
         WHERE f.espaco_id IN (
           SELECT em.espaco_id FROM espaco_membros em WHERE em.utilizador_id = ?
         ) ${featurePeriod.sql}
         GROUP BY e.nome`,
          [req.user.id, ...featurePeriod.params],
        )
      ).map((r) => ({ team: r.team, c: Number(r.c), points: Number(r.points) }));
      const votesTotal = Number((await queryOne(
        `SELECT COUNT(*) AS c FROM votos v
       JOIN pedidos p ON p.id = v.pedido_id
       WHERE p.produto_id IN (${productIds.map(() => '?').join(',')}) ${votePeriod.sql}`,
        [...productIds, ...votePeriod.params],
      )).c);
      const progress = await queryOne(
        `SELECT COUNT(DISTINCT f.id) AS total,
         COUNT(DISTINCT CASE WHEN f.estado = 'CONCLUIDA' THEN f.id END) AS done
       FROM funcionalidades f
       JOIN release_funcionalidades rf
         ON rf.funcionalidade_id = f.id AND rf.retirada_em IS NULL
       JOIN releases r ON r.id = rf.release_id
       WHERE f.espaco_id IN (${workspaceIds.map(() => '?').join(',')})
         AND r.produto_id IN (${productIds.map(() => '?').join(',')})
         ${from ? 'AND r.data_fim >= ?' : ''}
         ${to ? 'AND r.data_inicio <= ?' : ''}`,
        [...workspaceIds, ...productIds, ...(from ? [from] : []), ...(to ? [to] : [])],
      );
      const releaseFeatureCount = featuresPerRelease.reduce((total, row) => total + row.c, 0);
      const workloadCount = workload.reduce((total, row) => total + row.c, 0);
      const leadTimeDays = leadTime.average == null ? null : Number(Number(leadTime.average).toFixed(1));
      const cycleTimeDays = cycleTime.average == null ? null : Number(Number(cycleTime.average).toFixed(1));
      const progressTotal = Number(progress.total);
      const decisions = admitted + rejected;
      res.json({
        from,
        to,
        hasData: Boolean(
          submitted || decisions || releaseFeatureCount || workloadCount || votesTotal ||
          leadTime.average != null || cycleTime.average != null,
        ),
        submitted,
        admitted,
        rejected,
        pending,
        approved_vs_rejected: { admitted, rejected },
        byStatus: [
          { status: 'pending_analysis', c: pending },
          { status: 'admitted', c: admitted },
          { status: 'rejected', c: rejected },
        ],
        featuresPerRelease,
        workload,
        votesTotal,
        leadTimeDays,
        cycleTimeDays,
        roadmapProgress: progressTotal
          ? Number(((Number(progress.done) / progressTotal) * 100).toFixed(1))
          : 0,
      });
    }),
  );
}
