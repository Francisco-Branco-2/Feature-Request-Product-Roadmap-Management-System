import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useI18n } from '../../hooks/useI18n';
import { dateRangeParams, invalidDateRangeMessage, isReversedDateRange } from './dateRange';

export default function Metrics() {
  const { t } = useI18n();
  const [m, setM] = useState(null);
  const [range, setRange] = useState({ from: '', to: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async (selected = range) => {
    if (isReversedDateRange(selected)) {
      setError(invalidDateRangeMessage);
      setLoading(false);
      return;
    }
    const params = dateRangeParams(selected);
    setLoading(true);
    setError('');
    try {
      setM(await api(`/metrics?${params.toString()}`));
    } catch (requestError) {
      setError(requestError.message || t('error'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load().catch((requestError) => setError(requestError.message || t('error')));
  }, []);

  if (loading && !m) return <p>{t('loading')}</p>;

  return (
    <>
      <h1 className="page-title">{t('metrics')}</h1>
      <p className="page-sub">Indicadores do projeto calculados a partir da atividade registada.</p>
      <form
        className="row"
        style={{ marginBottom: 16 }}
        onSubmit={(event) => {
          event.preventDefault();
          load().catch((requestError) => setError(requestError.message || t('error')));
        }}
      >
        <label className="field" style={{ margin: 0 }}>
          <span>De</span>
          <input
            type="date"
            aria-label="Data inicial"
            value={range.from}
            onChange={(event) => setRange({ ...range, from: event.target.value })}
          />
        </label>
        <label className="field" style={{ margin: 0 }}>
          <span>Até</span>
          <input
            type="date"
            aria-label="Data final"
            value={range.to}
            onChange={(event) => setRange({ ...range, to: event.target.value })}
          />
        </label>
        <button className="btn btn-primary" type="submit">Aplicar período</button>
        <button
          className="btn"
          type="button"
          onClick={() => {
            const cleared = { from: '', to: '' };
            setRange(cleared);
            load(cleared).catch((requestError) => setError(requestError.message || t('error')));
          }}
        >
          Limpar período
        </button>
      </form>
      {error ? <p className="toast" role="alert">{error}</p> : null}
      {loading ? <p>{t('loading')}</p> : null}
      {m && !m.hasData ? (
        <p className="muted" role="status">Não existem dados para o período selecionado.</p>
      ) : null}
      {m ? (
        <>
      <div className="grid-4" style={{ marginBottom: 20 }}>
        <div className="card metric">
          <div className="value">{m.submitted}</div>
          <div className="label">{t('totalRequests')}</div>
        </div>
        <div className="card metric">
          <div className="value">{m.admitted}</div>
          <div className="label">{t('admitted')}</div>
        </div>
        <div className="card metric">
          <div className="value">{m.rejected}</div>
          <div className="label">{t('rejected')}</div>
        </div>
        <div className="card metric">
          <div className="value">{m.pending}</div>
          <div className="label">{t('pending')}</div>
        </div>
      </div>
      <div className="grid-3">
        <div className="card metric">
          <div className="value">{m.leadTimeDays == null ? '—' : `${m.leadTimeDays}d`}</div>
          <div className="label">{t('leadTime')}</div>
        </div>
        <div className="card metric">
          <div className="value">{m.cycleTimeDays == null ? '—' : `${m.cycleTimeDays}d`}</div>
          <div className="label">{t('cycleTime')}</div>
        </div>
        <div className="card metric">
          <div className="value">{m.roadmapProgress}%</div>
          <div className="label">{t('roadmapProgress')}</div>
          <div className="bar" style={{ marginTop: 12 }}>
            <span style={{ width: `${m.roadmapProgress}%` }} />
          </div>
        </div>
      </div>
      <div className="grid-2" style={{ marginTop: 20 }}>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{t('perRelease')}</h3>
          {m.featuresPerRelease.filter((r) => r.c > 0).map((r) => (
            <div key={r.name} className="row" style={{ justifyContent: 'space-between', padding: '8px 0' }}>
              <span>{r.name}</span>
              <strong>{r.c}</strong>
            </div>
          ))}
          {!m.featuresPerRelease.some((release) => release.c > 0) ? (
            <p className="muted">Sem funcionalidades em releases neste período.</p>
          ) : null}
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{t('workload')}</h3>
          {m.workload.map((w) => (
            <div key={w.team} style={{ marginBottom: 12 }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span>{w.team}</span>
                <span className="muted">
                  {w.c} · {w.points} pts
                </span>
              </div>
              <div className="bar" style={{ marginTop: 6 }}>
                <span style={{ width: `${Math.min(100, w.points * 6)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
        </>
      ) : null}
    </>
  );
}
