import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useI18n } from '../../hooks/useI18n';
import { StatusPill } from '../../components/StatusPill';
import { useToast } from '../../hooks/useToast';
import { useAuth } from '../../hooks/useAuth';
import { FeatureDependencies } from './FeatureDependencies';
import { FeaturePullRequests } from './FeaturePullRequests';
import { FeatureHistory } from './FeatureHistory';

export default function FeatureDetail() {
  const { code } = useParams();
  const { t, lang } = useI18n();
  const toast = useToast();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [msg, setMsg] = useState('');
  const [estimate, setEstimate] = useState(5);
  const [dependencies, setDependencies] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [dependencyCode, setDependencyCode] = useState('');
  const [pullRequests, setPullRequests] = useState([]);
  const [pullRequestReference, setPullRequestReference] = useState('');
  const [history, setHistory] = useState([]);

  const load = async () => {
    const [feature, links, allFeatures, pullRequestRows, historyRows] = await Promise.all([
      api(`/features/${code}`),
      api(`/features/${code}/dependencies`),
      api('/backlog'),
      api(`/features/${code}/pull-requests`),
      api(`/features/${code}/history`),
    ]);
    setData(feature);
    setEstimate(feature.estimate_points || 5);
    setDependencies(links);
    setPullRequests(pullRequestRows);
    setHistory(historyRows);
    setLoadError('');
    setCandidates(
      allFeatures.filter(
        (item) => item.code !== code && !links.some((dependency) => dependency.code === item.code),
      ),
    );
  };

  useEffect(() => {
    load().catch((error) => {
      setData(null);
      setLoadError(error.message || t('error'));
      toast.show(error.message || t('error'));
    });
  }, [code]);

  if (!data) return loadError ? <p role="alert">{loadError}</p> : <p>{t('loading')}</p>;

  return (
    <>
      <div className="row" style={{ marginBottom: 8 }}>
        <StatusPill status={data.status} label={data.status} />
        <span className="pill">{data.team || '—'}</span>
      </div>
      <h1 className="page-title">
        {data.code} · {data.title}
      </h1>
      <p className="page-sub">
        {data.request ? (
          <>
            Traceability: #{data.request.number} · {data.request.title}
          </>
        ) : (
          '—'
        )}
      </p>

      <div className="grid-2">
        <div className="stack">
          <div className="card">
            <h3 style={{ marginTop: 0 }}>{lang === 'pt' ? 'Estado e estimativa' : 'Status & estimate'}</h3>
            <div className="field">
              <label>{t('status')}</label>
              {user?.role === 'developer' && data.assignee_id !== user.id ? (
                <span>{data.status}</span>
              ) : (
              <select aria-label={t('status')}
                value={data.status}
                onChange={async (e) => {
                  await api(`/features/${code}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: e.target.value }),
                  });
                  toast.show(lang === 'pt' ? 'Estado atualizado' : 'Status updated');
                  load();
                }}
              >
                <option value="backlog">backlog</option>
                <option value="ready">ready</option>
                <option value="in_development">in_development</option>
                <option value="done">done</option>
              </select>
              )}
            </div>
            <div className="field">
              <label>{lang === 'pt' ? 'Pontos' : 'Points'}</label>
              <input type="number" value={estimate} onChange={(e) => setEstimate(Number(e.target.value))} />
            </div>
            <button
              className="btn"
              type="button"
              onClick={async () => {
                try {
                  await api(`/features/${code}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ estimate_points: estimate }),
                  });
                  toast.show(lang === 'pt' ? 'Estimativa guardada' : 'Estimate saved');
                  load();
                } catch (error) {
                  toast.show(error.message || t('error'));
                }
              }}
            >
              {t('save')}
            </button>
            <div style={{ marginTop: 16 }}>
              <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>
                Progress {data.progress || 0}%
              </div>
              <div className="bar">
                <span style={{ width: `${data.progress || 0}%` }} />
              </div>
            </div>
          </div>
          {data.request ? (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>{lang === 'pt' ? 'Pedido de origem' : 'Source request'}</h3>
              <p>{data.request.need}</p>
            </div>
          ) : null}
          {data.user_story ? (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>História de utilizador</h3>
              <p>
                Como {data.user_story.as_a}, pretendo {data.user_story.i_want}, para {data.user_story.so_that}.
              </p>
              {!!data.user_story.criteria?.length && (
                <ul>
                  {data.user_story.criteria.map((criterion) => <li key={criterion.code}>{criterion.text}</li>)}
                </ul>
              )}
            </div>
          ) : null}
          <FeatureDependencies
            code={code}
            dependencies={dependencies}
            candidates={candidates}
            dependencyCode={dependencyCode}
            setDependencyCode={setDependencyCode}
            load={load}
          />
          <FeaturePullRequests
            code={code}
            userStoryId={data.user_story?.id ?? null}
            canManage={user?.role === 'developer'}
            pullRequests={pullRequests}
            pullRequestReference={pullRequestReference}
            setPullRequestReference={setPullRequestReference}
            load={load}
          />
          <FeatureHistory history={history} />
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{t('discussions')}</h3>
          <div className="stack">
            {data.discussions?.map((d) => (
              <div key={d.id}>
                <strong style={{ fontSize: 13 }}>{d.author_name}</strong>
                <div style={{ fontSize: 14 }}>{d.body}</div>
              </div>
            ))}
          </div>
          <textarea
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            placeholder={lang === 'pt' ? 'Escreva a mensagem (@ para mencionar)…' : 'Write a message (@ to mention)…'}
            style={{ width: '100%', minHeight: 80, marginTop: 12, borderRadius: 8, border: '1px solid var(--borda-forte)', padding: 10 }}
          />
          <button
            className="btn btn-primary"
            type="button"
            style={{ marginTop: 8 }}
            onClick={async () => {
              try {
                const published = await api(`/features/${code}/discussions`, {
                  method: 'POST',
                  body: JSON.stringify({ body: msg }),
                });
                setMsg('');
                toast.show(published.mention_warning ?? (lang === 'pt' ? 'Mensagem publicada' : 'Message posted'));
                load();
              } catch (error) {
                toast.show(error.message || t('error'));
              }
            }}
          >
            {t('send')}
          </button>
        </div>
      </div>
    </>
  );
}
