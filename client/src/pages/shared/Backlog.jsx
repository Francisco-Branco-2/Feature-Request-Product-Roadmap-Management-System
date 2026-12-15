import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useI18n } from '../../hooks/useI18n';
import { StatusPill } from '../../components/StatusPill';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';

export default function Backlog() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [teams, setTeams] = useState([]);
  const [sprints, setSprints] = useState([]);
  const [creatingSprint, setCreatingSprint] = useState(false);
  const [sprintForm, setSprintForm] = useState({
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    capacity: 40,
    team_id: '',
  });

  const load = () =>
    Promise.all([api('/backlog'), api('/teams'), api('/sprints')]).then(([features, teamRows, sprintRows]) => {
      setRows(features);
      setTeams(teamRows);
      setSprints(sprintRows);
    });
  useEffect(() => {
    load().catch((error) => toast.show(error.message || t('error')));
  }, []);

  const sprint = rows.filter((r) => r.sprint);
  const featurePath = user?.role === 'product_owner'
    ? '/po/features'
    : user?.role === 'project_manager'
      ? '/pm/features'
      : '/dev/features';
  const canManageTeam = ['product_owner', 'project_manager'].includes(user?.role);
  const canManageSprint = user?.role === 'product_owner';

  const assignTeam = async (feature, teamId) => {
    try {
      await api(`/features/${feature.code}`, {
        method: 'PATCH',
        body: JSON.stringify({ team_id: teamId || null }),
      });
      await load();
    } catch (error) {
      toast.show(error.message || t('error'));
    }
  };

  const assignSprint = async (feature, sprintId) => {
    try {
      await api(`/features/${feature.code}`, {
        method: 'PATCH',
        body: JSON.stringify({ sprint_id: sprintId || null }),
      });
      await load();
    } catch (error) {
      toast.show(error.message || t('error'));
    }
  };

  const moveFeature = async (index, direction) => {
    const reordered = [...rows];
    const target = index + direction;
    if (target < 0 || target >= reordered.length) return;
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    const orderedIds = reordered.map((feature) => feature.id);
    try {
      await api('/backlog/order', {
        method: 'PATCH',
        body: JSON.stringify({ feature_ids: orderedIds }),
      });
      await load();
    } catch (error) {
      toast.show(error.message || t('error'));
    }
  };

  return (
    <>
      <h1 className="page-title">{t('backlog')}</h1>
      <p className="page-sub">
        {lang === 'pt'
          ? 'Product backlog e definição de sprint — rastreio a pedidos e prioridades.'
          : 'Product backlog and sprint definition — traced to requests and priorities.'}
      </p>
      <div className="grid-2">
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h3 style={{ marginTop: 0 }}>{t('backlog')}</h3>
            {canManageSprint ? (
              <button className="btn btn-sm" type="button" onClick={() => setCreatingSprint(!creatingSprint)}>
                {lang === 'pt' ? 'Novo sprint' : 'New sprint'}
              </button>
            ) : null}
          </div>
          {creatingSprint ? (
            <form
              className="grid-2"
              onSubmit={async (event) => {
                event.preventDefault();
                try {
                  await api('/sprints', {
                    method: 'POST',
                    body: JSON.stringify({
                      ...sprintForm,
                      team_id: sprintForm.team_id || null,
                    }),
                  });
                  setCreatingSprint(false);
                  toast.show(lang === 'pt' ? 'Sprint criado' : 'Sprint created');
                  await load();
                } catch (error) {
                  toast.show(error.message || t('error'));
                }
              }}
            >
              <div className="field">
                <label>{lang === 'pt' ? 'Início' : 'Start date'}</label>
                <input required type="date" value={sprintForm.start_date} onChange={(e) => setSprintForm({ ...sprintForm, start_date: e.target.value })} />
              </div>
              <div className="field">
                <label>{lang === 'pt' ? 'Fim' : 'End date'}</label>
                <input required type="date" value={sprintForm.end_date} onChange={(e) => setSprintForm({ ...sprintForm, end_date: e.target.value })} />
              </div>
              <div className="field">
                <label>{lang === 'pt' ? 'Capacidade (pontos)' : 'Capacity (points)'}</label>
                <input required type="number" min="0.01" step="0.01" value={sprintForm.capacity} onChange={(e) => setSprintForm({ ...sprintForm, capacity: e.target.value })} />
              </div>
              <div className="field">
                <label>{lang === 'pt' ? 'Equipa (opcional)' : 'Team (optional)'}</label>
                <select value={sprintForm.team_id} onChange={(e) => setSprintForm({ ...sprintForm, team_id: e.target.value })}>
                  <option value="">—</option>
                  {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                </select>
              </div>
              <div className="row" style={{ gridColumn: '1 / -1' }}>
                <button className="btn" type="button" onClick={() => setCreatingSprint(false)}>{t('cancel')}</button>
                <button className="btn btn-primary" type="submit">{t('save')}</button>
              </div>
            </form>
          ) : null}
          <table className="table">
            <thead>
              <tr>
                <th>Code</th>
                <th>{t('title')}</th>
                <th>Prio</th>
                <th>{t('status')}</th>
                {canManageTeam ? <th>{lang === 'pt' ? 'Equipa' : 'Team'}</th> : null}
                {canManageSprint ? <th>{t('sprint')}</th> : null}
                {user?.role === 'product_owner' ? <th>{lang === 'pt' ? 'Ordem' : 'Order'}</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((f, index) => (
                <tr key={f.id}>
                  <td>
                    <Link to={`${featurePath}/${f.code}`}>{f.code}</Link>
                  </td>
                  <td>{f.title}</td>
                  <td>{f.final_priority ?? '—'}</td>
                  <td>
                    <StatusPill status={f.status} label={f.status} />
                  </td>
                  {canManageTeam ? (
                    <td>
                      <select value={f.team_id || ''} onChange={(event) => assignTeam(f, event.target.value)}>
                        <option value="">—</option>
                        {teams.map((team) => (
                          <option key={team.id} value={team.id}>
                            {team.name} · {team.used}/{team.capacity ?? '∞'}
                          </option>
                        ))}
                      </select>
                    </td>
                  ) : null}
                  {canManageSprint ? (
                    <td>
                      <select
                        value={f.sprint_id || ''}
                        disabled={!f.estimate_points || f.request_status !== 'admitted'}
                        onChange={(event) => assignSprint(f, event.target.value)}
                      >
                        <option value="">—</option>
                        {sprints.map((item) => (
                          <option key={item.id} value={item.id}>
                            Sprint {item.number} · {item.used}/{item.capacity ?? '∞'}
                          </option>
                        ))}
                      </select>
                    </td>
                  ) : null}
                  {user?.role === 'product_owner' ? (
                    <td>
                      <div className="row" style={{ gap: 4 }}>
                        <button className="btn btn-sm" type="button" disabled={index === 0} onClick={() => moveFeature(index, -1)}>↑</button>
                        <button className="btn btn-sm" type="button" disabled={index === rows.length - 1} onClick={() => moveFeature(index, 1)}>↓</button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length ? <p className="muted">{t('noResults')}</p> : null}
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{t('sprint')}</h3>
          {sprint.map((f) => (
            <div key={f.id} className="kanban-card">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong>{f.code}</strong>
                <StatusPill status={f.status} label={f.status} />
              </div>
              <div style={{ fontSize: 13, marginTop: 6 }}>{f.title}</div>
              <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                {f.sprint} · {f.estimate_points || 0} pts · {f.assignee_name || '—'}
              </div>
              <Link to={`${featurePath}/${f.code}`}>{lang === 'pt' ? 'Abrir funcionalidade' : 'Open feature'}</Link>
              {canManageSprint ? (
                <button
                  className="btn btn-sm"
                  type="button"
                  style={{ marginTop: 8 }}
                  onClick={() => assignSprint(f, '')}
                >
                  {lang === 'pt' ? 'Remover do sprint' : 'Remove from sprint'}
                </button>
              ) : null}
            </div>
          ))}
          {!sprint.length ? <p className="muted">{t('noResults')}</p> : null}
        </div>
      </div>
    </>
  );
}
