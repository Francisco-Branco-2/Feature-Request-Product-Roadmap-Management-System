import { query, withTransaction } from './db.js';
import { isCalendarDate } from './dates.js';

function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

async function lockFeatureForPlanning(tx, featureId) {
  const feature = await tx.queryOne(
    `SELECT f.*, p.estado AS request_status
     FROM funcionalidades f JOIN pedidos p ON p.id = f.pedido_origem_id
     WHERE f.id = ? FOR UPDATE`,
    [featureId],
  );
  if (!feature) throw problem(404, 'Feature not found');
  return feature;
}

async function activeEstimate(tx, table, column, id, excludeFeatureId) {
  const rows = await tx.query(
    `SELECT COALESCE(SUM(f.estimativa_esforco), 0) AS used
     FROM ${table} relation
     JOIN funcionalidades f ON f.id = relation.funcionalidade_id
     WHERE relation.${column} = ? AND relation.retirada_em IS NULL
       AND f.id <> ?`,
    [id, excludeFeatureId],
  );
  return Number(rows[0]?.used || 0);
}

export async function assignFeatureTeam({ featureId, teamId, actorId }) {
  return withTransaction(async (tx) => {
    const feature = await lockFeatureForPlanning(tx, featureId);
    const workspacePermission = await tx.queryOne(
      `SELECT permissao FROM espaco_membros
       WHERE espaco_id = ? AND utilizador_id = ?`,
      [feature.espaco_id, actorId],
    );
    if (!workspacePermission || workspacePermission.permissao !== 'GESTAO') {
      throw problem(403, 'User cannot manage this workspace');
    }
    const sprintTeams = await tx.query(
      `SELECT s.equipa_id FROM sprint_funcionalidades sf
       JOIN sprints s ON s.id = sf.sprint_id
       WHERE sf.funcionalidade_id = ? AND sf.retirada_em IS NULL`,
      [feature.id],
    );
    if (teamId == null || teamId === '') {
      if (sprintTeams.some((sprint) => sprint.equipa_id != null)) {
        throw problem(409, 'Remove the feature from its team sprint before unassigning its team');
      }
      await tx.execute('UPDATE funcionalidades SET equipa_id = NULL WHERE id = ?', [feature.id]);
      return;
    }
    if (!Number.isInteger(Number(teamId)) || Number(teamId) < 1) {
      throw problem(400, 'Invalid team id');
    }

    const team = await tx.queryOne('SELECT * FROM equipas WHERE id = ? FOR UPDATE', [teamId]);
    if (!team) throw problem(404, 'Team not found');
    if (!feature.espaco_id) throw problem(409, 'Feature has no workspace');
    const membership = await tx.queryOne(
      'SELECT 1 AS allowed FROM espaco_equipas WHERE espaco_id = ? AND equipa_id = ?',
      [feature.espaco_id, team.id],
    );
    if (!membership) throw problem(403, 'Team is not authorized for this workspace');
    if (
      sprintTeams.some(
        (sprint) => sprint.equipa_id != null && Number(sprint.equipa_id) !== Number(team.id),
      )
    ) {
      throw problem(409, 'Feature team must match its active sprint team');
    }
    if (feature.request_status !== 'ADMITIDO_ANALISE') {
      throw problem(400, 'Team assignment requires an admitted feature');
    }
    if (!feature.estimativa_esforco) throw problem(400, 'Feature estimate is required');
    if (team.unidade_esforco && team.unidade_esforco !== feature.unidade_esforco) {
      throw problem(400, 'Team and feature effort units do not match');
    }

    if (team.capacidade != null) {
      const current = await tx.query(
        `SELECT COALESCE(SUM(estimativa_esforco), 0) AS used
        FROM funcionalidades WHERE equipa_id = ? AND id <> ? AND estado <> 'CONCLUIDA'`,
        [team.id, feature.id],
      );
      if (Number(current[0]?.used || 0) + Number(feature.estimativa_esforco) > Number(team.capacidade)) {
        throw problem(409, 'Team capacity would be exceeded');
      }
    }
    await tx.execute('UPDATE funcionalidades SET equipa_id = ? WHERE id = ?', [team.id, feature.id]);
  });
}

