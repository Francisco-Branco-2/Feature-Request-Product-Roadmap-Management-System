import { execute } from '../db.js';

export async function recordFeatureChange(feature, actorId, field, previous, next) {
  if (String(previous ?? '') === String(next ?? '')) return;
  await execute(
    `INSERT INTO registos_alteracao (pedido_id, autor_id, campo, valor_anterior, valor_novo)
     VALUES (?, ?, ?, ?, ?)`,
    [feature.pedido_origem_id, actorId, `feature_${field}`, previous == null ? null : String(previous), next == null ? null : String(next)],
  );
}
