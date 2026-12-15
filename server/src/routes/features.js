import { execute, query, queryOne } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { enrichRequest, loadFeatureByCode, loadFeatureRowByCode } from '../helpers.js';
import { mapStory } from '../mappers.js';
import { createNotification } from '../email.js';
import { asyncHandler } from './http.js';
import { assertFeatureAccess } from './access.js';

export function registerFeaturesRoutes(router) {
  router.get(
    '/features/:code/history',
    requireAuth,
    requireRoles('developer', 'product_owner', 'project_manager'),
    asyncHandler(async (req, res) => {
      const feature = await loadFeatureRowByCode(req.params.code);
      if (!feature) return res.status(404).json({ error: 'Feature not found' });
      await assertFeatureAccess(req.user, feature);
      const rows = await query(
        `SELECT h.id, h.campo, h.valor_anterior, h.valor_novo, h.data_hora, h.autor_id,
         u.nome AS author_name
       FROM registos_alteracao h
       JOIN utilizadores u ON u.id = h.autor_id
       WHERE h.pedido_id = ?
       ORDER BY h.data_hora DESC, h.id DESC`,
        [feature.pedido_origem_id],
      );
      res.json(rows.map((row) => ({
        id: Number(row.id),
        field: row.campo,
        previous_value: row.valor_anterior,
        new_value: row.valor_novo,
        changed_content: row.valor_novo ?? row.valor_anterior ?? '',
        created_at: row.data_hora,
        author_id: Number(row.autor_id),
        author_name: row.author_name,
      })));
    }),
  );

  router.get(
    '/features/:code',
    requireAuth,
    requireRoles('developer', 'product_owner', 'project_manager'),
    asyncHandler(async (req, res) => {
      const feature = await loadFeatureByCode(req.params.code);
      if (!feature) return res.status(404).json({ error: 'Not found' });
      const featRow = await loadFeatureRowByCode(req.params.code);
      await assertFeatureAccess(req.user, featRow);
      const discussions = (
        await query(
          `SELECT c.*, u.nome AS author_name,
           CASE
             WHEN po.utilizador_id IS NOT NULL THEN 'product_owner'
             WHEN pr.utilizador_id IS NOT NULL THEN 'developer'
             WHEN g.utilizador_id IS NOT NULL THEN 'project_manager'
             ELSE 'customer'
           END AS author_role
         FROM comentarios c
         JOIN utilizadores u ON u.id = c.autor_id
         LEFT JOIN product_owners po ON po.utilizador_id = u.id
         LEFT JOIN programadores pr ON pr.utilizador_id = u.id
         LEFT JOIN gestores_projeto g ON g.utilizador_id = u.id
         WHERE c.funcionalidade_id = ?
         ORDER BY c.data_hora`,
          [featRow.id],
        )
      ).map((d) => ({
        id: Number(d.id),
        feature_id: Number(d.funcionalidade_id),
        author_id: Number(d.autor_id),
        body: d.texto,
        created_at: d.data_hora,
        author_name: d.author_name,
        author_role: d.author_role,
      }));
      const request = feature.request_id
        ? await enrichRequest(
            await queryOne('SELECT * FROM pedidos WHERE id = ?', [feature.request_id]),
            req.user.id,
          )
        : null;
      const storyRow = await queryOne(
        `SELECT us.*, f.pedido_origem_id FROM user_stories us
       JOIN funcionalidades f ON f.id = us.funcionalidade_id
       WHERE us.funcionalidade_id = ?
       ORDER BY us.criada_em DESC LIMIT 1`,
        [featRow.id],
      );
      const storyCriteria = storyRow
        ? await query('SELECT * FROM criterios_aceitacao WHERE user_story_id = ? ORDER BY id', [storyRow.id])
        : [];
      res.json({
        ...feature,
        discussions,
        request,
        user_story: storyRow ? mapStory(storyRow, storyCriteria) : null,
      });
    }),
  );

  router.post(
    '/features/:code/discussions',
    requireAuth,
    requireRoles('developer', 'product_owner', 'project_manager'),
    asyncHandler(async (req, res) => {
      const feat = await loadFeatureRowByCode(req.params.code);
      if (!feat) return res.status(404).json({ error: 'Not found' });
      await assertFeatureAccess(req.user, feat);
      const { body } = req.body || {};
      if (typeof body !== 'string' || !body.trim()) {
        return res.status(400).json({ error: 'O comentário é obrigatório' });
      }
      const result = await execute(
        `INSERT INTO comentarios (funcionalidade_id, autor_id, texto, visibilidade)
       VALUES (?, ?, ?, 'PRIVADO')`,
        [feat.id, req.user.id, body.trim()],
      );
      const row = await queryOne(
        `SELECT c.*, u.nome AS author_name FROM comentarios c
       JOIN utilizadores u ON u.id = c.autor_id WHERE c.id = ?`,
        [result.insertId],
      );
      let mentionWarning = null;
      if (body.includes('@')) {
        const people = await query(
          `SELECT u.id, u.nome,
           CASE WHEN po.utilizador_id IS NOT NULL THEN 'product_owner'
                WHEN pm.utilizador_id IS NOT NULL THEN 'project_manager'
                WHEN d.utilizador_id IS NOT NULL THEN 'developer'
                ELSE 'customer' END AS role
           FROM utilizadores u
           LEFT JOIN product_owners po ON po.utilizador_id = u.id
           LEFT JOIN gestores_projeto pm ON pm.utilizador_id = u.id
           LEFT JOIN programadores d ON d.utilizador_id = u.id
           WHERE u.id <> ?`,
          [req.user.id],
        );
        const featurePaths = { product_owner: '/po', project_manager: '/pm', developer: '/dev' };
        const message = body.normalize('NFC').toLowerCase();
        for (const person of people) {
          const mention = '@' + person.nome.normalize('NFC').toLowerCase();
          if (!message.split(mention).slice(1).some((suffix) => !/^[\p{L}\p{N}_]/u.test(suffix))) continue;
          try {
            await assertFeatureAccess(person, feat);
          } catch (error) {
            if (error.status === 403) {
              mentionWarning = 'Não é possível mencionar este utilizador porque não tem acesso à funcionalidade.';
              continue;
            }
            throw error;
          }
          await createNotification({
            recipientId: person.id,
            requestId: feat.pedido_origem_id,
            commentId: row.id,
            title: `Menção em ${req.params.code}`,
            body: body.trim(),
            link: `${featurePaths[person.role]}/features/${req.params.code}`,
          });
        }
      }
      res.status(201).json({
        id: Number(row.id),
        feature_id: Number(row.funcionalidade_id),
        author_id: Number(row.autor_id),
        body: row.texto,
        created_at: row.data_hora,
        author_name: row.author_name,
        mention_warning: mentionWarning,
      });
    }),
  );
}