export async function updateFeatureEstimate({ featureId, estimate, requestedEstimatorId }) {
  if (
    estimate != null &&
    (!Number.isFinite(Number(estimate)) || Number(estimate) <= 0)
  ) {
    throw problem(400, 'Estimate must be greater than zero');
  }
  return withTransaction(async (tx) => {
    const feature = await lockFeatureForPlanning(tx, featureId);
    if (estimate != null && feature.request_status !== 'ADMITIDO_ANALISE') {
      throw problem(400, 'O pedido tem de estar admitido para análise antes de registar uma estimativa.');
    }
    const activeSprints = await tx.query(
      `SELECT s.id FROM sprint_funcionalidades sf
       JOIN sprints s ON s.id = sf.sprint_id
       WHERE sf.funcionalidade_id = ? AND sf.retirada_em IS NULL`,
      [feature.id],
    );
    const activeReleases = await tx.query(
      `SELECT r.id FROM release_funcionalidades rf
       JOIN releases r ON r.id = rf.release_id
       WHERE rf.funcionalidade_id = ? AND rf.retirada_em IS NULL`,
      [feature.id],
    );
    if (estimate == null && (feature.equipa_id || activeSprints.length || activeReleases.length)) {
      throw problem(409, 'Remove team, sprint, and release assignments before clearing the estimate');
    }

    if (estimate != null && feature.equipa_id) {
      const team = await tx.queryOne('SELECT * FROM equipas WHERE id = ? FOR UPDATE', [feature.equipa_id]);
      if (team?.capacidade != null) {
        const current = await tx.query(
          `SELECT COALESCE(SUM(estimativa_esforco), 0) AS used
           FROM funcionalidades WHERE equipa_id = ? AND id <> ? AND estado <> 'CONCLUIDA'`,
          [team.id, feature.id],
        );
        if (Number(current[0]?.used || 0) + Number(estimate) > Number(team.capacidade)) {
          throw problem(409, 'Team capacity would be exceeded');
        }
      }
    }
    for (const { id } of activeSprints) {
      const sprint = await tx.queryOne('SELECT * FROM sprints WHERE id = ? FOR UPDATE', [id]);
      const used = await activeEstimate(tx, 'sprint_funcionalidades', 'sprint_id', id, feature.id);
      if (sprint?.capacidade != null && used + Number(estimate) > Number(sprint.capacidade)) {
        throw problem(409, 'Sprint capacity would be exceeded');
      }
    }
    for (const { id } of activeReleases) {
      const release = await tx.queryOne('SELECT * FROM releases WHERE id = ? FOR UPDATE', [id]);
      const used = await activeEstimate(tx, 'release_funcionalidades', 'release_id', id, feature.id);
      if (release?.capacidade != null && used + Number(estimate) > Number(release.capacidade)) {
        throw problem(409, 'Release capacity would be exceeded');
      }
    }
    const estimator =
      requestedEstimatorId == null
        ? null
        : await tx.queryOne(
            'SELECT utilizador_id AS id FROM programadores WHERE utilizador_id = ?',
            [requestedEstimatorId],
          );
    const defaultEstimator = estimator ||
      await tx.queryOne('SELECT utilizador_id AS id FROM programadores ORDER BY utilizador_id LIMIT 1');
    if (estimate != null && !defaultEstimator) {
      throw problem(409, 'No developer is configured to estimate features');
    }
    await tx.execute(
      `UPDATE funcionalidades SET estimativa_esforco = ?, unidade_esforco = ?,
         estimada_por = ?, estimada_em = ?
       WHERE id = ?`,
      [
        estimate == null ? null : Number(estimate),
        estimate == null ? null : 'STORY_POINTS',
        estimate == null ? null : defaultEstimator.id,
        estimate == null ? null : new Date().toISOString().slice(0, 23).replace('T', ' '),
        feature.id,
      ],
    );
  });
}

