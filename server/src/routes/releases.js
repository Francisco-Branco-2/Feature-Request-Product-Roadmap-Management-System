import { execute, query, queryOne } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { loadFeatureByCode, loadFeatureRowByCode } from '../helpers.js';
import { mapFeature, mapMilestone, mapRelease } from '../mappers.js';
import { assignFeatureRelease, createRelease, removeFeatureFromRelease } from '../planning.js';
import { isCalendarDate } from '../dates.js';
import { asyncHandler } from './http.js';
import {
  authorizedWorkspaceIds,
  authorizedProductIds,
  assertProductAccess,
  assertReleaseAccess,
  assertFeatureAccess,
} from './access.js';
import { recordFeatureChange } from './feature-changes.js';

export function registerReleasesRoutes(router) {
  router.post(
    '/releases',
    requireAuth,
    requireRoles('project_manager'),
    asyncHandler(async (req, res) => {
      const product = req.body?.product_id
        ? { id: Number(req.body.product_id) }
        : await queryOne('SELECT id FROM produtos ORDER BY id LIMIT 1');
      if (!product) return res.status(404).json({ error: 'Product not found' });
      await assertProductAccess(req.user, product.id);
      const id = await createRelease({
        productId: product.id,
        name: req.body?.name,
        startDate: req.body?.start_date,
        endDate: req.body?.end_date,
        capacity: req.body?.capacity ?? null,
        actorId: req.user.id,
      });
      res.status(201).json(mapRelease(await queryOne('SELECT * FROM releases WHERE id = ?', [id])));
    }),
  );

  router.get(
    '/releases',
    requireAuth,
    requireRoles('project_manager', 'product_owner'),
    asyncHandler(async (req, res) => {
      const workspaceIds = await authorizedWorkspaceIds(req.user);
      const productIds = await authorizedProductIds(req.user);
      if (!workspaceIds.length || !productIds.length) {
        const error = new Error('Não tem acesso a um espaço de trabalho autorizado');
        error.status = 403;
        throw error;
      }
      const releases = await query(
        `SELECT r.*,
         COALESCE((SELECT SUM(f.estimativa_esforco)
           FROM release_funcionalidades rf
           JOIN funcionalidades f ON f.id = rf.funcionalidade_id
           WHERE rf.release_id = r.id AND rf.retirada_em IS NULL
             AND f.espaco_id IN (${workspaceIds.map(() => '?').join(',')})), 0) AS capacidade_utilizada
       FROM releases r
       WHERE r.produto_id IN (${productIds.map(() => '?').join(',')})
       ORDER BY r.data_fim`,
        [...workspaceIds, ...productIds],
      );
      const result = [];
      for (const r of releases) {
        const milestones = (
          await query('SELECT * FROM marcos WHERE release_id = ? ORDER BY data_planeada', [r.id])
        ).map(mapMilestone);
        const features = (
          await query(
            `SELECT f.*, e.nome AS team_name, u.nome AS assignee_name,
             (SELECT CONCAT('Sprint ', s.numero) FROM sprint_funcionalidades sf
              JOIN sprints s ON s.id = sf.sprint_id
              WHERE sf.funcionalidade_id = f.id AND sf.retirada_em IS NULL
              ORDER BY sf.incluida_em DESC LIMIT 1) AS sprint_label,
             ? AS release_id
           FROM funcionalidades f
           JOIN release_funcionalidades rf ON rf.funcionalidade_id = f.id AND rf.retirada_em IS NULL
           LEFT JOIN equipas e ON e.id = f.equipa_id
           LEFT JOIN utilizadores u ON u.id = f.responsavel_id
           WHERE rf.release_id = ? AND f.espaco_id IN (${workspaceIds.map(() => '?').join(',')})
           ORDER BY f.pedido_origem_id`,
            [r.id, r.id, ...workspaceIds],
          )
        ).map(mapFeature);
        result.push({
          ...mapRelease(r),
          used: Number(r.capacidade_utilizada),
          milestones,
          features,
        });
      }
      res.json(result);
    }),
  );

  router.post(
    '/releases/:id/features/:code',
    requireAuth,
    requireRoles('project_manager'),
    asyncHandler(async (req, res) => {
      const feature = await loadFeatureRowByCode(req.params.code);
      if (!feature) return res.status(404).json({ error: 'Feature not found' });
      await assertFeatureAccess(req.user, feature);
      const releaseId = Number(req.params.id);
      await assertReleaseAccess(req.user, releaseId);
      const previousRelease = await queryOne(
        `SELECT release_id FROM release_funcionalidades
       WHERE funcionalidade_id = ? AND retirada_em IS NULL
       ORDER BY incluida_em DESC LIMIT 1`,
        [feature.id],
      );
      await assignFeatureRelease({
        featureId: feature.id,
        releaseId,
        actorId: req.user.id,
      });
      await recordFeatureChange(feature, req.user.id, 'release', previousRelease?.release_id, releaseId);
      res.json(await loadFeatureByCode(req.params.code));
    }),
  );

  router.delete(
    '/releases/:id/features/:code',
    requireAuth,
    requireRoles('project_manager'),
    asyncHandler(async (req, res) => {
      const feature = await loadFeatureRowByCode(req.params.code);
      if (!feature) return res.status(404).json({ error: 'Feature not found' });
      await assertFeatureAccess(req.user, feature);
      const releaseId = Number(req.params.id);
      await assertReleaseAccess(req.user, releaseId);
      await removeFeatureFromRelease({
        featureId: feature.id,
        releaseId,
      });
      await recordFeatureChange(feature, req.user.id, 'release', releaseId, null);
      res.json({ ok: true });
    }),
  );

  router.post(
    '/releases/:id/milestones',
    requireAuth,
    requireRoles('project_manager', 'product_owner'),
    asyncHandler(async (req, res) => {
      const { name, target_date } = req.body || {};
      const missing = [];
      if (typeof name !== 'string' || !name.trim()) missing.push('O nome é obrigatório.');
      if (!target_date) missing.push('A data é obrigatória.');
      if (missing.length) return res.status(400).json({ error: missing.join(' ') });
      if (!isCalendarDate(target_date)) return res.status(400).json({ error: 'A data do marco é inválida.' });
      const release = await assertReleaseAccess(req.user, Number(req.params.id));
      if (target_date < release.data_inicio || target_date > release.data_fim) {
        return res.status(400).json({ error: 'A data tem de estar dentro do período da release.' });
      }
      const result = await execute(
        `INSERT INTO marcos (release_id, descricao, data_planeada) VALUES (?, ?, ?)`,
        [release.id, name.trim(), target_date],
      );
      res
        .status(201)
        .json(mapMilestone(await queryOne('SELECT * FROM marcos WHERE id = ?', [result.insertId])));
    }),
  );
}
