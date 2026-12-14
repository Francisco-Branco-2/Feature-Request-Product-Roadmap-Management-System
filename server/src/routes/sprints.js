import { queryOne } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { loadFeatureByCode, loadFeatureRowByCode } from '../helpers.js';
import {
  assignFeatureSprint,
  createSprint,
  getActiveSprintTotals,
  removeFeatureFromSprint,
} from '../planning.js';
import { asyncHandler } from './http.js';
import {
  authorizedTeamIds,
  authorizedProductIds,
  authorizedWorkspaceIds,
  assertProductAccess,
  assertSprintAccess,
  assertFeatureAccess,
} from './access.js';
import { recordFeatureChange } from './feature-changes.js';

export function registerSprintsRoutes(router) {
  router.get(
    '/sprints',
    requireAuth,
    requireRoles('developer', 'product_owner', 'project_manager'),
    asyncHandler(async (req, res) => {
      const teamIds = await authorizedTeamIds(req.user);
      const productsWithSharedSprints = req.user.role === 'developer' ? [] : await authorizedProductIds(req.user);
      if (!teamIds.length && !productsWithSharedSprints.length) {
        return res.status(403).json({ error: 'Não pertence a uma equipa autorizada' });
      }
      const rows = await getActiveSprintTotals();
      const visible = rows.filter((sprint) => sprint.equipa_id == null
        ? productsWithSharedSprints.includes(Number(sprint.produto_id))
        : teamIds.includes(Number(sprint.equipa_id)));
      res.json(
        visible.map((sprint) => ({
          id: Number(sprint.id),
          product_id: Number(sprint.produto_id),
          team_id: sprint.equipa_id == null ? null : Number(sprint.equipa_id),
          number: Number(sprint.numero),
          start_date: sprint.data_inicio,
          end_date: sprint.data_fim,
          capacity: sprint.capacidade == null ? null : Number(sprint.capacidade),
          unit: sprint.unidade_esforco,
          used: Number(sprint.used),
        })),
      );
    }),
  );

  router.post(
    '/sprints',
    requireAuth,
    requireRoles('product_owner'),
    asyncHandler(async (req, res) => {
      const product = req.body?.product_id
        ? { id: Number(req.body.product_id) }
        : await queryOne('SELECT id FROM produtos ORDER BY id LIMIT 1');
      if (!product) return res.status(404).json({ error: 'Product not found' });
      await assertProductAccess(req.user, product.id);
      const teamId = req.body?.team_id == null || req.body.team_id === '' ? null : Number(req.body.team_id);
      if (teamId != null) {
        if (!Number.isInteger(teamId) || teamId < 1) {
          return res.status(400).json({ error: 'team_id inválido' });
        }
        const teamIds = await authorizedTeamIds(req.user);
        const workspaceIds = await authorizedWorkspaceIds(req.user);
        const teamWorkspace = await queryOne(
          `SELECT ee.equipa_id FROM espaco_equipas ee
         JOIN espacos_trabalho w ON w.id = ee.espaco_id
         WHERE ee.equipa_id = ? AND w.produto_id = ?
           AND w.id IN (${workspaceIds.map(() => '?').join(',')})
         LIMIT 1`,
          [teamId, product.id, ...workspaceIds],
        );
        if (!teamWorkspace || !teamIds.includes(teamId)) {
          return res.status(403).json({ error: 'Não tem autorização para criar um sprint para esta equipa' });
        }
      }
      const id = await createSprint({
        productId: product.id,
        teamId,
        number: req.body?.number == null || req.body.number === '' ? null : req.body.number,
        startDate: req.body?.start_date,
        endDate: req.body?.end_date,
        capacity: req.body?.capacity,
        actorId: req.user.id,
      });
      const rows = await getActiveSprintTotals();
      const sprint = rows.find((row) => Number(row.id) === Number(id));
      res.status(201).json({
        id: Number(sprint.id),
        product_id: Number(sprint.produto_id),
        team_id: sprint.equipa_id == null ? null : Number(sprint.equipa_id),
        number: Number(sprint.numero),
        start_date: sprint.data_inicio,
        end_date: sprint.data_fim,
        capacity: Number(sprint.capacidade),
        unit: sprint.unidade_esforco,
        used: Number(sprint.used),
      });
    }),
  );

  router.post(
    '/sprints/:id/features/:code',
    requireAuth,
    requireRoles('product_owner'),
    asyncHandler(async (req, res) => {
      const feature = await loadFeatureRowByCode(req.params.code);
      if (!feature) return res.status(404).json({ error: 'Feature not found' });
      await assertFeatureAccess(req.user, feature);
      await assertSprintAccess(req.user, Number(req.params.id));
      const previousSprint = await queryOne(
        `SELECT sprint_id FROM sprint_funcionalidades
       WHERE funcionalidade_id = ? AND retirada_em IS NULL
       ORDER BY incluida_em DESC LIMIT 1`,
        [feature.id],
      );
      await assignFeatureSprint({
        featureId: feature.id,
        sprintId: Number(req.params.id),
        actorId: req.user.id,
      });
      await recordFeatureChange(feature, req.user.id, 'sprint', previousSprint?.sprint_id, Number(req.params.id));
      res.json(await loadFeatureByCode(req.params.code));
    }),
  );

  router.delete(
    '/sprints/:id/features/:code',
    requireAuth,
    requireRoles('product_owner'),
    asyncHandler(async (req, res) => {
      const feature = await loadFeatureRowByCode(req.params.code);
      if (!feature) return res.status(404).json({ error: 'Feature not found' });
      await assertFeatureAccess(req.user, feature);
      await assertSprintAccess(req.user, Number(req.params.id));
      await removeFeatureFromSprint({
        featureId: feature.id,
        sprintId: Number(req.params.id),
      });
      await recordFeatureChange(feature, req.user.id, 'sprint', Number(req.params.id), null);
      res.json({ ok: true });
    }),
  );
}
