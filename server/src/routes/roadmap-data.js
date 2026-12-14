import { query } from '../db.js';
import { mapFeature, mapMilestone, mapRelease, quarterFromDate } from '../mappers.js';
import { authorizedWorkspaceIds, authorizedProductIds } from './access.js';

export async function loadRoadmapData(from, to, user) {
  const workspaceIds = await authorizedWorkspaceIds(user);
  const productIds = await authorizedProductIds(user);
  if (!workspaceIds.length || !productIds.length) {
    const error = new Error('Não tem acesso a um espaço de trabalho autorizado');
    error.status = 403;
    throw error;
  }
  let releaseSql = `SELECT * FROM releases WHERE produto_id IN (${productIds.map(() => '?').join(',')})`;
  const releaseParams = [...productIds];
  if (from) {
    releaseSql += ' AND data_fim >= ?';
    releaseParams.push(from);
  }
  if (to) {
    releaseSql += ' AND data_inicio <= ?';
    releaseParams.push(to);
  }
  releaseSql += ' ORDER BY data_fim';
  const releaseRows = await query(releaseSql, releaseParams);
  const releaseIds = releaseRows.map((release) => Number(release.id));
  const featuresByRelease = new Map(releaseIds.map((id) => [id, []]));
  if (releaseIds.length) {
    const featureRows = await query(
      `SELECT f.*, e.nome AS team_name, r.data_fim AS release_end, rf.release_id
       FROM funcionalidades f
       JOIN release_funcionalidades rf ON rf.funcionalidade_id = f.id AND rf.retirada_em IS NULL
       JOIN releases r ON r.id = rf.release_id
       LEFT JOIN equipas e ON e.id = f.equipa_id
       WHERE rf.release_id IN (${releaseIds.map(() => '?').join(',')})
         AND f.espaco_id IN (${workspaceIds.map(() => '?').join(',')})
       ORDER BY r.data_fim, f.posicao_backlog, f.pedido_origem_id`,
      [...releaseIds, ...workspaceIds],
    );
    for (const row of featureRows) {
      const feature = mapFeature(row);
      const releaseId = Number(row.release_id);
      const quarter = quarterFromDate(row.release_end);
      featuresByRelease.get(releaseId).push({
        id: feature.id,
        feature_id: feature.id,
        release_id: releaseId,
        quarter,
        lane: 'product',
        sort_order: featuresByRelease.get(releaseId).length + 1,
        code: feature.code,
        title: feature.title,
        status: feature.status,
        team: feature.team,
        progress: feature.progress,
      });
    }
  }
  const milestoneMap = new Map(releaseIds.map((id) => [id, []]));
  if (releaseIds.length) {
    const milestoneRows = await query(
      `SELECT * FROM marcos WHERE release_id IN (${releaseIds.map(() => '?').join(',')})
       ${from ? 'AND data_planeada >= ?' : ''}
       ${to ? 'AND data_planeada <= ?' : ''}
       ORDER BY data_planeada`,
      [...releaseIds, ...(from ? [from] : []), ...(to ? [to] : [])],
    );
    for (const milestone of milestoneRows) {
      milestoneMap.get(Number(milestone.release_id)).push(mapMilestone(milestone));
    }
  }
  const releases = releaseRows.map((row) => {
    const features = featuresByRelease.get(Number(row.id));
    const completed = features.filter((feature) => feature.status === 'done').length;
    return {
      ...mapRelease(row),
      milestones: milestoneMap.get(Number(row.id)),
      features,
      progress: features.length ? Math.round(completed / features.length * 100) : 0,
    };
  });
  const items = releases.flatMap((release) => release.features);
  const byQuarter = {};
  for (const item of items) {
    byQuarter[item.quarter] ||= [];
    byQuarter[item.quarter].push(item);
  }
  return { quarters: byQuarter, items, releases };
}
