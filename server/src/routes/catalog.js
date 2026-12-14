import { execute, query, queryOne } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { mapCategory, mapTag } from '../mappers.js';
import { asyncHandler } from './http.js';

export function registerCatalogRoutes(router) {
  router.get(
    '/categories',
    asyncHandler(async (_req, res) => {
      const rows = await query('SELECT * FROM categorias ORDER BY nome');
      res.json(rows.map(mapCategory));
    }),
  );

  router.get(
    '/tags',
    asyncHandler(async (_req, res) => {
      const rows = await query('SELECT * FROM etiquetas ORDER BY nome');
      res.json(rows.map(mapTag));
    }),
  );

  router.post(
    '/tags',
    requireAuth,
    requireRoles('product_owner'),
    asyncHandler(async (req, res) => {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (!name) return res.status(400).json({ error: 'O nome da etiqueta é obrigatório.' });
      if (name.length > 100) return res.status(400).json({ error: 'O nome da etiqueta não pode exceder 100 caracteres.' });
      const product = req.body?.product_id
        ? { id: Number(req.body.product_id) }
        : await queryOne('SELECT id FROM produtos ORDER BY id LIMIT 1');
      if (!product || !Number.isInteger(Number(product.id)) || Number(product.id) < 1) {
        return res.status(404).json({ error: 'Product not found' });
      }
      const existing = await queryOne(
        'SELECT id FROM etiquetas WHERE produto_id = ? AND LOWER(nome) = LOWER(?)',
        [product.id, name],
      );
      if (existing) return res.status(409).json({ error: 'Tag already exists' });
      try {
        const result = await execute('INSERT INTO etiquetas (produto_id, nome) VALUES (?, ?)', [
          product.id,
          name,
        ]);
        res.status(201).json(mapTag({ id: result.insertId, nome: name }));
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Tag already exists' });
        throw error;
      }
    }),
  );
}
