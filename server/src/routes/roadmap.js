import { requireAuth, requireRoles } from '../auth.js';
import { buildRoadmapPdf } from '../roadmap-pdf.js';
import { asyncHandler } from './http.js';
import { dateRange } from './date-filters.js';
import { loadRoadmapData } from './roadmap-data.js';

export function registerRoadmapRoutes(router) {
  router.get(
    '/roadmap',
    requireAuth,
    requireRoles('project_manager', 'product_owner'),
    asyncHandler(async (req, res) => {
      const { from, to } = dateRange(req, 'Roadmap dates');
      res.json(await loadRoadmapData(from, to, req.user));
    }),
  );

  router.get(
    '/roadmap/export.pdf',
    requireAuth,
    requireRoles('project_manager', 'product_owner'),
    asyncHandler(async (req, res) => {
      const { from, to } = dateRange(req, 'Roadmap dates');
      const roadmap = await loadRoadmapData(from, to, req.user);
      if (!roadmap.items.length && !roadmap.releases.some((release) => release.milestones.length)) {
        return res.status(409).json({ error: 'Não existe planeamento para exportar neste período' });
      }
      const pdf = buildRoadmapPdf({ from, to, releases: roadmap.releases });
      res
        .type('application/pdf')
        .set('Content-Disposition', `attachment; filename="roadmap-${from || 'inicio'}-${to || 'fim'}.pdf"`)
        .send(pdf);
    }),
  );
}
