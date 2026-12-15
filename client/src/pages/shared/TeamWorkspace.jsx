import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useI18n } from '../../hooks/useI18n';
import { StatusPill } from '../../components/StatusPill';
import { useAuth } from '../../hooks/useAuth';
import { useSearchParams } from 'react-router-dom';

const COLS = [
  { key: 'backlog', label: 'Backlog' },
  { key: 'ready', label: 'Ready' },
  { key: 'in_development', labelPt: 'Em desenvolvimento', labelEn: 'In development' },
  { key: 'done', labelPt: 'Concluído', labelEn: 'Done' },
];

export default function TeamWorkspace() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [data, setData] = useState({ teams: [], members: [], board: [] });
  const [selectedTeam, setSelectedTeam] = useState(searchParams.get('team_id') || '');
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState('board');
  const featurePath = user?.role === 'project_manager' ? '/pm/features' : '/dev/features';

  const load = async (teamId = '') => {
    const query = teamId ? `?team_id=${encodeURIComponent(teamId)}` : '';
    const result = await api(`/team${query}`);
    setData(result);
    setLoadError('');
  };

  useEffect(() => {
    const requestedTeam = searchParams.get('team_id') || '';
    setSelectedTeam(requestedTeam);
    load(requestedTeam).catch((error) => setLoadError(error.message || t('error')));
  }, [searchParams]);

  if (loadError) return <p role="alert">{loadError}</p>;

  return (
    <>
      <h1 className="page-title">{t('teamSpace')}</h1>
      <p className="page-sub">
        {lang === 'pt'
          ? 'Quadro da equipa, funcionalidades e discussões.'
          : 'Team board, features and discussions.'}
      </p>
      {data.teams.length > 1 ? (
        <label className="field" style={{ maxWidth: 360 }}>
          <span>{lang === 'pt' ? 'Equipa autorizada' : 'Authorized team'}</span>
          <select
            value={selectedTeam}
            onChange={(event) => {
              const teamId = event.target.value;
              setSelectedTeam(teamId);
              load(teamId).catch((error) => setLoadError(error.message || t('error')));
            }}
          >
            <option value="">{lang === 'pt' ? 'Todas as minhas equipas' : 'All my teams'}</option>
            {data.teams.map((team) => (
              <option key={team.id} value={team.id}>{team.name}</option>
            ))}
          </select>
        </label>
      ) : data.teams.length === 1 ? (
        <p className="muted">{lang === 'pt' ? 'Equipa:' : 'Team:'} {data.teams[0].name}</p>
      ) : null}
      <div className="tabs">
        <button type="button" className={tab === 'board' ? 'active' : ''} onClick={() => setTab('board')}>
          Board
        </button>
        <button type="button" className={tab === 'features' ? 'active' : ''} onClick={() => setTab('features')}>
          {t('features')}
        </button>
        <button type="button" className={tab === 'people' ? 'active' : ''} onClick={() => setTab('people')}>
          {lang === 'pt' ? 'Equipa' : 'Team'}
        </button>
      </div>

      {tab === 'board' && (
        <div className="kanban">
          {COLS.map((col) => (
            <div key={col.key} className="kanban-col">
              <h3>{col.label || (lang === 'pt' ? col.labelPt : col.labelEn)}</h3>
              {data.board
                .filter((f) => f.status === col.key)
                .map((f) => (
                  <Link key={f.id} to={`${featurePath}/${f.code}`} className="kanban-card" style={{ display: 'block' }}>
                    <strong>{f.code}</strong>
                    <div style={{ fontSize: 13, marginTop: 4 }}>{f.title}</div>
                    <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                      {f.team || '—'}
                    </div>
                  </Link>
                ))}
            </div>
          ))}
        </div>
      )}

      {tab === 'features' && (
        <table className="table">
          <thead>
            <tr>
              <th>Code</th>
              <th>{t('title')}</th>
              <th>{t('status')}</th>
              <th>{t('sprint')}</th>
            </tr>
          </thead>
          <tbody>
            {data.board.map((f) => (
              <tr key={f.id}>
                <td>
                  <Link to={`${featurePath}/${f.code}`}>{f.code}</Link>
                </td>
                <td>{f.title}</td>
                <td>
                  <StatusPill status={f.status} label={f.status} />
                </td>
                <td>{f.sprint || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {tab === 'people' && (
        <div className="grid-3">
          {data.members.map((m) => (
            <div key={m.id} className="card">
              <strong>{m.name}</strong>
              <div className="muted" style={{ fontSize: 13 }}>
                {m.title}
              </div>
              <div style={{ marginTop: 8 }}>
                <span className="pill pill-blue">{t(`role_${m.role}`)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