export async function assignFeatureSprint({ featureId, sprintId, actorId }) {
  return withTransaction(async (tx) => {
    const feature = await lockFeatureForPlanning(tx, featureId);
    if (sprintId == null || sprintId === '') {
      await tx.execute(
        `UPDATE sprint_funcionalidades SET retirada_em = UTC_TIMESTAMP(6)
         WHERE funcionalidade_id = ? AND retirada_em IS NULL`,
        [feature.id],
      );
      return;
    }
    if (!Number.isInteger(Number(sprintId)) || Number(sprintId) < 1) {
      throw problem(400, 'Invalid sprint id');
    }
    const sprint = await tx.queryOne('SELECT * FROM sprints WHERE id = ? FOR UPDATE', [sprintId]);
    if (!sprint) throw problem(404, 'Sprint not found');
    if (Number(sprint.produto_id) !== Number(feature.produto_id)) {
      throw problem(400, 'Sprint belongs to another product');
    }
    if (sprint.equipa_id && Number(sprint.equipa_id) !== Number(feature.equipa_id)) {
      throw problem(400, 'Feature is not assigned to the sprint team');
    }
    if (feature.request_status !== 'ADMITIDO_ANALISE' || !feature.estimativa_esforco) {
      throw problem(400, 'Sprint planning requires an admitted feature with an estimate');
    }
    if (sprint.unidade_esforco && sprint.unidade_esforco !== feature.unidade_esforco) {
      throw problem(400, 'Sprint and feature effort units do not match');
    }
    const used = await activeEstimate(
      tx,
      'sprint_funcionalidades',
      'sprint_id',
      sprint.id,
      feature.id,
    );
    if (sprint.capacidade != null && used + Number(feature.estimativa_esforco) > Number(sprint.capacidade)) {
      throw problem(409, 'Sprint capacity would be exceeded');
    }

    await tx.execute(
      `UPDATE sprint_funcionalidades SET retirada_em = UTC_TIMESTAMP(6)
       WHERE funcionalidade_id = ? AND retirada_em IS NULL AND sprint_id <> ?`,
      [feature.id, sprint.id],
    );
    const existing = await tx.queryOne(
      `SELECT 1 AS present FROM sprint_funcionalidades
       WHERE sprint_id = ? AND funcionalidade_id = ?`,
      [sprint.id, feature.id],
    );
    if (existing) {
      await tx.execute(
        `UPDATE sprint_funcionalidades SET retirada_em = NULL, incluida_por = ?
         WHERE sprint_id = ? AND funcionalidade_id = ?`,
        [actorId, sprint.id, feature.id],
      );
    } else {
      await tx.execute(
        `INSERT INTO sprint_funcionalidades (sprint_id, funcionalidade_id, incluida_por)
         VALUES (?, ?, ?)`,
        [sprint.id, feature.id, actorId],
      );
    }
  });
}

export async function removeFeatureFromSprint({ featureId, sprintId }) {
  if (!Number.isInteger(Number(sprintId)) || Number(sprintId) < 1) {
    throw problem(400, 'Invalid sprint id');
  }
  return withTransaction(async (tx) => {
    const feature = await tx.queryOne(
      'SELECT id FROM funcionalidades WHERE id = ? FOR UPDATE',
      [featureId],
    );
    if (!feature) throw problem(404, 'Feature not found');
    const result = await tx.execute(
      `UPDATE sprint_funcionalidades SET retirada_em = UTC_TIMESTAMP(6)
       WHERE sprint_id = ? AND funcionalidade_id = ? AND retirada_em IS NULL`,
      [sprintId, feature.id],
    );
    if (!result.affectedRows) throw problem(404, 'Feature is not in this sprint');
  });
}

