import { query } from '../db.js';
import { requireAuth } from '../auth.js';
import { enrichRequest, relativeTime, STATUS_LABELS } from '../helpers.js';
import { STATUS_TO_DB, VIS_TO_DB } from '../mappers.js';
import { asyncHandler } from './http.js';
import { isCalendarDate as validDateFilter } from '../dates.js';

export function registerRequestSearchRoutes(router) {
  async function listRequests({ user, q, status, visibility, mine, category, tag_id, from, to }) {
    let sql = status === 'merged'
      ? `SELECT p.* FROM pedidos p WHERE p.fundido_em_id IS NOT NULL`
      : `SELECT p.* FROM pedidos p WHERE p.fundido_em_id IS NULL`;
    const params = [];
    if (mine && user) {
      sql += ' AND p.cliente_id = ?';
      params.push(user.id);
    }
    if (status) {
      if (status === 'in_backlog') {
        sql += ` AND p.estado = 'ADMITIDO_ANALISE'
        AND EXISTS (
          SELECT 1 FROM funcionalidades f
          JOIN user_stories us ON us.funcionalidade_id = f.id AND us.rascunho = 0
          WHERE f.pedido_origem_id = p.id
        )`;
      } else if (status !== 'merged') {
        sql += ' AND p.estado = ?';
        params.push(STATUS_TO_DB[status] || status);
      }
    }
    if (visibility) {
      sql += ' AND p.visibilidade = ?';
      params.push(VIS_TO_DB[visibility] || visibility);
    } else if (!user || user.role === 'customer') {
      if (user) {
        sql += ' AND (p.visibilidade = ? OR p.cliente_id = ?)';
        params.push('PUBLICO', user.id);
      } else {
        sql += ' AND p.visibilidade = ?';
        params.push('PUBLICO');
      }
    }
    if (category) {
      if (!Number.isInteger(Number(category)) || Number(category) < 1) {
        const error = new Error('category must be a positive integer');
        error.status = 400;
        throw error;
      }
      sql += ' AND p.categoria_id = ?';
      params.push(Number(category));
    }
    if (tag_id) {
      if (!Number.isInteger(Number(tag_id)) || Number(tag_id) < 1) {
        const error = new Error('tag_id must be a positive integer');
        error.status = 400;
        throw error;
      }
      sql += ` AND EXISTS (
      SELECT 1 FROM pedido_etiquetas pe
      WHERE pe.pedido_id = p.id AND pe.etiqueta_id = ?
    )`;
      params.push(Number(tag_id));
    }
    if (from && !validDateFilter(from)) {
      const error = new Error('from must be a valid YYYY-MM-DD date');
      error.status = 400;
      throw error;
    }
    if (to && !validDateFilter(to)) {
      const error = new Error('to must be a valid YYYY-MM-DD date');
      error.status = 400;
      throw error;
    }
    if (from && to && from > to) {
      const error = new Error('from must be before or equal to to');
      error.status = 400;
      throw error;
    }
    if (from) {
      sql += ' AND DATE(p.data_submissao) >= ?';
      params.push(from);
    }
    if (to) {
      sql += ' AND DATE(p.data_submissao) <= ?';
      params.push(to);
    }
    if (q) {
      sql += ' AND (p.titulo LIKE ? OR p.necessidade LIKE ? OR CAST(p.id AS CHAR) LIKE ?)';
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    sql += ' ORDER BY p.atualizado_em DESC';
    const rows = await query(sql, params);
    const out = [];
    for (const r of rows) {
      const enriched = await enrichRequest(r, user?.id);
      out.push({
        ...enriched,
        updated_relative: relativeTime(r.atualizado_em),
        status_label: STATUS_LABELS[enriched.status] || { pt: enriched.status, en: enriched.status },
      });
    }
    return out;
  }

  router.get(
    '/requests',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { q, status, visibility, mine, category, tag_id, from, to } = req.query;
      res.json(
        await listRequests({
          user: req.user,
          q,
          status,
          visibility,
          mine: mine === '1' || mine === 'true',
          category,
          tag_id,
          from,
          to,
        }),
      );
    }),
  );

  router.get(
    '/requests/search',
    requireAuth,
    asyncHandler(async (req, res) => {
      const q = String(req.query.q || '').trim();
      const { status, category, tag_id, from, to } = req.query;
      res.json(await listRequests({ user: req.user, q, visibility: 'public', status, category, tag_id, from, to }));
    }),
  );
}
