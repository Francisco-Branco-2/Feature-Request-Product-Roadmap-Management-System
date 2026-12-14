import { withTransaction } from '../db.js';

export async function writeFeatureDependency(featureId, dependencyCode, actorId, { replace = true } = {}) {
  await withTransaction(async (tx) => {
    await tx.query('SELECT id FROM funcionalidades FOR UPDATE');
    const dependent = await tx.queryOne('SELECT * FROM funcionalidades WHERE id = ?', [featureId]);
    if (!dependent) {
      const error = new Error('Feature not found');
      error.status = 404;
      throw error;
    }
    if (replace) {
      await tx.execute('DELETE FROM dependencias_funcionalidade WHERE dependente_id = ?', [featureId]);
    }
    if (!dependencyCode) return;

    const requestId = Number(String(dependencyCode).replace(/^F-/i, ''));
    if (!Number.isInteger(requestId) || requestId < 1) {
      const error = new Error('Invalid dependency code');
      error.status = 400;
      throw error;
    }
    const blocker = await tx.queryOne(
      'SELECT id, produto_id FROM funcionalidades WHERE pedido_origem_id = ?',
      [requestId],
    );
    if (!blocker) {
      const error = new Error('Dependency feature not found');
      error.status = 404;
      throw error;
    }
    if (Number(blocker.id) === Number(featureId)) {
      const error = new Error('A feature cannot depend on itself');
      error.status = 400;
      throw error;
    }
    if (Number(blocker.produto_id) !== Number(dependent.produto_id)) {
      const error = new Error('Dependency must belong to the same product');
      error.status = 400;
      throw error;
    }
    if (!replace) {
      const existing = await tx.queryOne(
        'SELECT 1 AS present FROM dependencias_funcionalidade WHERE dependente_id = ? AND bloqueadora_id = ?',
        [featureId, blocker.id],
      );
      if (existing) {
        const error = new Error('Dependency already exists');
        error.status = 409;
        throw error;
      }
    }
    const edges = await tx.query(
      'SELECT dependente_id, bloqueadora_id FROM dependencias_funcionalidade',
    );
    const blockersByFeature = new Map();
    for (const edge of edges) {
      const id = Number(edge.dependente_id);
      if (!blockersByFeature.has(id)) blockersByFeature.set(id, []);
      blockersByFeature.get(id).push(Number(edge.bloqueadora_id));
    }
    const pending = [Number(blocker.id)];
    const visited = new Set();
    while (pending.length) {
      const current = pending.pop();
      if (current === Number(featureId)) {
        const error = new Error('Dependency would create a cycle');
        error.status = 409;
        throw error;
      }
      if (visited.has(current)) continue;
      visited.add(current);
      pending.push(...(blockersByFeature.get(current) || []));
    }

    const author = await tx.queryOne(
      'SELECT utilizador_id AS id FROM programadores WHERE utilizador_id = ?',
      [actorId],
    ) || await tx.queryOne('SELECT utilizador_id AS id FROM programadores ORDER BY utilizador_id LIMIT 1');
    if (!author) {
      const error = new Error('No developer is configured to record dependencies');
      error.status = 409;
      throw error;
    }
    await tx.execute(
      `INSERT INTO dependencias_funcionalidade (dependente_id, bloqueadora_id, autor_id)
       VALUES (?, ?, ?)`,
      [featureId, blocker.id, author.id],
    );
  });
}