export async function assignFeatureRelease({ featureId, releaseId, actorId }) {
  return withTransaction(async (tx) => {
    const feature = await lockFeatureForPlanning(tx, featureId);
    if (releaseId == null || releaseId === '') {
      await tx.execute(
        `UPDATE release_funcionalidades SET retirada_em = UTC_TIMESTAMP(6)
         WHERE funcionalidade_id = ? AND retirada_em IS NULL`,
        [feature.id],
      );
      return;
    }
    if (!Number.isInteger(Number(releaseId)) || Number(releaseId) < 1) {
      throw problem(400, 'Invalid release id');
    }
    const release = await tx.queryOne('SELECT * FROM releases WHERE id = ? FOR UPDATE', [releaseId]);
    if (!release) throw problem(404, 'Release not found');
    if (Number(release.produto_id) !== Number(feature.produto_id)) {
      throw problem(400, 'Release belongs to another product');
    }
    if (feature.request_status !== 'ADMITIDO_ANALISE' || !feature.estimativa_esforco) {
      throw problem(400, 'Release planning requires an admitted feature with an estimate');
    }
    const used = await activeEstimate(
      tx,
      'release_funcionalidades',
      'release_id',
      release.id,
      feature.id,
    );
    if (release.capacidade != null && used + Number(feature.estimativa_esforco) > Number(release.capacidade)) {
      throw problem(409, 'Release capacity would be exceeded');
    }

    await tx.execute(
      `UPDATE release_funcionalidades SET retirada_em = UTC_TIMESTAMP(6)
       WHERE funcionalidade_id = ? AND retirada_em IS NULL AND release_id <> ?`,
      [feature.id, release.id],
    );
    const existing = await tx.queryOne(
      `SELECT 1 AS present FROM release_funcionalidades
       WHERE release_id = ? AND funcionalidade_id = ?`,
      [release.id, feature.id],
    );
    if (existing) {
      await tx.execute(
        `UPDATE release_funcionalidades SET retirada_em = NULL, incluida_por = ?
         WHERE release_id = ? AND funcionalidade_id = ?`,
        [actorId, release.id, feature.id],
      );
    } else {
      await tx.execute(
        `INSERT INTO release_funcionalidades (release_id, funcionalidade_id, incluida_por)
         VALUES (?, ?, ?)`,
        [release.id, feature.id, actorId],
      );
    }
  });
}

export async function removeFeatureFromRelease({ featureId, releaseId }) {
  if (!Number.isInteger(Number(releaseId)) || Number(releaseId) < 1) {
    throw problem(400, 'Invalid release id');
  }
  return withTransaction(async (tx) => {
    const feature = await tx.queryOne(
      'SELECT id FROM funcionalidades WHERE id = ? FOR UPDATE',
      [featureId],
    );
    if (!feature) throw problem(404, 'Feature not found');
    const result = await tx.execute(
      `UPDATE release_funcionalidades SET retirada_em = UTC_TIMESTAMP(6)
       WHERE release_id = ? AND funcionalidade_id = ? AND retirada_em IS NULL`,
      [releaseId, feature.id],
    );
    if (!result.affectedRows) throw problem(404, 'Feature is not in this release');
  });
}

export async function reorderBacklog(featureIds, workspaceIds) {
  return withTransaction(async (tx) => {
    if (!Array.isArray(workspaceIds) || !workspaceIds.length) {
      throw problem(403, 'User has no authorized workspace');
    }
    const rows = await tx.query(
      `SELECT id FROM funcionalidades
       WHERE espaco_id IN (${workspaceIds.map(() => '?').join(',')})
       ORDER BY id FOR UPDATE`,
      workspaceIds,
    );
    const validIds = new Set(rows.map((row) => Number(row.id)));
    if (
      !Array.isArray(featureIds) ||
      featureIds.length !== validIds.size ||
      new Set(featureIds.map(Number)).size !== featureIds.length ||
      featureIds.some((id) => !validIds.has(Number(id)))
    ) {
      throw problem(400, 'Order must include every feature exactly once');
    }
    for (let index = 0; index < featureIds.length; index++) {
      await tx.execute(
        'UPDATE funcionalidades SET posicao_backlog = ? WHERE id = ?',
        [index + 1, Number(featureIds[index])],
      );
    }
  });
}

