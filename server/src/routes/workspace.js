import { query } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { mapFeature, mapUser } from '../mappers.js';
import { asyncHandler } from './http.js';
import { authorizedTeamIds } from './access.js';

export function registerWorkspaceRoutes(router) {
  router.get(
    '/team',
    requireAuth,
    requireRoles('developer', 'product_owner', 'project_manager'),
    asyncHandler(async (req, res) => {
      const accessibleIds = await authorizedTeamIds(req.user);
      if (!accessibleIds.length) return res.status(403).json({ error: 'Não pertence a uma equipa autorizada' });
      const requestedId = req.query.team_id == null ? null : Number(req.query.team_id);
      if (
        requestedId != null &&
        (!Number.isInteger(requestedId) || !accessibleIds.includes(requestedId))
      ) {
        return res.status(403).json({ error: 'Não tem permissão para aceder a esta equipa' });
      }
      const teamIds = requestedId == null ? accessibleIds : [requestedId];
      const placeholders = teamIds.map(() => '?').join(',');
      const teams = await query(
        `SELECT id, nome FROM equipas WHERE id IN (${placeholders}) ORDER BY nome`,
        teamIds,
      );
      const memberRows = await query(
        `SELECT u.id, u.email, u.nome,
         'developer' AS role, 'Programadora' AS title
       FROM utilizadores u
       JOIN equipa_membros em ON em.programador_id = u.id
       WHERE em.equipa_id IN (${placeholders})
       GROUP BY u.id
       ORDER BY u.nome`,
        teamIds,
      );
      const members = memberRows.map((row) => mapUser({ ...row, organization: null }));
      const boardRows = await query(
        `SELECT f.*, e.nome AS team_name, u.nome AS assignee_name,
         (SELECT CONCAT('Sprint ', s.numero) FROM sprint_funcionalidades sf
          JOIN sprints s ON s.id = sf.sprint_id
          WHERE sf.funcionalidade_id = f.id AND sf.retirada_em IS NULL
          ORDER BY sf.incluida_em DESC LIMIT 1) AS sprint_label,
         (SELECT rf.release_id FROM release_funcionalidades rf
          WHERE rf.funcionalidade_id = f.id AND rf.retirada_em IS NULL
          ORDER BY rf.incluida_em DESC LIMIT 1) AS release_id
       FROM funcionalidades f
       LEFT JOIN equipas e ON e.id = f.equipa_id
       LEFT JOIN utilizadores u ON u.id = f.responsavel_id
       WHERE f.equipa_id IN (${placeholders})
       ORDER BY f.estado, f.pedido_origem_id`,
        teamIds,
      );
      res.json({ teams: teams.map((team) => ({ id: Number(team.id), name: team.nome })), members, board: boardRows.map(mapFeature) });
    }),
  );
}
