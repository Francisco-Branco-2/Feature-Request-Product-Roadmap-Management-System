import { query } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { asyncHandler } from './http.js';
import { authorizedTeamIds } from './access.js';

export function registerTeamsRoutes(router) {
  router.get(
    '/teams',
    requireAuth,
    requireRoles('developer', 'product_owner', 'project_manager'),
    asyncHandler(async (req, res) => {
      const teamIds = await authorizedTeamIds(req.user);
      if (!teamIds.length) return res.status(403).json({ error: 'Não pertence a uma equipa autorizada' });
      const teams = await query(
        `SELECT e.id, e.nome, e.capacidade, e.unidade_esforco,
         COALESCE(SUM(CASE WHEN f.estado <> 'CONCLUIDA' THEN f.estimativa_esforco ELSE 0 END), 0) AS used
       FROM equipas e
       LEFT JOIN funcionalidades f ON f.equipa_id = e.id
       WHERE e.id IN (${teamIds.map(() => '?').join(',')})
       GROUP BY e.id ORDER BY e.nome`,
        teamIds,
      );
      res.json(
        teams.map((team) => ({
          id: Number(team.id),
          name: team.nome,
          capacity: team.capacidade == null ? null : Number(team.capacidade),
          unit: team.unidade_esforco,
          used: Number(team.used),
        })),
      );
    }),
  );
}
