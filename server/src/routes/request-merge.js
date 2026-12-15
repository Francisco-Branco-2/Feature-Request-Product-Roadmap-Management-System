import { queryOne, withTransaction } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { enrichRequest } from '../helpers.js';
import { asyncHandler } from './http.js';

export function registerRequestMergeRoutes(router) {
  router.post(
    '/requests/merge',
    requireAuth,
    requireRoles('product_owner'),
    asyncHandler(async (req, res) => {
      const primaryNumber = Number(req.body?.primary_number);
      const secondaryNumber = Number(req.body?.secondary_number);
      if (
        !Number.isInteger(primaryNumber) || primaryNumber < 1 ||
        !Number.isInteger(secondaryNumber) || secondaryNumber < 1
      ) {
        return res.status(400).json({ error: 'Indique dois pedidos válidos e distintos' });
      }
      if (primaryNumber === secondaryNumber) {
        return res.status(400).json({ error: 'Selecione dois pedidos distintos' });
      }

      await withTransaction(async (tx) => {
        const ids = [primaryNumber, secondaryNumber].sort((a, b) => a - b);
        const locked = await tx.query(
          'SELECT * FROM pedidos WHERE id IN (?, ?) ORDER BY id FOR UPDATE',
          ids,
        );
        if (locked.length !== 2) {
          const error = new Error('Pedido não encontrado');
          error.status = 404;
          throw error;
        }
        const primary = locked.find((request) => Number(request.id) === primaryNumber);
        const secondary = locked.find((request) => Number(request.id) === secondaryNumber);
        if (primary.fundido_em_id != null || secondary.fundido_em_id != null) {
          const error = new Error('Não é possível fundir um pedido já integrado noutra fusão');
          error.status = 409;
          throw error;
        }
        if (Number(primary.produto_id) !== Number(secondary.produto_id)) {
          const error = new Error('Os pedidos têm de pertencer ao mesmo produto');
          error.status = 400;
          throw error;
        }

        const mergedChildren = await tx.query(
          'SELECT id FROM pedidos WHERE fundido_em_id = ? ORDER BY id FOR UPDATE',
          [secondary.id],
        );
        const sourceIds = [secondary.id, ...mergedChildren.map((child) => Number(child.id))];
        for (const sourceId of sourceIds) {
          await tx.execute(
            `INSERT IGNORE INTO votos (pedido_id, cliente_id)
           SELECT ?, cliente_id FROM votos WHERE pedido_id = ?`,
            [primary.id, sourceId],
          );
          await tx.execute('DELETE FROM votos WHERE pedido_id = ?', [sourceId]);
          await tx.execute(
            `INSERT IGNORE INTO pedido_etiquetas (pedido_id, etiqueta_id)
           SELECT ?, etiqueta_id FROM pedido_etiquetas WHERE pedido_id = ?`,
            [primary.id, sourceId],
          );
        }
        await tx.execute(
          'UPDATE pedidos SET fundido_em_id = ? WHERE fundido_em_id = ?',
          [primary.id, secondary.id],
        );
        await tx.execute(
          `UPDATE pedidos
         SET fundido_em_id = ?, fundido_por = ?, fundido_em_data = UTC_TIMESTAMP(6)
         WHERE id = ?`,
          [primary.id, req.user.id, secondary.id],
        );
        await tx.execute(
          `INSERT INTO registos_alteracao (pedido_id, autor_id, campo, valor_novo)
         VALUES (?, ?, 'fusao', ?)`,
          [primary.id, req.user.id, `Histórico e comentários agregados do pedido #${secondary.id}`],
        );
        await tx.execute(
          `INSERT INTO registos_alteracao (pedido_id, autor_id, campo, valor_novo)
         VALUES (?, ?, 'fusao', ?)`,
          [secondary.id, req.user.id, `Fundido no pedido #${primary.id}`],
        );
      });

      const primary = await queryOne('SELECT * FROM pedidos WHERE id = ?', [primaryNumber]);
      res.json({
        primary: await enrichRequest(
          primary,
          req.user.id,
        ),
        secondary_number: secondaryNumber,
      });
    }),
  );
}
