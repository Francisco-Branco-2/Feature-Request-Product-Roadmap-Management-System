import { execute, query, queryOne, withTransaction } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { createNotification } from '../email.js';
import { aiPrioritize, enrichRequest } from '../helpers.js';
import { STATUS_TO_DB, VIS_TO_DB } from '../mappers.js';
import { asyncHandler } from './http.js';
import { saveRequestDescription } from './request-description.js';

export function registerRequestTriageRoutes(router) {
  router.patch(
    '/requests/:number',
    requireAuth,
    requireRoles('product_owner'),
    asyncHandler(async (req, res) => {
      const row = await queryOne('SELECT * FROM pedidos WHERE id = ?', [Number(req.params.number)]);
      if (!row) return res.status(404).json({ error: 'Not found' });
      const {
        status,
        visibility,
        category_id,
        business_value,
        effort,
        final_priority,
        rejection_reason,
        title,
        need,
        benefit,
        tag_ids,
      } = req.body || {};
      if (category_id !== undefined) {
        if (!Number.isInteger(Number(category_id)) || Number(category_id) < 1) {
          return res.status(400).json({ error: 'A categoria é obrigatória.' });
        }
        const category = await queryOne('SELECT id FROM categorias WHERE id = ? AND produto_id = ?', [
          Number(category_id), row.produto_id,
        ]);
        if (!category) return res.status(400).json({ error: 'Categoria inválida para o produto.' });
      }
      if (business_value !== undefined && !['low', 'medium', 'high'].includes(business_value)) {
        return res.status(400).json({ error: 'O valor de negócio é obrigatório.' });
      }
      if ((STATUS_TO_DB[status] || status) === 'REJEITADO' &&
          (typeof rejection_reason !== 'string' || !rejection_reason.trim())) {
        return res.status(400).json({ error: 'A justificação é obrigatória.' });
      }
      if (tag_ids !== undefined && !Array.isArray(tag_ids)) {
        return res.status(400).json({ error: 'tag_ids must be an array' });
      }
      if (Array.isArray(tag_ids)) {
        const ids = tag_ids.map(Number);
        if (ids.some((id) => !Number.isInteger(id) || id < 1) || new Set(ids).size !== ids.length) {
          return res.status(400).json({ error: 'tag_ids must contain unique positive integers' });
        }
        const valid = await query(
          `SELECT id FROM etiquetas WHERE produto_id = ? AND id IN (${ids.map(() => '?').join(',') || 'NULL'})`,
          [row.produto_id, ...ids],
        );
        if (valid.length !== ids.length) {
          return res.status(400).json({ error: 'One or more tags do not belong to this product' });
        }
      }
      if (
        status &&
        !['pending_analysis', 'admitted', 'rejected', 'PENDENTE_ANALISE', 'ADMITIDO_ANALISE', 'REJEITADO'].includes(status)
      ) {
        return res.status(400).json({ error: 'Invalid request status' });
      }
      if (need !== undefined || benefit !== undefined) {
        await saveRequestDescription(
          row.id,
          req.user.id,
          {
            need: need ?? row.necessidade,
            benefit: benefit ?? row.beneficio,
          },
          { allowClosed: true },
        );
      }

      const fields = [];
      const params = [];
      const set = (col, val) => {
        if (val !== undefined) {
          fields.push(`${col} = ?`);
          params.push(val);
        }
      };
      set('titulo', title);
      set('categoria_id', category_id);

      if (status && (STATUS_TO_DB[status] || status) !== 'ADMITIDO_ANALISE') {
        const planned = await queryOne(
          `SELECT 1 AS present FROM funcionalidades f
         LEFT JOIN sprint_funcionalidades sf ON sf.funcionalidade_id = f.id AND sf.retirada_em IS NULL
         LEFT JOIN release_funcionalidades rf ON rf.funcionalidade_id = f.id AND rf.retirada_em IS NULL
         WHERE f.pedido_origem_id = ? AND (sf.sprint_id IS NOT NULL OR rf.release_id IS NOT NULL)
         LIMIT 1`,
          [row.id],
        );
        if (planned) return res.status(409).json({ error: 'Remove sprint and release planning before changing this request status' });
      }

      if (visibility !== undefined) {
        const vis = VIS_TO_DB[visibility] || visibility;
        set('visibilidade', vis);
        if (vis === 'PUBLICO' && !row.descricao_publica) {
          set('descricao_publica', row.necessidade);
        }
      }

      const statusChanged = status && (STATUS_TO_DB[status] || status) !== row.estado;
      if (statusChanged) {
        const dbStatus = STATUS_TO_DB[status] || status;
        set('estado', dbStatus);
        if (dbStatus === 'PENDENTE_ANALISE') {
          set('justificacao_decisao', null);
          set('decidido_por', null);
          set('decidido_em', null);
        } else {
          set(
            'justificacao_decisao',
            rejection_reason ||
              (dbStatus === 'REJEITADO'
                ? 'Rejeitado pela Product Owner'
                : 'Admitido para análise pela Product Owner'),
          );
          set('decidido_por', req.user.id);
          set('decidido_em', new Date().toISOString().slice(0, 23).replace('T', ' '));
        }
      }

      if (fields.length) {
        params.push(row.id);
        if (statusChanged && (STATUS_TO_DB[status] || status) === 'ADMITIDO_ANALISE') {
          await withTransaction(async (tx) => {
            await tx.execute(`UPDATE pedidos SET ${fields.join(', ')} WHERE id = ?`, params);
            const workspace = await tx.queryOne(
              `SELECT w.id FROM espacos_trabalho w
               JOIN espaco_membros m ON m.espaco_id = w.id AND m.utilizador_id = ?
               WHERE w.produto_id = ? AND m.permissao = 'GESTAO' ORDER BY w.id LIMIT 1`,
              [req.user.id, row.produto_id],
            );
            if (!workspace) throw Object.assign(new Error('Não tem permissão para admitir pedidos neste produto.'), { status: 403 });
            await tx.execute(
              `INSERT INTO funcionalidades (produto_id, pedido_origem_id, espaco_id, titulo, estado)
               VALUES (?, ?, ?, ?, 'A_FAZER')
               ON DUPLICATE KEY UPDATE pedido_origem_id = pedido_origem_id`,
              [row.produto_id, row.id, workspace.id, title ?? row.titulo],
            );
          });
        } else {
          await execute(`UPDATE pedidos SET ${fields.join(', ')} WHERE id = ?`, params);
        }
      }

      if (business_value !== undefined || effort !== undefined || final_priority !== undefined) {
        const existing = await queryOne('SELECT * FROM avaliacoes_impacto WHERE pedido_id = ?', [
          row.id,
        ]);
        const interesse = `effort:${effort ?? ''}|priority:${final_priority ?? ''}`;
        const valor = business_value || existing?.valor_negocio || 'n/d';
        if (existing) {
          await execute(
            `UPDATE avaliacoes_impacto SET valor_negocio = ?, interesse_clientes = ?, avaliador_id = ?
           WHERE pedido_id = ?`,
            [valor, interesse, req.user.id, row.id],
          );
        } else {
          await execute(
            `INSERT INTO avaliacoes_impacto (pedido_id, avaliador_id, valor_negocio, interesse_clientes)
           VALUES (?, ?, ?, ?)`,
            [row.id, req.user.id, valor, interesse],
          );
        }
      }

      if (Array.isArray(tag_ids)) {
        const ids = tag_ids.map(Number);
        await withTransaction(async (tx) => {
          await tx.execute('DELETE FROM pedido_etiquetas WHERE pedido_id = ?', [row.id]);
          for (const id of ids) {
            await tx.execute(
              'INSERT INTO pedido_etiquetas (pedido_id, etiqueta_id) VALUES (?, ?)',
              [row.id, id],
            );
          }
        });
      }

      if (statusChanged) {
        await execute(
          `INSERT INTO registos_alteracao (pedido_id, autor_id, campo, valor_anterior, valor_novo)
         VALUES (?, ?, 'estado', ?, ?)`,
          [row.id, req.user.id, row.estado, STATUS_TO_DB[status] || status],
        );
        if (status === 'rejected' || status === 'admitted') {
          const title =
            status === 'admitted' ? `Pedido #${row.id} admitido` : `Pedido #${row.id} rejeitado`;
          await createNotification({
            recipientId: row.cliente_id,
            requestId: row.id,
            title,
            body: rejection_reason || '',
            link: `/customer/requests/${row.id}`,
          });
        }
      }

      await aiPrioritize(row.id, req.user.id);
      const updated = await queryOne('SELECT * FROM pedidos WHERE id = ?', [row.id]);
      res.json(await enrichRequest(updated, req.user.id));
    }),
  );

  router.post(
    '/requests/:number/ai-priority',
    requireAuth,
    requireRoles('product_owner'),
    asyncHandler(async (req, res) => {
      const row = await queryOne('SELECT * FROM pedidos WHERE id = ?', [Number(req.params.number)]);
      if (!row) return res.status(404).json({ error: 'Not found' });
      const impact = await queryOne('SELECT pedido_id FROM avaliacoes_impacto WHERE pedido_id = ?', [row.id]);
      if (!impact) return res.status(422).json({ error: 'Dados insuficientes para atualizar a sugestão de IA.' });
      res.json(await aiPrioritize(row.id, req.user.id));
    }),
  );
}
