import { execute, queryOne, withTransaction } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { enrichRequest } from '../helpers.js';
import { asyncHandler } from './http.js';
import { saveRequestDescription } from './request-description.js';

export function registerRequestClassificationRoutes(router) {
  router.patch(
    '/requests/:number/description',
    requireAuth,
    asyncHandler(async (req, res) => {
      const requestId = Number(req.params.number);
      const row = await queryOne('SELECT * FROM pedidos WHERE id = ?', [requestId]);
      if (!row) return res.status(404).json({ error: 'Not found' });
      const isOwner = req.user.role === 'customer' && Number(row.cliente_id) === req.user.id;
      if (!isOwner && req.user.role !== 'product_owner') {
        return res.status(403).json({ error: 'Forbidden for this request' });
      }
      if (isOwner && row.estado !== 'PENDENTE_ANALISE') {
        return res.status(409).json({ error: 'Only pending requests can be edited' });
      }
      const need = req.body?.need ?? row.necessidade;
      const benefit = req.body?.benefit ?? row.beneficio;
      await saveRequestDescription(requestId, req.user.id, { need, benefit }, {
        allowClosed: req.user.role === 'product_owner',
      });
      const updated = await queryOne('SELECT * FROM pedidos WHERE id = ?', [requestId]);
      res.json(await enrichRequest(updated, req.user.id));
    }),
  );

  router.post(
    '/requests/:number/tags',
    requireAuth,
    requireRoles('product_owner'),
    asyncHandler(async (req, res) => {
      const requestId = Number(req.params.number);
      const tagId = Number(req.body?.tag_id);
      if (!Number.isInteger(tagId) || tagId < 1) return res.status(400).json({ error: 'tag_id required' });
      await withTransaction(async (tx) => {
        const request = await tx.queryOne('SELECT produto_id FROM pedidos WHERE id = ? FOR UPDATE', [requestId]);
        if (!request) {
          const error = new Error('Not found');
          error.status = 404;
          throw error;
        }
        const tag = await tx.queryOne('SELECT id FROM etiquetas WHERE id = ? AND produto_id = ?', [
          tagId,
          request.produto_id,
        ]);
        if (!tag) {
          const error = new Error('Tag not found for this product');
          error.status = 404;
          throw error;
        }
        const existing = await tx.queryOne(
          'SELECT 1 AS present FROM pedido_etiquetas WHERE pedido_id = ? AND etiqueta_id = ?',
          [requestId, tagId],
        );
        if (existing) {
          const error = new Error('Tag is already attached to this request');
          error.status = 409;
          throw error;
        }
        await tx.execute('INSERT INTO pedido_etiquetas (pedido_id, etiqueta_id) VALUES (?, ?)', [
          requestId,
          tagId,
        ]);
      });
      res.status(201).json({ ok: true });
    }),
  );

  router.delete(
    '/requests/:number/tags/:tagId',
    requireAuth,
    requireRoles('product_owner'),
    asyncHandler(async (req, res) => {
      await execute(
        'DELETE FROM pedido_etiquetas WHERE pedido_id = ? AND etiqueta_id = ?',
        [Number(req.params.number), Number(req.params.tagId)],
      );
      res.json({ ok: true });
    }),
  );
}
