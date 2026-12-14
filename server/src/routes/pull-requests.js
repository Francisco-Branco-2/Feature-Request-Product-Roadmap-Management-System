import { query, queryOne, withTransaction } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { loadFeatureRowByCode } from '../helpers.js';
import { assertPullRequestExists, parsePullRequestReference } from '../pull-requests.js';
import { asyncHandler } from './http.js';
import { assertFeatureAccess } from './access.js';

export function registerPullRequestsRoutes(router) {
  router.get(
    '/features/:code/pull-requests',
    requireAuth,
    requireRoles('developer', 'product_owner', 'project_manager'),
    asyncHandler(async (req, res) => {
      const feature = await loadFeatureRowByCode(req.params.code);
      if (!feature) return res.status(404).json({ error: 'Feature not found' });
      await assertFeatureAccess(req.user, feature);
      const rows = await query(
        `SELECT pr.id, pr.identificador, pr.url, pr.criado_em, pr.associado_por,
         u.nome AS author_name, pr.user_story_id
       FROM pull_requests pr
       LEFT JOIN user_stories us ON us.id = pr.user_story_id
       JOIN utilizadores u ON u.id = pr.associado_por
       WHERE pr.funcionalidade_id = ? OR us.funcionalidade_id = ?
       ORDER BY pr.criado_em DESC, pr.id DESC`,
        [feature.id, feature.id],
      );
      res.json(rows.map((row) => ({
        id: Number(row.id),
        reference: row.identificador,
        url: row.url,
        created_at: row.criado_em,
        author_id: Number(row.associado_por),
        author_name: row.author_name,
        user_story_id: row.user_story_id == null ? null : Number(row.user_story_id),
      })));
    }),
  );

  router.post(
    '/features/:code/pull-requests',
    requireAuth,
    requireRoles('developer'),
    asyncHandler(async (req, res) => {
      const feature = await loadFeatureRowByCode(req.params.code);
      if (!feature) return res.status(404).json({ error: 'Feature not found' });
      await assertFeatureAccess(req.user, feature);
      const parsed = parsePullRequestReference(req.body?.reference);
      if (!parsed) {
        return res.status(400).json({
          error: 'Indique uma referência válida: https://github.com/organização/repositório/pull/123',
        });
      }
      const requestedStoryId = req.body?.user_story_id == null || req.body.user_story_id === ''
        ? null
        : Number(req.body.user_story_id);
      if (requestedStoryId != null) {
        if (!Number.isInteger(requestedStoryId) || requestedStoryId < 1) {
          return res.status(400).json({ error: 'User story inválida' });
        }
        const story = await queryOne(
          'SELECT id FROM user_stories WHERE id = ? AND funcionalidade_id = ?',
          [requestedStoryId, feature.id],
        );
        if (!story) return res.status(404).json({ error: 'User story não pertence à funcionalidade' });
      }

      await assertPullRequestExists(parsed);
      try {
        const pullRequestId = await withTransaction(async (tx) => {
          await tx.queryOne('SELECT id FROM funcionalidades WHERE id = ? FOR UPDATE', [feature.id]);
          const duplicate = await tx.queryOne(
            `SELECT pr.id FROM pull_requests pr
           LEFT JOIN user_stories us ON us.id = pr.user_story_id
           WHERE (pr.funcionalidade_id = ? OR us.funcionalidade_id = ?)
             AND LOWER(pr.identificador) = ? LIMIT 1 FOR UPDATE`,
            [feature.id, feature.id, parsed.identifier],
          );
          if (duplicate) {
            const error = new Error('Este pull request já está associado à funcionalidade');
            error.status = 409;
            throw error;
          }
          const inserted = await tx.execute(
            `INSERT INTO pull_requests
           (user_story_id, funcionalidade_id, associado_por, identificador, url)
           VALUES (?, ?, ?, ?, ?)`,
            [requestedStoryId, feature.id, req.user.id, parsed.identifier, parsed.url],
          );
          await tx.execute(
            `INSERT INTO registos_alteracao (pedido_id, autor_id, campo, valor_novo)
           VALUES (?, ?, 'feature_pull_request', ?)`,
            [feature.pedido_origem_id, req.user.id, parsed.url],
          );
          return inserted.insertId;
        });
        const row = await queryOne(
          `SELECT pr.id, pr.identificador, pr.url, pr.criado_em, pr.associado_por, u.nome AS author_name,
           pr.user_story_id
         FROM pull_requests pr JOIN utilizadores u ON u.id = pr.associado_por WHERE pr.id = ?`,
          [pullRequestId],
        );
        res.status(201).json({
          id: Number(row.id),
          reference: row.identificador,
          url: row.url,
          created_at: row.criado_em,
          author_id: Number(row.associado_por),
          author_name: row.author_name,
          user_story_id: row.user_story_id == null ? null : Number(row.user_story_id),
        });
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
          return res.status(409).json({ error: 'Este pull request já está associado à funcionalidade' });
        }
        throw error;
      }
    }),
  );

  router.delete(
    '/features/:code/pull-requests/:id',
    requireAuth,
    requireRoles('developer'),
    asyncHandler(async (req, res) => {
      const feature = await loadFeatureRowByCode(req.params.code);
      if (!feature) return res.status(404).json({ error: 'Feature not found' });
      await assertFeatureAccess(req.user, feature);
      const pullRequestId = Number(req.params.id);
      if (!Number.isInteger(pullRequestId) || pullRequestId < 1) {
        return res.status(400).json({ error: 'Identificador de pull request inválido' });
      }
      await withTransaction(async (tx) => {
        await tx.queryOne('SELECT id FROM funcionalidades WHERE id = ? FOR UPDATE', [feature.id]);
        const row = await tx.queryOne(
          `SELECT pr.identificador, pr.url FROM pull_requests pr
         LEFT JOIN user_stories us ON us.id = pr.user_story_id
         WHERE pr.id = ? AND (pr.funcionalidade_id = ? OR us.funcionalidade_id = ?)
         FOR UPDATE`,
          [pullRequestId, feature.id, feature.id],
        );
        if (!row) {
          const error = new Error('Pull request não encontrado nesta funcionalidade');
          error.status = 404;
          throw error;
        }
        await tx.execute('DELETE FROM pull_requests WHERE id = ?', [pullRequestId]);
        await tx.execute(
          `INSERT INTO registos_alteracao (pedido_id, autor_id, campo, valor_anterior)
         VALUES (?, ?, 'feature_pull_request', ?)`,
          [feature.pedido_origem_id, req.user.id, row.url],
        );
      });
      res.json({ ok: true });
    }),
  );
}
