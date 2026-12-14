import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { useI18n } from '../../hooks/useI18n';
import { StatusPill } from '../../components/StatusPill';

const emptyFilters = { status: '', category: '', tag_id: '' };

export default function PoRequests() {
  const { t, statusLabel, lang } = useI18n();
  const [rows, setRows] = useState([]);
  const [filters, setFilters] = useState(emptyFilters);
  const [categories, setCategories] = useState([]);
  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    Promise.all([api('/categories'), api('/tags')]).then(([availableCategories, availableTags]) => {
      if (!active) return;
      setCategories(availableCategories);
      setTags(availableTags);
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
    setLoading(true);
    setLoadError(false);
    api(`/requests?${params}`).then((results) => {
      if (active) setRows(results);
    }).catch(() => {
      if (active) {
        setRows([]);
        setLoadError(true);
      }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filters]);

  return (
    <>
      <h1 className="page-title">{lang === 'pt' ? 'Pedidos' : 'Requests'}</h1>
      <p className="page-sub">
        {lang === 'pt'
          ? 'Triagem, classificação e priorização pela Product Owner.'
          : 'Triage, classification and prioritization by the Product Owner.'}
      </p>
      <div className="row" style={{ marginBottom: 16 }}>
        <select aria-label={t('status')} value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
          <option value="">{lang === 'pt' ? 'Todos os estados' : 'All statuses'}</option>
          <option value="pending_analysis">{lang === 'pt' ? 'Pendente de Análise' : 'Pending analysis'}</option>
          <option value="admitted">{lang === 'pt' ? 'Admitido' : 'Admitted'}</option>
          <option value="rejected">{lang === 'pt' ? 'Rejeitado' : 'Rejected'}</option>
        </select>
        <select aria-label={lang === 'pt' ? 'Categoria' : 'Category'} value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
          <option value="">{lang === 'pt' ? 'Todas as categorias' : 'All categories'}</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{lang === 'pt' ? category.name_pt : category.name_en}</option>)}
        </select>
        <select aria-label={lang === 'pt' ? 'Etiqueta' : 'Tag'} value={filters.tag_id} onChange={(e) => setFilters({ ...filters, tag_id: e.target.value })}>
          <option value="">{lang === 'pt' ? 'Todas as etiquetas' : 'All tags'}</option>
          {tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
        </select>
        <button className="btn" type="button" onClick={() => setFilters(emptyFilters)}>
          {lang === 'pt' ? 'Limpar filtros' : 'Clear filters'}
        </button>
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>#</th>
            <th>{t('request').toUpperCase()}</th>
            <th>{t('status').toUpperCase()}</th>
            <th>{t('votes').toUpperCase()}</th>
            <th>IA</th>
            <th>{t('updated').toUpperCase()}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="clickable" onClick={() => navigate(`/po/requests/${r.number}`)}>
              <td>{r.number}</td>
              <td>{r.title}</td>
              <td>
                <StatusPill status={r.status} label={statusLabel(r)} />
              </td>
              <td>{r.votes}</td>
              <td>{r.ai_score != null ? r.ai_score.toFixed?.(2) ?? r.ai_score : '—'}</td>
              <td className="muted">{r.updated_relative}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {loadError ? <p role="alert">{t('error')}</p> : null}
      {!loading && !loadError && rows.length === 0 ? <p role="status">{t('noResults')}</p> : null}
    </>
  );
}
