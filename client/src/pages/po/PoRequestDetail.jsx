import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useI18n } from '../../hooks/useI18n';
import { StatusPill } from '../../components/StatusPill';
import { useToast } from '../../hooks/useToast';
import { RequestPriority } from './RequestPriority';
import { RequestStory } from './RequestStory';

export default function PoRequestDetail() {
  const { number } = useParams();
  const { t, statusLabel, lang } = useI18n();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [tags, setTags] = useState([]);
  const [newTagName, setNewTagName] = useState('');
  const [tab, setTab] = useState('triage');
  const [question, setQuestion] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [form, setForm] = useState({
    category_id: '',
    business_value: 'high',
    effort: 5,
    final_priority: 1,
    visibility: 'public',
  });
  const [story, setStory] = useState({ as_a: '', i_want: '', so_that: '', criteria: [] });

  const load = async () => {
    const [req, cats, availableTags] = await Promise.all([
      api(`/requests/${number}`),
      api('/categories'),
      api('/tags'),
    ]);
    setData(req);
    setCategories(cats);
    setTags(availableTags);
    setForm({
      category_id: req.category_id || '',
      business_value: req.business_value || 'medium',
      effort: req.effort || 3,
      final_priority: req.final_priority || 1,
      visibility: req.visibility,
    });
    if (req.user_story) {
      setStory({
        as_a: req.user_story.as_a,
        i_want: req.user_story.i_want,
        so_that: req.user_story.so_that,
        criteria: req.user_story.criteria || [],
      });
    } else {
      setStory({
        as_a: lang === 'pt' ? 'diretor financeiro de uma empresa cliente' : 'finance director of a customer company',
        i_want: req.title,
        so_that: req.benefit,
        criteria: [],
      });
    }
  };

  useEffect(() => {
    load().catch(() => {});
  }, [number]);

  if (!data) return <p>{t('loading')}</p>;

  const patch = async (body, msg) => {
    await api(`/requests/${number}`, { method: 'PATCH', body: JSON.stringify(body) });
    toast.show(msg);
    load();
  };

  return (
    <>
      <div className="row" style={{ marginBottom: 8 }}>
        <StatusPill status={data.status} label={statusLabel(data)} />
        <span className="pill">
          {data.votes} {t('votes').toLowerCase()}
        </span>
        <Link className="btn btn-sm" to="/po/merge">
          {t('compareMerge')}
        </Link>
      </div>
      <h1 className="page-title">
        #{data.number} · {data.title}
      </h1>
      <p className="page-sub">
        {t('submittedBy')} {data.submitter?.name} · {data.submitter?.organization}
      </p>

      <div className="tabs">
        {[
          ['triage', t('triage')],
          ['priority', t('priority')],
          ['story', t('userStory')],
          ['history', t('history')],
        ].map(([k, label]) => (
          <button key={k} type="button" className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'triage' && (
        <div className="grid-2">
          <div className="card stack">
            <div>
              <strong>{lang === 'pt' ? 'Necessidade' : 'Need'}</strong>
              <p>{data.need}</p>
            </div>
            <div>
              <strong>{lang === 'pt' ? 'Benefício' : 'Benefit'}</strong>
              <p>{data.benefit}</p>
            </div>
            <div className="field">
              <label>{lang === 'pt' ? 'Categoria' : 'Category'}</label>
              <select
                value={form.category_id}
                onChange={(e) => setForm({ ...form, category_id: Number(e.target.value) })}
              >
                <option value="">—</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === 'pt' ? c.name_pt : c.name_en}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>{t('visibility')}</label>
              <select
                value={form.visibility}
                onChange={(e) => setForm({ ...form, visibility: e.target.value })}
              >
                <option value="public">{t('public')}</option>
                <option value="private">{t('private')}</option>
              </select>
            </div>
            <div className="field">
              <label>{lang === 'pt' ? 'Etiquetas' : 'Tags'}</label>
              <div className="stack" style={{ gap: 6 }}>
                {tags.map((tag) => {
                  const checked = data.tags?.some((attached) => attached.id === tag.id) || false;
                  return (
                    <label key={tag.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={async () => {
                          try {
                            if (checked) {
                              await api(`/requests/${number}/tags/${tag.id}`, { method: 'DELETE' });
                            } else {
                              await api(`/requests/${number}/tags`, {
                                method: 'POST',
                                body: JSON.stringify({ tag_id: tag.id }),
                              });
                            }
                            await load();
                          } catch (error) {
                            toast.show(error.message || t('error'));
                          }
                        }}
                      />
                      {tag.name}
                    </label>
                  );
                })}
                {!tags.length ? <span className="muted">{t('noResults')}</span> : null}
                <form
                  className="row"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    try {
                      const created = await api('/tags', {
                        method: 'POST',
                        body: JSON.stringify({ name: newTagName }),
                      });
                      await api(`/requests/${number}/tags`, {
                        method: 'POST',
                        body: JSON.stringify({ tag_id: created.id }),
                      });
                      setNewTagName('');
                      await load();
                    } catch (error) {
                      toast.show(error.message || t('error'));
                    }
                  }}
                >
                  <input
                    aria-label={lang === 'pt' ? 'Nova etiqueta' : 'New tag'}
                    maxLength={100}
                    value={newTagName}
                    onChange={(event) => setNewTagName(event.target.value)}
                    placeholder={lang === 'pt' ? 'Nova etiqueta' : 'New tag'}
                  />
                  <button className="btn btn-sm" type="submit" disabled={!newTagName.trim()}>
                    {lang === 'pt' ? 'Criar e associar' : 'Create and assign'}
                  </button>
                </form>
              </div>
            </div>
            <div className="row">
              <button
                className="btn btn-primary"
                type="button"
                onClick={() =>
                  patch(
                    { ...form, status: 'admitted' },
                    lang === 'pt' ? 'Pedido admitido' : 'Request admitted',
                  )
                }
              >
                {t('admit')}
              </button>
              <button className="btn btn-danger" type="button" onClick={() => setRejectOpen(true)}>
                {t('reject')}
              </button>
              <button
                className="btn"
                type="button"
                onClick={() => patch(form, lang === 'pt' ? 'Descrição guardada' : 'Saved')}
              >
                {t('save')}
              </button>
            </div>
          </div>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>{t('askClarification')}</h3>
            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={lang === 'pt' ? 'Escrever pergunta ao cliente…' : 'Write a question…'}
              style={{ width: '100%', minHeight: 90, borderRadius: 8, border: '1px solid var(--borda-forte)', padding: 10 }}
            />
            <button
              className="btn btn-primary"
              type="button"
              style={{ marginTop: 8 }}
              onClick={async () => {
                await api(`/requests/${number}/comments`, {
                  method: 'POST',
                  body: JSON.stringify({ body: question, kind: 'clarification' }),
                });
                setQuestion('');
                toast.show(lang === 'pt' ? 'Pergunta enviada' : 'Question sent');
                load();
              }}
            >
              {t('send')}
            </button>
            <div className="stack" style={{ marginTop: 16 }}>
              {data.comments?.map((c) => (
                <div key={c.id}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{c.author_name}</div>
                  <div style={{ fontSize: 14 }}>{c.body}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'priority' && <RequestPriority form={form} setForm={setForm} patch={patch} data={data} number={number} load={load} />}

      {tab === 'story' && <RequestStory story={story} setStory={setStory} number={number} load={load} />}

      {tab === 'history' && (
        <div className="card">
          {data.history?.map((h) => (
            <div key={h.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--borda-padrao)' }}>
              <strong>{h.actor_name || '—'}</strong> · {h.action}
              <div className="muted">
                {h.created_at ? new Date(`${String(h.created_at).slice(0, 19).replace(' ', 'T')}Z`).toLocaleString(lang === 'pt' ? 'pt-PT' : 'en-US') : '—'}
              </div>
              <div className="muted">{h.detail}</div>
            </div>
          ))}
        </div>
      )}

      {rejectOpen ? (
        <div className="modal-backdrop" onClick={() => setRejectOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{lang === 'pt' ? 'Rejeitar pedido' : 'Reject request'}</h3>
            <div className="field">
              <label>{lang === 'pt' ? 'Motivo' : 'Reason'}</label>
              <textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
            </div>
            <div className="row">
              <button className="btn" type="button" onClick={() => setRejectOpen(false)}>
                {t('cancel')}
              </button>
              <button
                className="btn btn-danger"
                type="button"
                onClick={() => {
                  setRejectOpen(false);
                  patch(
                    { status: 'rejected', rejection_reason: rejectReason },
                    lang === 'pt' ? 'Pedido rejeitado' : 'Request rejected',
                  );
                }}
              >
                {t('reject')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
