import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useI18n } from '../../hooks/useI18n';
import { StatusPill } from '../../components/StatusPill';
import { useToast } from '../../hooks/useToast';

export default function Releases() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [releases, setReleases] = useState([]);
  const [features, setFeatures] = useState([]);
  const [open, setOpen] = useState(false);
  const [milestone, setMilestone] = useState({ name: '', target_date: '' });
  const [activeRelease, setActiveRelease] = useState('');
  const [featureCode, setFeatureCode] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [releaseForm, setReleaseForm] = useState({
    name: '',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10),
    capacity: 60,
  });

  const load = async () => {
    const [releaseRows, featureRows] = await Promise.all([api('/releases'), api('/backlog')]);
    setReleases(releaseRows);
    setFeatures(featureRows);
    setActiveRelease((selected) => selected || String(releaseRows[0]?.id || ''));
  };
  useEffect(() => {
    load().catch((error) => toast.show(error.message || t('error')));
  }, []);

  const release = releases.find((item) => String(item.id) === activeRelease) || releases[0];
  const assignableFeatures = features.filter(
    (feature) =>
      !feature.release_id &&
      feature.request_status === 'admitted' &&
      feature.estimate_points > 0,
  );

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1 className="page-title" style={{ margin: 0 }}>
          {t('releases')}
        </h1>
        <div className="row">
          <button className="btn" type="button" onClick={() => setCreateOpen(true)}>
            {lang === 'pt' ? 'Nova release' : 'New release'}
          </button>
          <button className="btn btn-primary" type="button" onClick={() => setOpen(true)} disabled={!release}>
            {lang === 'pt' ? 'Novo marco' : 'New milestone'}
          </button>
        </div>
      </div>
      <p className="page-sub">
        {lang === 'pt'
          ? 'Conteúdo da release, equipas e marcos de entrega.'
          : 'Release content, teams and delivery milestones.'}
      </p>

      {release ? (
        <div className="grid-2">
          <div className="card">
            <div className="field">
              <label>{lang === 'pt' ? 'Release' : 'Release'}</label>
              <select value={release.id} onChange={(event) => setActiveRelease(event.target.value)}>
                {releases.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            <h3 style={{ marginTop: 0 }}>
              {release.name} · {release.version}
            </h3>
            <p className="muted">{release.description}</p>
            <p>
              <StatusPill status={release.status} label={release.status} /> · {release.target_date}
            </p>
            <p className="muted">
              {lang === 'pt' ? 'Capacidade' : 'Capacity'}: {release.used}/{release.capacity ?? '∞'} {lang === 'pt' ? 'pontos' : 'points'}
            </p>
            <h4>{t('features')}</h4>
            {release.features.map((f) => (
              <div key={f.id} className="kanban-card">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <strong>{f.code}</strong>
                  <StatusPill status={f.status} label={f.status} />
                </div>
                <div style={{ fontSize: 13 }}>{f.title}</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  {f.team || '—'} · {f.estimate_points || 0} pts
                </div>
                <button
                  className="btn btn-sm"
                  type="button"
                  style={{ marginTop: 8 }}
                  onClick={async () => {
                    try {
                      await api(`/releases/${release.id}/features/${f.code}`, { method: 'DELETE' });
                      await load();
                    } catch (error) {
                      toast.show(error.message || t('error'));
                    }
                  }}
                >
                  {lang === 'pt' ? 'Remover da release' : 'Remove from release'}
                </button>
              </div>
            ))}
            {!release.features.length ? <p className="muted">{t('noResults')}</p> : null}
            <div className="row" style={{ marginTop: 12 }}>
              <select value={featureCode} onChange={(event) => setFeatureCode(event.target.value)}>
                <option value="">{lang === 'pt' ? 'Selecionar funcionalidade' : 'Select feature'}</option>
                {assignableFeatures.map((feature) => (
                  <option key={feature.id} value={feature.code}>{feature.code} · {feature.title}</option>
                ))}
              </select>
              <button
                className="btn btn-primary"
                type="button"
                disabled={!featureCode}
                onClick={async () => {
                  try {
                    await api(`/releases/${release.id}/features/${featureCode}`, { method: 'POST' });
                    setFeatureCode('');
                    await load();
                  } catch (error) {
                    toast.show(error.message || t('error'));
                  }
                }}
              >
                {lang === 'pt' ? 'Associar' : 'Assign'}
              </button>
            </div>
            {!assignableFeatures.length ? (
              <p className="muted">{lang === 'pt' ? 'Sem funcionalidades elegíveis (é necessária admissão e estimativa).' : 'No eligible features (admission and estimate are required).'}</p>
            ) : null}
          </div>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>{t('milestones')}</h3>
            {release.milestones.map((m) => (
              <div
                key={m.id}
                style={{ padding: '12px 0', borderBottom: '1px solid var(--borda-padrao)' }}
              >
                <strong>{m.name}</strong>
                <div className="muted">{m.target_date}</div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="card">
          <p className="muted">{t('noResults')}</p>
        </div>
      )}

      {createOpen ? (
        <div className="modal-backdrop" onClick={() => setCreateOpen(false)}>
          <form
            className="modal"
            onClick={(event) => event.stopPropagation()}
            onSubmit={async (event) => {
              event.preventDefault();
              try {
                await api('/releases', {
                  method: 'POST',
                  body: JSON.stringify(releaseForm),
                });
                setCreateOpen(false);
                setReleaseForm({ ...releaseForm, name: '' });
                toast.show(lang === 'pt' ? 'Release criada' : 'Release created');
                await load();
              } catch (error) {
                toast.show(error.message || t('error'));
              }
            }}
          >
            <h3>{lang === 'pt' ? 'Nova release' : 'New release'}</h3>
            <div className="field">
              <label>{lang === 'pt' ? 'Nome' : 'Name'}</label>
              <input required value={releaseForm.name} onChange={(event) => setReleaseForm({ ...releaseForm, name: event.target.value })} />
            </div>
            <div className="field">
              <label>{lang === 'pt' ? 'Data de início' : 'Start date'}</label>
              <input required type="date" value={releaseForm.start_date} onChange={(event) => setReleaseForm({ ...releaseForm, start_date: event.target.value })} />
            </div>
            <div className="field">
              <label>{lang === 'pt' ? 'Data de fim' : 'End date'}</label>
              <input required type="date" value={releaseForm.end_date} onChange={(event) => setReleaseForm({ ...releaseForm, end_date: event.target.value })} />
            </div>
            <div className="field">
              <label>{lang === 'pt' ? 'Capacidade (pontos)' : 'Capacity (points)'}</label>
              <input required type="number" min="0" step="0.01" value={releaseForm.capacity} onChange={(event) => setReleaseForm({ ...releaseForm, capacity: event.target.value })} />
            </div>
            <div className="row">
              <button className="btn" type="button" onClick={() => setCreateOpen(false)}>{t('cancel')}</button>
              <button className="btn btn-primary" type="submit">{t('save')}</button>
            </div>
          </form>
        </div>
      ) : null}

      {open && release ? (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{lang === 'pt' ? 'Novo marco' : 'New milestone'}</h3>
            <div className="field">
              <label>{lang === 'pt' ? 'Nome' : 'Name'}</label>
              <input
                value={milestone.name}
                onChange={(e) => setMilestone({ ...milestone, name: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Date</label>
              <input
                type="date"
                value={milestone.target_date}
                onChange={(e) => setMilestone({ ...milestone, target_date: e.target.value })}
              />
            </div>
            <div className="row">
              <button className="btn" type="button" onClick={() => setOpen(false)}>
                {t('cancel')}
              </button>
              <button
                className="btn btn-primary"
                type="button"
                onClick={async () => {
                  try {
                    await api(`/releases/${release.id}/milestones`, {
                      method: 'POST',
                      body: JSON.stringify(milestone),
                    });
                    setOpen(false);
                    toast.show(lang === 'pt' ? 'Marco registado' : 'Milestone saved');
                    await load();
                  } catch (error) {
                    toast.show(error.message || t('error'));
                  }
                }}
              >
                {t('save')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
