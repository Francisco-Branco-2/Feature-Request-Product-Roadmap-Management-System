import { execute, query, queryOne } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { mapStory } from '../mappers.js';
import { asyncHandler } from './http.js';

export function registerStoriesRoutes(router) {
  router.post(
    '/requests/:number/user-story',
    requireAuth,
    requireRoles('product_owner'),
    asyncHandler(async (req, res) => {
      const row = await queryOne('SELECT * FROM pedidos WHERE id = ?', [Number(req.params.number)]);
      if (!row) return res.status(404).json({ error: 'Not found' });
      let { as_a, i_want, so_that, status, criteria } = req.body || {};
      if (!as_a) {
        as_a = 'utilizador do produto';
        i_want = row.titulo;
        so_that = row.beneficio;
      }
      if (
        [as_a, i_want, so_that].some(
          (value) => typeof value !== 'string' || !value.trim(),
        )
      ) {
        return res.status(400).json({ error: 'Os campos da user story são obrigatórios' });
      }
      if (
        criteria !== undefined &&
        (!Array.isArray(criteria) ||
          criteria.some((criterion) =>
            !criterion || typeof criterion.text !== 'string' || !criterion.text.trim(),
          ))
      ) {
        return res.status(400).json({ error: 'Cada critério de aceitação é obrigatório' });
      }

      let feat = await queryOne('SELECT * FROM funcionalidades WHERE pedido_origem_id = ?', [row.id]);
      if (!feat) {
        if (row.estado !== 'ADMITIDO_ANALISE') {
          await execute(
            `UPDATE pedidos SET estado = 'ADMITIDO_ANALISE',
             justificacao_decisao = COALESCE(justificacao_decisao, 'Admitido para gerar user story'),
             decidido_por = COALESCE(decidido_por, ?),
             decidido_em = COALESCE(decidido_em, UTC_TIMESTAMP(6))
           WHERE id = ?`,
            [req.user.id, row.id],
          );
        }
        const produtoId = row.produto_id;
        const espaco = await queryOne(
          'SELECT id FROM espacos_trabalho WHERE produto_id = ? ORDER BY id LIMIT 1',
          [produtoId],
        );
        const result = await execute(
          `INSERT INTO funcionalidades (produto_id, pedido_origem_id, espaco_id, titulo, estado, posicao_backlog)
         VALUES (?, ?, ?, ?, 'A_FAZER', NULL)`,
          [produtoId, row.id, espaco?.id || null, row.titulo],
        );
        feat = await queryOne('SELECT * FROM funcionalidades WHERE id = ?', [result.insertId]);
      }

      const existing = await queryOne(
        'SELECT * FROM user_stories WHERE funcionalidade_id = ? ORDER BY id DESC LIMIT 1',
        [feat.id],
      );
      const rascunho = status === 'approved' ? 0 : 1;
      let storyId;
      if (existing) {
        await execute(
          `UPDATE user_stories SET papel=?, pretendo=?, para_beneficio=?, rascunho=?, autor_id=?
         WHERE id=?`,
          [as_a, i_want, so_that, rascunho, req.user.id, existing.id],
        );
        storyId = existing.id;
      } else {
        const result = await execute(
          `INSERT INTO user_stories (funcionalidade_id, autor_id, papel, pretendo, para_beneficio, rascunho, gerada_por_ia)
         VALUES (?, ?, ?, ?, ?, ?, 1)`,
          [feat.id, req.user.id, as_a, i_want, so_that, rascunho],
        );
        storyId = result.insertId;
      }

      if (Array.isArray(criteria)) {
        await execute('DELETE FROM criterios_aceitacao WHERE user_story_id = ?', [storyId]);
        for (let i = 0; i < criteria.length; i++) {
          const c = criteria[i];
          await execute(
            `INSERT INTO criterios_aceitacao (user_story_id, definido_por, codigo, cenario_gherkin)
           VALUES (?, ?, ?, ?)`,
            [storyId, req.user.id, c.code || `CA${i + 1}`, c.text],
          );
        }
      }

      if (status === 'approved') {
        const av = await queryOne('SELECT interesse_clientes FROM avaliacoes_impacto WHERE pedido_id = ?', [
          row.id,
        ]);
        let effort = 3;
        const m = av?.interesse_clientes?.match(/effort:(\d+)/);
        if (m) effort = Number(m[1]);
        if (feat.estimativa_esforco == null) {
          await execute(
            `UPDATE funcionalidades SET
             estimativa_esforco = ?, unidade_esforco = 'STORY_POINTS',
             estimada_por = (SELECT utilizador_id FROM programadores ORDER BY utilizador_id LIMIT 1),
             estimada_em = UTC_TIMESTAMP(6),
             posicao_backlog = COALESCE(posicao_backlog, 0)
           WHERE id = ?`,
            [effort, feat.id],
          );
        }
      }

      const story = await queryOne(
        `SELECT us.*, f.pedido_origem_id FROM user_stories us
       JOIN funcionalidades f ON f.id = us.funcionalidade_id WHERE us.id = ?`,
        [storyId],
      );
      const ac = await query(
        'SELECT * FROM criterios_aceitacao WHERE user_story_id = ? ORDER BY id',
        [storyId],
      );
      res.json(mapStory(story, ac));
    }),
  );
}
