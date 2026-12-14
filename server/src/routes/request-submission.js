import { execute, queryOne } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { createNotification } from '../email.js';
import { aiPrioritize, enrichRequest } from '../helpers.js';
import { asyncHandler } from './http.js';

export function registerRequestSubmissionRoutes(router) {
  router.post(
    '/requests',
    requireAuth,
    requireRoles('customer'),
    asyncHandler(async (req, res) => {
      const { title, need, benefit } = req.body || {};
      const titleTrim = String(title || '').trim();
      const needTrim = String(need || '').trim();
      const benefitTrim = String(benefit || '').trim();
      if (!titleTrim || !needTrim || !benefitTrim) {
        return res.status(400).json({ error: 'title, need and benefit are required' });
      }
      if (titleTrim.length > 100 || needTrim.length > 2000 || benefitTrim.length > 2000) {
        return res.status(400).json({
          error: 'title max 100 characters; need and benefit max 2000 characters each',
        });
      }
      const produto = await queryOne('SELECT id FROM produtos ORDER BY id LIMIT 1');
      if (!produto) return res.status(500).json({ error: 'No product configured' });

      const result = await execute(
        `INSERT INTO pedidos (
         produto_id, cliente_id, titulo, necessidade, beneficio, descricao_publica,
         estado, visibilidade
       ) VALUES (?, ?, ?, ?, ?, ?, 'PENDENTE_ANALISE', 'PUBLICO')`,
        [
          produto.id,
          req.user.id,
          titleTrim,
          needTrim,
          benefitTrim,
          needTrim,
        ],
      );
      const id = result.insertId;
      await execute(
        `INSERT INTO registos_alteracao (pedido_id, autor_id, campo, valor_novo)
       VALUES (?, ?, 'estado', 'PENDENTE_ANALISE')`,
        [id, req.user.id],
      );
      const po = await queryOne(
        'SELECT utilizador_id AS id FROM product_owners ORDER BY utilizador_id LIMIT 1',
      );
      if (po) {
        await createNotification({
          recipientId: po.id,
          requestId: id,
          title: `Novo pedido #${id}`,
          body: `${req.user.name} submeteu ${titleTrim}`,
          link: `/po/requests/${id}`,
        });
      }
      await aiPrioritize(id, po?.id);
      const row = await queryOne('SELECT * FROM pedidos WHERE id = ?', [id]);
      res.status(201).json(await enrichRequest(row, req.user.id));
    }),
  );
}
