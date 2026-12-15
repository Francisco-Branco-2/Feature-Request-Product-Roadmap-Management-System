import { query, queryOne } from '../db.js';
import { requireAuth } from '../auth.js';
import { enrichRequest, loadFeatureByPedidoId, relativeTime, STATUS_LABELS } from '../helpers.js';
import { mapComment, mapStory } from '../mappers.js';
import { asyncHandler } from './http.js';
import { assertFeatureAccess } from './access.js';

export function registerRequestDetailsRoutes(router) {
  router.get(
    '/requests/:number',
    requireAuth,
    asyncHandler(async (req, res) => {
      const row = await queryOne('SELECT * FROM pedidos WHERE id = ?', [Number(req.params.number)]);
      if (!row) return res.status(404).json({ error: 'Not found' });
      if (
        row.visibilidade === 'PRIVADO' &&
        req.user.role === 'customer' &&
        Number(row.cliente_id) !== req.user.id
      ) {
        return res.status(403).json({ error: 'Private request' });
      }

      const internal = ['product_owner', 'developer', 'project_manager'].includes(req.user.role);
      const comments = (
        await query(
          `SELECT c.*, u.nome AS author_name, source.id AS source_request_id,
           CASE
             WHEN cl.utilizador_id IS NOT NULL THEN 'customer'
             WHEN po.utilizador_id IS NOT NULL THEN 'product_owner'
             WHEN pr.utilizador_id IS NOT NULL THEN 'developer'
             WHEN g.utilizador_id IS NOT NULL THEN 'project_manager'
           END AS author_role,
           cl.empresa AS organization,
           CASE WHEN c.visibilidade = 'PRIVADO' THEN 'clarification' ELSE 'comment' END AS kind
         FROM comentarios c
         JOIN utilizadores u ON u.id = c.autor_id
         JOIN pedidos source ON source.id = c.pedido_id
         LEFT JOIN clientes cl ON cl.utilizador_id = u.id
         LEFT JOIN product_owners po ON po.utilizador_id = u.id
         LEFT JOIN programadores pr ON pr.utilizador_id = u.id
         LEFT JOIN gestores_projeto g ON g.utilizador_id = u.id
         WHERE (source.id = ? OR source.fundido_em_id = ?)
           AND (
             ? = 1
             OR source.cliente_id = ?
             OR (source.visibilidade = 'PUBLICO' AND c.visibilidade = 'PUBLICO')
           )
         ORDER BY c.data_hora`,
          [row.id, row.id, internal ? 1 : 0, req.user.id],
        )
      ).map((comment) => ({
        ...mapComment(comment),
        source_request_number: Number(comment.source_request_id),
      }));

      const history = (
        await query(
          `SELECT h.id, h.pedido_id AS request_id, source.id AS source_request_id,
           h.autor_id AS actor_id, h.campo AS action, h.valor_anterior AS previous_value,
           h.valor_novo AS new_value, COALESCE(h.valor_novo, h.valor_anterior) AS detail,
           h.data_hora AS created_at, u.nome AS actor_name
         FROM registos_alteracao h
         JOIN pedidos source ON source.id = h.pedido_id
         LEFT JOIN utilizadores u ON u.id = h.autor_id
         WHERE (source.id = ? OR source.fundido_em_id = ?)
           AND (? = 1 OR source.cliente_id = ?)
         ORDER BY h.data_hora, h.id`,
          [row.id, row.id, internal ? 1 : 0, req.user.id],
        )
      ).map((h) => ({
        ...h,
        id: Number(h.id),
        request_id: Number(h.request_id),
        source_request_number: Number(h.source_request_id),
        actor_id: h.actor_id != null ? Number(h.actor_id) : null,
      }));

      const featRow = internal
        ? await queryOne('SELECT * FROM funcionalidades WHERE pedido_origem_id = ?', [row.id])
        : null;
      let accessibleFeatureRow = null;
      if (featRow) {
        try {
          await assertFeatureAccess(req.user, featRow);
          accessibleFeatureRow = featRow;
        } catch (error) {
          if (error.status !== 403) throw error;
        }
      }
      let user_story = null;
      if (accessibleFeatureRow) {
        const story = await queryOne(
          `SELECT us.*, f.pedido_origem_id FROM user_stories us
         JOIN funcionalidades f ON f.id = us.funcionalidade_id
         WHERE us.funcionalidade_id = ?
         ORDER BY us.criada_em DESC LIMIT 1`,
          [accessibleFeatureRow.id],
        );
        if (story) {
          const criteria = await query(
            `SELECT * FROM criterios_aceitacao WHERE user_story_id = ? ORDER BY id`,
            [story.id],
          );
          user_story = mapStory(story, criteria);
        }
      }

      const feature = accessibleFeatureRow ? await loadFeatureByPedidoId(row.id) : null;
      const enriched = await enrichRequest(row, req.user.id);
      res.json({
        ...enriched,
        decision_reason: internal || Number(row.cliente_id) === req.user.id ? row.justificacao_decisao : null,
        updated_relative: relativeTime(row.atualizado_em),
        status_label: STATUS_LABELS[enriched.status] || { pt: enriched.status, en: enriched.status },
        comments,
        history,
        user_story,
        feature,
      });
    }),
  );
}
