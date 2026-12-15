import { execute, queryOne } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { createNotification } from '../email.js';
import { aiPrioritize, enrichRequest } from '../helpers.js';
import { mapComment } from '../mappers.js';
import { asyncHandler } from './http.js';

export function registerRequestInteractionsRoutes(router) {
  router.post(
    '/requests/:number/vote',
    requireAuth,
    requireRoles('customer'),
    asyncHandler(async (req, res) => {
      const row = await queryOne('SELECT * FROM pedidos WHERE id = ?', [Number(req.params.number)]);
      if (!row || row.visibilidade !== 'PUBLICO') return res.status(404).json({ error: 'Not found' });
      try {
        await execute(`INSERT INTO votos (pedido_id, cliente_id) VALUES (?, ?)`, [
          row.id,
          req.user.id,
        ]);
      } catch {
        return res.status(409).json({ error: 'Already voted' });
      }
      await aiPrioritize(row.id, null);
      res.json(
        await enrichRequest(await queryOne('SELECT * FROM pedidos WHERE id = ?', [row.id]), req.user.id),
      );
    }),
  );

  router.post(
    '/requests/:number/comments',
    requireAuth,
    asyncHandler(async (req, res) => {
      const row = await queryOne('SELECT * FROM pedidos WHERE id = ?', [Number(req.params.number)]);
      if (!row) return res.status(404).json({ error: 'Not found' });
      const { body, kind } = req.body || {};
      if (typeof body !== 'string' || !body.trim()) {
        return res.status(400).json({ error: 'O comentário é obrigatório' });
      }
      const k = kind || (req.user.role === 'product_owner' ? 'clarification' : 'reply');
      const vis = k === 'clarification' ? 'PRIVADO' : 'PUBLICO';
      const result = await execute(
        `INSERT INTO comentarios (pedido_id, autor_id, texto, visibilidade) VALUES (?, ?, ?, ?)`,
        [row.id, req.user.id, body.trim(), vis],
      );
      await execute(
        `INSERT INTO registos_alteracao (pedido_id, autor_id, campo, valor_novo)
       VALUES (?, ?, ?, ?)`,
        [row.id, req.user.id, k, body.trim().slice(0, 120)],
      );
      if (k === 'clarification') {
        await createNotification({
          recipientId: row.cliente_id,
          requestId: row.id,
          commentId: result.insertId,
          title: `Esclarecimento no pedido #${row.id}`,
          body: body.trim(),
          link: `/customer/requests/${row.id}`,
        });
      } else if (k === 'reply') {
        const po = await queryOne(
          'SELECT utilizador_id AS id FROM product_owners ORDER BY utilizador_id LIMIT 1',
        );
        if (po) {
          await createNotification({
            recipientId: po.id,
            requestId: row.id,
            commentId: result.insertId,
            title: `Resposta no pedido #${row.id}`,
            body: body.trim(),
            link: `/po/requests/${row.id}`,
          });
        }
      }
      const comment = await queryOne(
        `SELECT c.*, u.nome AS author_name,
         CASE
           WHEN po.utilizador_id IS NOT NULL THEN 'product_owner'
           WHEN cl.utilizador_id IS NOT NULL THEN 'customer'
           ELSE 'developer'
         END AS author_role,
         ? AS kind
       FROM comentarios c
       JOIN utilizadores u ON u.id = c.autor_id
       LEFT JOIN product_owners po ON po.utilizador_id = u.id
       LEFT JOIN clientes cl ON cl.utilizador_id = u.id
       WHERE c.id = ?`,
        [k, result.insertId],
      );
      res.status(201).json(mapComment(comment));
    }),
  );
}
