import { query } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { mapFeature } from '../mappers.js';
import { reorderBacklog } from '../planning.js';
import { asyncHandler } from './http.js';
import { authorizedTeamIds, authorizedWorkspaceIds } from './access.js';

export function registerBacklogRoutes(router) {
  router.get(
    '/backlog',
    requireAuth,
    requireRoles('developer', 'product_owner', 'project_manager'),
    asyncHandler(async (req, res) => {
      const teamIds = await authorizedTeamIds(req.user);
      if (!teamIds.length) return res.status(403).json({ error: 'Não pertence a uma equipa autorizada' });
      const teamFilter = req.user.role === 'developer'
        ? `AND f.equipa_id IN (${teamIds.map(() => '?').join(',')})`
        : `AND f.espaco_id IN (
          SELECT em.espaco_id FROM espaco_membros em WHERE em.utilizador_id = ?
        )`;
      const filterParams = req.user.role === 'developer' ? teamIds : [req.user.id];
      const rows = await query(
        `SELECT f.*, p.estado AS request_status, e.nome AS team_name, u.nome AS assignee_name,
         (SELECT CONCAT('Sprint ', s.numero) FROM sprint_funcionalidades sf
          JOIN sprints s ON s.id = sf.sprint_id
          WHERE sf.funcionalidade_id = f.id AND sf.retirada_em IS NULL
          ORDER BY sf.incluida_em DESC LIMIT 1) AS sprint_label,
         (SELECT s.id FROM sprint_funcionalidades sf
          JOIN sprints s ON s.id = sf.sprint_id
          WHERE sf.funcionalidade_id = f.id AND sf.retirada_em IS NULL
          ORDER BY sf.incluida_em DESC LIMIT 1) AS sprint_id,
         (SELECT rf.release_id FROM release_funcionalidades rf
          WHERE rf.funcionalidade_id = f.id AND rf.retirada_em IS NULL
          ORDER BY rf.incluida_em DESC LIMIT 1) AS release_id,
         (SELECT CONCAT('F-', fd.pedido_origem_id) FROM dependencias_funcionalidade d
          JOIN funcionalidades fd ON fd.id = d.bloqueadora_id
          WHERE d.dependente_id = f.id LIMIT 1) AS dependency_code,
         (SELECT CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(COALESCE(ai.interesse_clientes,''), 'priority:', -1), '|', 1) AS UNSIGNED)
          FROM avaliacoes_impacto ai WHERE ai.pedido_id = f.pedido_origem_id) AS final_priority
       FROM funcionalidades f
       JOIN pedidos p ON p.id = f.pedido_origem_id
       LEFT JOIN equipas e ON e.id = f.equipa_id
       LEFT JOIN utilizadores u ON u.id = f.responsavel_id
       WHERE 1 = 1 ${teamFilter}
       ORDER BY COALESCE(f.posicao_backlog, 999999), COALESCE(final_priority, 999), f.pedido_origem_id`,
        filterParams,
      );
      res.json(rows.map(mapFeature));
    }),
  );

  router.patch(
    '/backlog/order',
    requireAuth,
    requireRoles('product_owner'),
    asyncHandler(async (req, res) => {
      const workspaceIds = await authorizedWorkspaceIds(req.user);
      if (!workspaceIds.length) return res.status(403).json({ error: 'Não pertence a um espaço autorizado' });
      await reorderBacklog(req.body?.feature_ids, workspaceIds);
      res.json({ ok: true });
    }),
  );
}
