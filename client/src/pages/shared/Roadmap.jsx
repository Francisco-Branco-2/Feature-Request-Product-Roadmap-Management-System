import { useEffect, useState } from 'react';
import { api, getToken } from '../../api/client';
import { useI18n } from '../../hooks/useI18n';
import { StatusPill } from '../../components/StatusPill';
import { useToast } from '../../hooks/useToast';
import { dateRangeParams, invalidDateRangeMessage, isReversedDateRange } from './dateRange';

export default function Roadmap() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [data, setData] = useState({ quarters: {}, items: [] });
  const [exportOpen, setExportOpen] = useState(false);
  const [range, setRange] = useState({ from: '', to: '' });
  const [exportError, setExportError] = useState('');

  const load = (selected = range) => {
    const params = dateRangeParams(selected);
    return api(`/roadmap?${params.toString()}`)
      .then(setData)
      .catch((error) => {
        toast.show(error.message || t('error'));
        throw error;
      });
  };
  useEffect(() => {
    load().catch(() => {});
  }, []);

  const releaseQuarter = (release) => {
    const date = release.data_fim || release.target_date;
    if (!date) return '';
    const [year, month] = date.split('-').map(Number);
    return `${year}-Q${Math.ceil(month / 3)}`;
  };
  const quarters = [...new Set([
    ...Object.keys(data.quarters || {}),
    ...(data.releases || []).map(releaseQuarter).filter(Boolean),
  ])].sort();
  const exportRoadmap = async () => {
    if (isReversedDateRange(range)) {
      setExportError(invalidDateRangeMessage);
      return;
    }
    const params = dateRangeParams(range);
    try {
      setExportError('');
      const current = await api(`/roadmap?${params.toString()}`);
      if (!current.items.length && !current.releases.some((release) => release.milestones.length)) {
        setExportError('Não existe planeamento para exportar neste período.');
        return;
      }
      const response = await fetch(`/api/roadmap/export.pdf?${params.toString()}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error || 'Não foi possível gerar o PDF');
      }
      const file = await response.blob();
      if (file.type !== 'application/pdf') throw new Error('O servidor não devolveu um PDF válido');
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = `roadmap-${range.from || 'inicio'}-${range.to || 'fim'}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
      setExportOpen(false);
      toast.show(lang === 'pt' ? 'PDF do roadmap descarregado' : 'Roadmap PDF downloaded');
    } catch (error) {
      setExportError(error.message || t('error'));
    }
  };

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <h1 className="page-title" style={{ margin: 0 }}>
          {t('roadmap')}
        </h1>
        <button className="btn btn-primary" type="button" onClick={() => setExportOpen(true)}>
          {t('exportPdf')}
        </button>
      </div>
      <p className="page-sub">
        {lang === 'pt'
          ? 'Visão por trimestre com funcionalidades planeadas e progresso.'
          : 'Quarterly view with planned features and progress.'}
      </p>
      <form
        className="row"
        style={{ marginBottom: 16 }}
        onSubmit={(event) => {
          event.preventDefault();
          load().catch(() => {});
        }}
      >
        <label className="field" style={{ margin: 0 }}>
          <span>{lang === 'pt' ? 'De' : 'From'}</span>
          <input type="date" value={range.from} onChange={(event) => setRange({ ...range, from: event.target.value })} />
        </label>
        <label className="field" style={{ margin: 0 }}>
          <span>{lang === 'pt' ? 'Até' : 'To'}</span>
          <input type="date" value={range.to} onChange={(event) => setRange({ ...range, to: event.target.value })} />
        </label>
        <button className="btn btn-primary" type="submit">{lang === 'pt' ? 'Filtrar' : 'Filter'}</button>
        <button
          className="btn"
          type="button"
          onClick={() => {
            const cleared = { from: '', to: '' };
            setRange(cleared);
            load(cleared).catch(() => {});
          }}
        >
          {lang === 'pt' ? 'Limpar filtros' : 'Clear filters'}
        </button>
      </form>
      {quarters.length > 0 && (
        <div className="roadmap-board">
          {quarters.map((q) => (
            <div key={q} className="card roadmap-col">
              <h3>{q}</h3>
              {data.releases?.filter((release) => releaseQuarter(release) === q).map((release) => (
                <div key={release.id} style={{ marginBottom: 8 }}>
                  <h4>{release.name} · {release.progress}%</h4>
                  {release.milestones.map((milestone) => (
                    <div className="row" key={milestone.id}>
                      <span>{milestone.target_date} · {milestone.name}</span>
                      <StatusPill status={milestone.status} label={milestone.status === 'done'
                        ? (lang === 'pt' ? 'Concluído' : 'Done')
                        : (lang === 'pt' ? 'Planeado' : 'Planned')} />
                    </div>
                  ))}
                </div>
              ))}
              {(data.quarters[q] || []).map((item) => (
                <div key={item.id} className="kanban-card">
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <strong>{item.code}</strong>
                    <StatusPill status={item.status} label={item.status} />
                  </div>
                  <div style={{ fontSize: 13, margin: '6px 0' }}>{item.title}</div>
                  <div className="bar">
                    <span style={{ width: `${item.progress || 0}%` }} />
                  </div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                    {item.team || '—'} · {item.progress || 0}%
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {data.releases?.length ? (
        <section style={{ marginTop: 24 }}>
          <h2>{lang === 'pt' ? 'Releases e marcos' : 'Releases and milestones'}</h2>
          <div className="grid-2">
            {data.releases.map((release) => (
              <div className="card" key={release.id}>
                <h3 style={{ marginTop: 0 }}>{release.name}</h3>
                <p className="muted">{release.data_inicio} — {release.data_fim}</p>
                <strong>{lang === 'pt' ? 'Funcionalidades' : 'Features'}: {release.features.length}</strong>
                <ul>
                  {release.features.map((feature) => (
                    <li key={feature.id}>{feature.code} · {feature.title}</li>
                  ))}
                </ul>
                <strong>{lang === 'pt' ? 'Marcos' : 'Milestones'}</strong>
                {release.milestones.map((milestone) => (
                  <div key={milestone.id} className="muted">
                    {milestone.target_date} · {milestone.name}
                  </div>
                ))}
                {!release.milestones.length ? <p className="muted">{t('noResults')}</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}
      {!data.items?.length && !data.releases?.some((release) => release.milestones.length) ? (
        <p className="muted">{lang === 'pt' ? 'Não existe planeamento neste intervalo.' : 'No planning exists in this date range.'}</p>
      ) : null}

      {exportOpen ? (
        <div className="modal-backdrop" onClick={() => setExportOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{lang === 'pt' ? 'Exportar roadmap para PDF' : 'Export roadmap to PDF'}</h3>
            <p className="muted">
              {lang === 'pt'
                ? 'O ficheiro inclui as funcionalidades, releases e marcos do período.'
                : 'The file includes features, releases and milestones for the selected period.'}
            </p>
            <div className="row">
              <label className="field">
                <span>{lang === 'pt' ? 'De' : 'From'}</span>
                <input
                  type="date"
                  aria-label="Data inicial da exportação"
                  value={range.from}
                  onChange={(event) => {
                    setRange({ ...range, from: event.target.value });
                    setExportError('');
                  }}
                />
              </label>
              <label className="field">
                <span>{lang === 'pt' ? 'Até' : 'To'}</span>
                <input
                  type="date"
                  aria-label="Data final da exportação"
                  value={range.to}
                  onChange={(event) => {
                    setRange({ ...range, to: event.target.value });
                    setExportError('');
                  }}
                />
              </label>
            </div>
            {exportError ? <p className="toast" role="alert">{exportError}</p> : null}
            <div className="row">
              <button className="btn" type="button" onClick={() => setExportOpen(false)}>
                {t('cancel')}
              </button>
              <button
                className="btn btn-primary"
                type="button"
                onClick={exportRoadmap}
              >
                {t('exportPdf')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
