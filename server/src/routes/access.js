import { query, queryOne } from '../db.js';

export async function authorizedTeamIds(user) {
  if (user.role === 'developer') {
    const rows = await query(
      'SELECT equipa_id AS id FROM equipa_membros WHERE programador_id = ? ORDER BY equipa_id',
      [user.id],
    );
    return rows.map((row) => Number(row.id));
  }
  if (user.role === 'product_owner' || user.role === 'project_manager') {
    const rows = await query(
      `SELECT DISTINCT ee.equipa_id AS id
       FROM espaco_equipas ee
       JOIN espaco_membros em ON em.espaco_id = ee.espaco_id
       WHERE em.utilizador_id = ? ORDER BY ee.equipa_id`,
      [user.id],
    );
    return rows.map((row) => Number(row.id));
  }
  return [];
}

export async function authorizedWorkspaceIds(user) {
  const rows = await query(
    'SELECT espaco_id AS id FROM espaco_membros WHERE utilizador_id = ? ORDER BY espaco_id',
    [user.id],
  );
  return rows.map((row) => Number(row.id));
}

export async function authorizedProductIds(user) {
  const workspaceIds = await authorizedWorkspaceIds(user);
  if (!workspaceIds.length) return [];
  const rows = await query(
    `SELECT DISTINCT produto_id AS id FROM espacos_trabalho
     WHERE id IN (${workspaceIds.map(() => '?').join(',')}) ORDER BY produto_id`,
    workspaceIds,
  );
  return rows.map((row) => Number(row.id));
}

export async function assertProductAccess(user, productId) {
  const allowedProductIds = await authorizedProductIds(user);
  if (!allowedProductIds.includes(Number(productId))) {
    const error = new Error('Não tem acesso ao produto solicitado');
    error.status = 403;
    throw error;
  }
}

export async function assertReleaseAccess(user, releaseId) {
  const release = await queryOne('SELECT id, produto_id, data_inicio, data_fim FROM releases WHERE id = ?', [releaseId]);
  if (!release) {
    const error = new Error('Release not found');
    error.status = 404;
    throw error;
  }
  await assertProductAccess(user, release.produto_id);
  return release;
}

export async function assertSprintAccess(user, sprintId) {
  const sprint = await queryOne('SELECT id, produto_id, equipa_id FROM sprints WHERE id = ?', [sprintId]);
  if (!sprint) {
    const error = new Error('Sprint not found');
    error.status = 404;
    throw error;
  }
  await assertProductAccess(user, sprint.produto_id);
  if (sprint.equipa_id != null) {
    const teamIds = await authorizedTeamIds(user);
    if (!teamIds.includes(Number(sprint.equipa_id))) {
      const error = new Error('Não tem acesso a esta equipa');
      error.status = 403;
      throw error;
    }
  }
  return sprint;
}

export async function assertFeatureAccess(user, feature) {
  if (user.role === 'developer') {
    const member = feature.equipa_id == null
      ? null
      : await queryOne(
          'SELECT 1 AS allowed FROM equipa_membros WHERE equipa_id = ? AND programador_id = ?',
          [feature.equipa_id, user.id],
        );
    if (!member) {
      const error = new Error('Não tem permissão para aceder a esta equipa ou funcionalidade');
      error.status = 403;
      throw error;
    }
    return;
  }
  if (user.role === 'product_owner' || user.role === 'project_manager') {
    let membership = null;
    if (feature.espaco_id != null) {
      membership = await queryOne(
        'SELECT 1 AS allowed FROM espaco_membros WHERE espaco_id = ? AND utilizador_id = ?',
        [feature.espaco_id, user.id],
      );
    }
    if (!membership && feature.equipa_id != null) {
      membership = await queryOne(
        `SELECT 1 AS allowed FROM espaco_equipas ee
         JOIN espaco_membros em ON em.espaco_id = ee.espaco_id
         WHERE ee.equipa_id = ? AND em.utilizador_id = ?`,
        [feature.equipa_id, user.id],
      );
    }
    if (membership) return;
  }
  const error = new Error('Não tem permissão para aceder a esta equipa ou funcionalidade');
  error.status = 403;
  throw error;
}
