import { execute, query, queryOne } from '../db.js';
import { requireAuth, requireRoles } from '../auth.js';
import { createNotification } from '../email.js';
import { loadFeatureByCode, loadFeatureRowByCode } from '../helpers.js';
import { FEATURE_STATUS_TO_DB } from '../mappers.js';
import {
  assignFeatureRelease,
  assignFeatureSprint,
  assignFeatureTeam,
  updateFeatureEstimate,
} from '../planning.js';
import { asyncHandler } from './http.js';
import { assertReleaseAccess, assertSprintAccess, assertFeatureAccess } from './access.js';
import { recordFeatureChange } from './feature-changes.js';
import { writeFeatureDependency } from './feature-dependencies.js';

export function registerFeatureUpdatesRoutes(router) {
  router.patch(
    '/features/:code',
    requireAuth,
    requireRoles('developer', 'product_owner', 'project_manager'),
    asyncHandler(async (req, res) => {
      const feat = await loadFeatureRowByCode(req.params.code);
      if (!feat) return res.status(404).json({ error: 'Not found' });
      await assertFeatureAccess(req.user, feat);
      const {
        status,
        estimate_points,
        team,
        team_id,
        sprint,
        sprint_id,
        assignee_id,
        dependency_code,
        progress,
        release_id,
      } = req.body || {};
      if (
        ((team !== undefined || team_id !== undefined) &&
          !['product_owner', 'project_manager'].includes(req.user.role)) ||
        ((release_id !== undefined) && !['product_owner', 'project_manager'].includes(req.user.role)) ||
        ((sprint !== undefined || sprint_id !== undefined) && req.user.role !== 'product_owner')
      ) {
        return res.status(403).json({ error: 'Forbidden for this planning change' });
      }
      if (status !== undefined && req.user.role === 'developer' &&
          Number(feat.responsavel_id) !== req.user.id) {
        return res.status(403).json({ error: 'Só a pessoa responsável pode alterar o estado.' });
      }
      if (
        status !== undefined &&
        !['backlog', 'ready', 'in_development', 'done'].includes(status)
      ) {
        return res.status(400).json({ error: 'Invalid feature status' });
      }
      if (
        estimate_points !== undefined &&
        estimate_points !== null &&
        (!Number.isFinite(Number(estimate_points)) || Number(estimate_points) <= 0)
      ) {
        return res.status(400).json({ error: 'A estimativa tem de ser positiva.' });
      }

      const fields = [];
      const params = [];
      const set = (col, val) => {
        if (val !== undefined) {
          fields.push(`${col} = ?`);
          params.push(val);
        }
      };

      if (status !== undefined) {
        const dbStatus = FEATURE_STATUS_TO_DB[status] || status;
        set('estado', dbStatus);
        if (status === 'backlog') {
          set('posicao_backlog', null);
          set('data_inicio', null);
          set('data_conclusao', null);
        } else if (status === 'ready') {
          set('posicao_backlog', feat.posicao_backlog || 1);
          set('data_inicio', null);
          set('data_conclusao', null);
        } else if (status === 'in_development') {
          set('data_inicio', feat.data_inicio || new Date().toISOString().slice(0, 23).replace('T', ' '));
          set('data_conclusao', null);
        } else if (status === 'done') {
          set(
            'data_inicio',
            feat.data_inicio || new Date().toISOString().slice(0, 23).replace('T', ' '),
          );
          set('data_conclusao', new Date().toISOString().slice(0, 23).replace('T', ' '));
        }
      }

      if (estimate_points !== undefined) {
        await updateFeatureEstimate({
          featureId: feat.id,
          estimate: estimate_points,
          requestedEstimatorId: assignee_id ?? feat.responsavel_id,
        });
      }

      if (assignee_id !== undefined) {
        if (assignee_id == null) set('responsavel_id', null);
        else {
          const dev = await queryOne(
            'SELECT utilizador_id AS id FROM programadores WHERE utilizador_id = ?',
            [assignee_id],
          );
          if (dev) set('responsavel_id', assignee_id);
        }
      }

      if (fields.length) {
        params.push(feat.id);
        await execute(`UPDATE funcionalidades SET ${fields.join(', ')} WHERE id = ?`, params);
      }

      if (team !== undefined || team_id !== undefined) {
        let selectedId = team_id;
        if (selectedId === undefined && team) {
          const found = await queryOne('SELECT id FROM equipas WHERE nome = ?', [team]);
          if (!found) return res.status(404).json({ error: 'Team not found' });
          selectedId = found.id;
        }
        await assignFeatureTeam({
          featureId: feat.id,
          teamId: selectedId == null || selectedId === '' ? null : Number(selectedId),
          actorId: req.user.id,
        });
      }

      if (dependency_code !== undefined) {
        const previousDependency = await queryOne(
          `SELECT blocker.pedido_origem_id
         FROM dependencias_funcionalidade d
         JOIN funcionalidades blocker ON blocker.id = d.bloqueadora_id
         WHERE d.dependente_id = ? ORDER BY blocker.pedido_origem_id LIMIT 1`,
          [feat.id],
        );
        if (dependency_code) {
          const dependencyNumber = Number(String(dependency_code).trim().replace(/^F-/i, ''));
          if (Number.isInteger(dependencyNumber) && dependencyNumber > 0) {
            const dependency = await loadFeatureRowByCode(`F-${dependencyNumber}`);
            if (dependency) await assertFeatureAccess(req.user, dependency);
          }
        }
        await writeFeatureDependency(feat.id, dependency_code, req.user.id);
        await recordFeatureChange(
          feat,
          req.user.id,
          'dependency',
          previousDependency ? `F-${previousDependency.pedido_origem_id}` : null,
          dependency_code || null,
        );
      }

      if (release_id !== undefined) {
        const previousRelease = await queryOne(
          `SELECT release_id FROM release_funcionalidades
         WHERE funcionalidade_id = ? AND retirada_em IS NULL
         ORDER BY incluida_em DESC LIMIT 1`,
          [feat.id],
        );
        const selectedReleaseId = release_id == null || release_id === '' ? null : Number(release_id);
        if (selectedReleaseId != null) await assertReleaseAccess(req.user, selectedReleaseId);
        await assignFeatureRelease({
          featureId: feat.id,
          releaseId: selectedReleaseId,
          actorId: req.user.id,
        });
        await recordFeatureChange(
          feat,
          req.user.id,
          'release',
          previousRelease?.release_id,
          selectedReleaseId,
        );
      }

      if (sprint !== undefined || sprint_id !== undefined) {
        const previousSprint = await queryOne(
          `SELECT sprint_id FROM sprint_funcionalidades
         WHERE funcionalidade_id = ? AND retirada_em IS NULL
         ORDER BY incluida_em DESC LIMIT 1`,
          [feat.id],
        );
        let selectedSprintId = sprint_id;
        if (selectedSprintId === undefined && sprint) {
          const number = Number(String(sprint).replace(/\D+/g, ''));
          if (!Number.isInteger(number) || number < 1) {
            return res.status(400).json({ error: 'Invalid sprint' });
          }
          const found = await queryOne(
            'SELECT id FROM sprints WHERE numero = ? AND produto_id = ?',
            [number, feat.produto_id],
          );
          if (!found) return res.status(404).json({ error: 'Sprint not found' });
          selectedSprintId = found.id;
        }
        selectedSprintId = selectedSprintId == null || selectedSprintId === ''
          ? null
          : Number(selectedSprintId);
        if (selectedSprintId != null) await assertSprintAccess(req.user, selectedSprintId);
        await assignFeatureSprint({
          featureId: feat.id,
          sprintId: selectedSprintId,
          actorId: req.user.id,
        });
        await recordFeatureChange(
          feat,
          req.user.id,
          'sprint',
          previousSprint?.sprint_id,
          selectedSprintId,
        );
      }

      void progress;

      if (status === 'in_development') {
        const recipients = await query(
          `SELECT utilizador_id AS id, 'product_owner' AS role FROM product_owners
         UNION SELECT utilizador_id AS id, 'project_manager' AS role FROM gestores_projeto`,
        );
        for (const r of recipients) {
          const featureLink =
            r.role === 'product_owner'
              ? `/po/features/${req.params.code}`
              : `/pm/features/${req.params.code}`;
          await createNotification({
            recipientId: r.id,
            requestId: feat.pedido_origem_id,
            title: `${req.params.code} em desenvolvimento`,
            body: `${req.params.code} passou a Em desenvolvimento.`,
            link: featureLink,
          });
        }
      }

      const updatedFeature = await loadFeatureRowByCode(req.params.code);
      if (status !== undefined) {
        await recordFeatureChange(feat, req.user.id, 'status', feat.estado, updatedFeature.estado);
      }
      if (estimate_points !== undefined) {
        await recordFeatureChange(
          feat,
          req.user.id,
          'estimate',
          feat.estimativa_esforco,
          updatedFeature.estimativa_esforco,
        );
      }
      if (team !== undefined || team_id !== undefined) {
        await recordFeatureChange(
          feat,
          req.user.id,
          'team',
          feat.equipa_id,
          updatedFeature.equipa_id,
        );
      }
      if (assignee_id !== undefined) {
        await recordFeatureChange(
          feat,
          req.user.id,
          'assignee',
          feat.responsavel_id,
          updatedFeature.responsavel_id,
        );
      }

      res.json(await loadFeatureByCode(req.params.code));
    }),
  );
}
