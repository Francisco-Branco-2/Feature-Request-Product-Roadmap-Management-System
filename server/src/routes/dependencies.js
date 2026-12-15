import { execute, query } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { loadFeatureRowByCode } from '../helpers.js';
import { asyncHandler } from './http.js';
import { assertFeatureAccess } from './access.js';
import { recordFeatureChange } from './feature-changes.js';
import { writeFeatureDependency } from './feature-dependencies.js';

export function registerDependenciesRoutes(router) {
  router.get(
    '/features/:code/dependencies',
    requireAuth,
    asyncHandler(async (req, res) => {
      const feature = await loadFeatureRowByCode(req.params.code);
      if (!feature) return res.status(404).json({ error: 'Feature not found' });
      await assertFeatureAccess(req.user, feature);
      const rows = await query(
        `SELECT blocker.*
       FROM dependencias_funcionalidade d
       JOIN funcionalidades blocker ON blocker.id = d.bloqueadora_id
       WHERE d.dependente_id = ?
       ORDER BY blocker.pedido_origem_id`,
        [feature.id],
      );
      const visibleRows = [];
      for (const row of rows) {
        try {
          await assertFeatureAccess(req.user, row);
          visibleRows.push({
            code: `F-${row.pedido_origem_id}`,
            title: row.titulo,
          });
        } catch (error) {
          if (error.status !== 403) throw error;
        }
      }
      res.json(visibleRows);
    }),
  );

  router.post(
    '/features/:code/dependencies',
    requireAuth,
    requireRoles('developer', 'product_owner', 'project_manager'),
    asyncHandler(async (req, res) => {
      const feature = await loadFeatureRowByCode(req.params.code);
      if (!feature) return res.status(404).json({ error: 'Feature not found' });
      await assertFeatureAccess(req.user, feature);
      if (typeof req.body?.dependency_code !== 'string' || !req.body.dependency_code.trim()) {
        return res.status(400).json({ error: 'dependency_code is required' });
      }
      const dependencyNumber = Number(req.body.dependency_code.trim().replace(/^F-/i, ''));
      if (Number.isInteger(dependencyNumber) && dependencyNumber > 0) {
        const dependency = await loadFeatureRowByCode(`F-${dependencyNumber}`);
        if (dependency) await assertFeatureAccess(req.user, dependency);
      }
      await writeFeatureDependency(feature.id, req.body.dependency_code, req.user.id, { replace: false });
      await recordFeatureChange(
        feature,
        req.user.id,
        'dependency',
        null,
        req.body.dependency_code.trim(),
      );
      res.status(201).json({ ok: true });
    }),
  );

  router.delete(
    '/features/:code/dependencies/:dependencyCode',
    requireAuth,
    requireRoles('developer', 'product_owner', 'project_manager'),
    asyncHandler(async (req, res) => {
      const feature = await loadFeatureRowByCode(req.params.code);
      if (!feature) return res.status(404).json({ error: 'Feature not found' });
      await assertFeatureAccess(req.user, feature);
      const dependencyCode = decodeURIComponent(req.params.dependencyCode);
      const requestId = Number(String(dependencyCode).replace(/^F-/i, ''));
      if (!Number.isInteger(requestId) || requestId < 1) {
        return res.status(400).json({ error: 'Invalid dependency code' });
      }
      const dependency = await loadFeatureRowByCode(`F-${requestId}`);
      if (!dependency) return res.status(404).json({ error: 'Dependency feature not found' });
      await assertFeatureAccess(req.user, dependency);
      await execute(
        'DELETE FROM dependencias_funcionalidade WHERE dependente_id = ? AND bloqueadora_id = ?',
        [feature.id, dependency.id],
      );
      await recordFeatureChange(feature, req.user.id, 'dependency', `F-${requestId}`, null);
      res.json({ ok: true });
    }),
  );
}