export async function createSprint({ productId, teamId, number, startDate, endDate, capacity, actorId }) {
  if (!Number.isInteger(Number(productId)) || Number(productId) < 1) {
    throw problem(400, 'Product id is invalid');
  }
  if (teamId != null && (!Number.isInteger(Number(teamId)) || Number(teamId) < 1)) {
    throw problem(400, 'Team id is invalid');
  }
  if (!isCalendarDate(startDate) || !isCalendarDate(endDate) || endDate < startDate) {
    throw problem(400, 'Sprint dates are invalid');
  }
  if (!Number.isFinite(Number(capacity)) || Number(capacity) <= 0) {
    throw problem(400, 'Sprint capacity must be greater than zero');
  }
  const result = await withTransaction(async (tx) => {
    const product = await tx.queryOne('SELECT id FROM produtos WHERE id = ? FOR UPDATE', [productId]);
    if (!product) throw problem(404, 'Product not found');
    const nextNumber = number == null
      ? Number((await tx.queryOne('SELECT COALESCE(MAX(numero), 0) + 1 AS next FROM sprints WHERE produto_id = ?', [productId])).next)
      : Number(number);
    if (!Number.isInteger(nextNumber) || nextNumber < 1) throw problem(400, 'Sprint number is invalid');
    const team = teamId == null
      ? null
      : await tx.queryOne('SELECT id, unidade_esforco FROM equipas WHERE id = ?', [teamId]);
    if (teamId != null && !team) throw problem(404, 'Team not found');
    if (team) {
      const workspace = await tx.queryOne(
        `SELECT et.espaco_id FROM espaco_equipas et
         JOIN espacos_trabalho w ON w.id = et.espaco_id
         WHERE w.produto_id = ? AND et.equipa_id = ?`,
        [productId, team.id],
      );
      if (!workspace) throw problem(403, 'Team is not authorized for this product');
      const permission = await tx.queryOne(
        `SELECT permissao FROM espaco_membros
         WHERE espaco_id = ? AND utilizador_id = ?`,
        [workspace.espaco_id, actorId],
      );
      if (!permission || permission.permissao !== 'GESTAO') {
        throw problem(403, 'User cannot manage this workspace');
      }
    }
    const created = await tx.execute(
      `INSERT INTO sprints (produto_id, equipa_id, numero, data_inicio, data_fim, capacidade, unidade_esforco)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [productId, team?.id || null, nextNumber, startDate, endDate, Number(capacity), team?.unidade_esforco || 'STORY_POINTS'],
    );
    return created.insertId;
  });
  return result;
}

export async function createRelease({ productId, name, startDate, endDate, capacity, actorId }) {
  if (!Number.isInteger(Number(productId)) || Number(productId) < 1) {
    throw problem(400, 'Product id is invalid');
  }
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 150 || !isCalendarDate(startDate) || !isCalendarDate(endDate) || endDate < startDate) {
    throw problem(400, 'Release name and valid dates are required');
  }
  if (capacity == null || !Number.isFinite(Number(capacity)) || Number(capacity) < 0) {
    throw problem(400, 'Release capacity is required and must be zero or greater');
  }
  const result = await query(
    'SELECT id FROM produtos WHERE id = ?',
    [productId],
  );
  if (!result.length) throw problem(404, 'Product not found');
  const inserted = await withTransaction((tx) =>
    tx.execute(
      `INSERT INTO releases (produto_id, nome, data_inicio, data_fim, capacidade, criada_por)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [productId, name.trim(), startDate, endDate, capacity == null ? null : Number(capacity), actorId],
    ),
  );
  return inserted.insertId;
}

export async function getActiveSprintTotals() {
  return query(
    `SELECT s.id, s.produto_id, s.equipa_id, s.numero, s.data_inicio, s.data_fim,
       s.capacidade, s.unidade_esforco,
       COALESCE(SUM(f.estimativa_esforco), 0) AS used
     FROM sprints s
     LEFT JOIN sprint_funcionalidades sf ON sf.sprint_id = s.id AND sf.retirada_em IS NULL
     LEFT JOIN funcionalidades f ON f.id = sf.funcionalidade_id
     GROUP BY s.id
     ORDER BY s.data_inicio, s.numero`,
  );
}
