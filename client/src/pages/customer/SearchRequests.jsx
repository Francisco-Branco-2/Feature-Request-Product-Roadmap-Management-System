import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useI18n } from '../../hooks/useI18n';
import { StatusPill } from '../../components/StatusPill';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';

export default function SearchRequests() {
  const { t, statusLabel, lang } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const [filters, setFilters] = useState({
    q: '',
    status: '',
    category: '',
    tag_id: '',
    from: '',
    to: '',
  });
  const [categories, setCategories] = useState([]);
  const [tags, setTags] = useState([]);
  const [rows, setRows] = useState([]);
  const [submittedQuery, setSubmittedQuery] = useState('');
  const latestSearch = useRef(0);

  const search = async (selected = filters) => {
    const request = ++latestSearch.current;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(selected)) {
      if (value) params.set(key, value);
    }
    try {
      const data = await api(`/requests/search?${params.toString()}`);
      if (request === latestSearch.current) {
        setRows(data);
        setSubmittedQuery(selected.q.trim());
      }
    } catch (error) {
      if (request === latestSearch.current) toast.show(error.message || t('error'));
    }
  };

  useEffect(() => {
    search();
    Promise.all([api('/categories'), api('/tags')])
      .then(([cats, availableTags]) => {
        setCategories(cats);
        setTags(availableTags);
      })
      .catch((error) => toast.show(error.message || t('error')));
    return () => { latestSearch.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <h1 className="page-title">{t('searchRequests')}</h1>
      <p className="page-sub">{t('searchHint')}</p>
      <form
        className="row"
        style={{ marginBottom: 20 }}
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <input
          aria-label={lang === 'pt' ? 'Pesquisar por texto' : 'Search by text'}
          style={{
            flex: 1,
            height: 40,
            borderRadius: 8,
            border: '1px solid var(--borda-forte)',
            padding: '0 12px',
            maxWidth: 480,
          }}
          value={filters.q}
          onChange={(e) => setFilters({ ...filters, q: e.target.value })}
        />
        <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
          <option value="">{lang === 'pt' ? 'Todos os estados' : 'All statuses'}</option>
          <option value="pending_analysis">{lang === 'pt' ? 'Pendente' : 'Pending'}</option>
          <option value="admitted">{lang === 'pt' ? 'Admitido' : 'Admitted'}</option>
          <option value="rejected">{lang === 'pt' ? 'Rejeitado' : 'Rejected'}</option>
          <option value="in_backlog">{lang === 'pt' ? 'No backlog' : 'In backlog'}</option>
        </select>
        <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
          <option value="">{lang === 'pt' ? 'Todas as categorias' : 'All categories'}</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>{category.name_pt}</option>
          ))}
        </select>
        <select value={filters.tag_id} onChange={(e) => setFilters({ ...filters, tag_id: e.target.value })}>
          <option value="">{lang === 'pt' ? 'Todas as etiquetas' : 'All tags'}</option>
          {tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
        </select>
        <label className="field" style={{ margin: 0 }}>
          <span>{lang === 'pt' ? 'De' : 'From'}</span>
          <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
        </label>
        <label className="field" style={{ margin: 0 }}>
          <span>{lang === 'pt' ? 'Até' : 'To'}</span>
          <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
        </label>
        <button className="btn btn-primary" type="submit">
          {lang === 'pt' ? 'Pesquisar' : 'Search'}
        </button>
        <button
          className="btn"
          type="button"
          onClick={() => {
            const cleared = { q: '', status: '', category: '', tag_id: '', from: '', to: '' };
            setFilters(cleared);
            search(cleared);
          }}
        >
          {lang === 'pt' ? 'Limpar filtros' : 'Clear filters'}
        </button>
      </form>
      <p className="muted" style={{ marginBottom: 12 }}>
        {rows.length} {lang === 'pt' ? 'resultados' : 'results'}
        {submittedQuery && (lang === 'pt' ? ' para ' : ' for ') + submittedQuery}
      </p>
      {rows.map((r) => (
        <Link key={r.id} className="search-result" to={`/customer/requests/${r.number}`}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>
            #{r.number} · {r.title}
          </div>
          <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>
            {r.need}
          </div>
          <div className="row">
            {r.category ? <span className="pill">{lang === 'pt' ? r.category.name_pt : r.category.name_en}</span> : null}
            <StatusPill status={r.status} label={statusLabel(r)} />
            <span className="pill">
              {r.votes} {t('votes').toLowerCase()}
            </span>
            {r.submitter_id === user.id ? (
              <span className="pill pill-purple">{lang === 'pt' ? 'O seu pedido' : 'Your request'}</span>
            ) : null}
          </div>
        </Link>
      ))}
      {!rows.length ? <p className="muted">{t('noResults')}</p> : null}
    </>
  );
}
