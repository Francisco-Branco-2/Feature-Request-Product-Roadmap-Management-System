import { api } from '../../api/client';
import { useI18n } from '../../hooks/useI18n';
import { useToast } from '../../hooks/useToast';

export function RequestStory({ story, setStory, number, load }) {
  const { t, lang } = useI18n();
  const toast = useToast();

  const saveStory = async (status, message) => {
    try {
      await api(`/requests/${number}/user-story`, {
        method: 'POST',
        body: JSON.stringify({ ...story, status }),
      });
      toast.show(message);
      await load();
    } catch (error) {
      toast.show(error.status === 503
        ? (lang === 'pt' ? 'Geração de user story indisponível.' : 'User story generation unavailable.')
        : error.message || t('error'));
    }
  };

  return (
    <div className="card">
      <div className="field">
        <label>As a / Como</label>
        <input value={story.as_a} onChange={(e) => setStory({ ...story, as_a: e.target.value })} />
      </div>
      <div className="field">
        <label>I want / quero</label>
        <input value={story.i_want} onChange={(e) => setStory({ ...story, i_want: e.target.value })} />
      </div>
      <div className="field">
        <label>So that / para</label>
        <input value={story.so_that} onChange={(e) => setStory({ ...story, so_that: e.target.value })} />
      </div>
      <h3>{t('acceptance')}</h3>
      {(story.criteria || []).map((c, i) => (
        <div key={i} className="field">
          <label>{c.code || `CA${i + 1}`}</label>
          <input
            value={c.text}
            onChange={(e) => {
              const criteria = [...story.criteria];
              criteria[i] = { ...criteria[i], text: e.target.value };
              setStory({ ...story, criteria });
            }}
          />
        </div>
      ))}
      <div className="row">
        <button
          className="btn"
          type="button"
          onClick={() =>
            setStory({
              ...story,
              criteria: [
                ...story.criteria,
                { code: `CA${story.criteria.length + 1}`, text: '' },
              ],
            })
          }
        >
          + CA
        </button>
        <button
          className="btn"
          type="button"
          onClick={() => saveStory('draft', lang === 'pt' ? 'Rascunho gerado' : 'Draft generated')}
        >
          {t('generateStory')}
        </button>
        <button
          className="btn btn-primary"
          type="button"
          onClick={() => saveStory('approved', lang === 'pt' ? 'User story aprovada' : 'User story approved')}
        >
          {t('approveStory')}
        </button>
      </div>
    </div>
  );
}
