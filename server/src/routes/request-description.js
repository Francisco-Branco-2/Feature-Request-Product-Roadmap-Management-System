import { withTransaction } from '../db.js';

export async function saveRequestDescription(
  requestId,
  authorId,
  { need, benefit },
  { allowClosed = false } = {},
) {
  const needText = typeof need === 'string' ? need.trim() : null;
  const benefitText = typeof benefit === 'string' ? benefit.trim() : null;
  if (!needText || !benefitText) {
    const error = new Error('A descrição (necessidade e benefício) é obrigatória.');
    error.status = 400;
    throw error;
  }
  if (needText.length > 2000 || benefitText.length > 2000) {
    const error = new Error('need and benefit must not exceed 2000 characters');
    error.status = 400;
    throw error;
  }
  await withTransaction(async (tx) => {
    const row = await tx.queryOne('SELECT * FROM pedidos WHERE id = ? FOR UPDATE', [requestId]);
    if (!row) {
      const error = new Error('Not found');
      error.status = 404;
      throw error;
    }
    if (!allowClosed && row.estado !== 'PENDENTE_ANALISE') {
      const error = new Error('Only pending requests can be edited');
      error.status = 409;
      throw error;
    }
    if (row.necessidade === needText && row.beneficio === benefitText) return;

    const latest = await tx.queryOne(
      'SELECT COALESCE(MAX(numero), 0) AS numero FROM versoes_descricao WHERE pedido_id = ?',
      [row.id],
    );
    await tx.execute(
      `INSERT INTO versoes_descricao (pedido_id, autor_id, numero, texto, beneficio)
       VALUES (?, ?, ?, ?, ?)`,
      [row.id, authorId, Number(latest.numero) + 1, needText, benefitText],
    );
    if (row.necessidade !== needText) {
      await tx.execute(
        `INSERT INTO registos_alteracao (pedido_id, autor_id, campo, valor_anterior, valor_novo)
         VALUES (?, ?, 'necessidade', ?, ?)`,
        [row.id, authorId, row.necessidade, needText],
      );
    }
    if (row.beneficio !== benefitText) {
      await tx.execute(
        `INSERT INTO registos_alteracao (pedido_id, autor_id, campo, valor_anterior, valor_novo)
         VALUES (?, ?, 'beneficio', ?, ?)`,
        [row.id, authorId, row.beneficio, benefitText],
      );
    }
    await tx.execute(
      'UPDATE pedidos SET necessidade = ?, beneficio = ? WHERE id = ?',
      [needText, benefitText, row.id],
    );
  });
}
