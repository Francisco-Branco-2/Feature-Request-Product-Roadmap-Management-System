import { api } from '../../api/client';
import { useI18n } from '../../hooks/useI18n';
import { useToast } from '../../hooks/useToast';

export function RequestPriority({ form, setForm, patch, data, number, load }) {
  const { t, lang } = useI18n();
  const toast = useToast();

  return (
    <div className="grid-2">
      <div className="card">
        <div className="field">
          <label>{t('businessValue')}</label>
          <select
            value={form.business_value}
            onChange={(e) => setForm({ ...form, business_value: e.target.value })}
          >
            <option value="">{lang === 'pt' ? 'Selecionar' : 'Select'}</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </div>
        <div className="field">
          <label>{t('effort')}</label>
          <input
            type="number"
            min="1"
            max="21"
            value={form.effort}
            onChange={(e) => setForm({ ...form, effort: Number(e.target.value) })}
          />
        </div>
        <div className="field">
          <label>{t('finalPriority')}</label>
          <input
            type="number"
            min="1"
            max="99"
            value={form.final_priority}
            onChange={(e) => setForm({ ...form, final_priority: Number(e.target.value) })}
          />
        </div>
        <button
          className="btn btn-primary"
          type="button"
          onClick={() => patch(form, lang === 'pt' ? 'Prioridade guardada' : 'Priority saved')}
        >
          {t('save')}
        </button>
      </div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>{t('aiSuggestion')}</h3>
        <p style={{ fontSize: 32, fontWeight: 700, margin: '8px 0' }}>{data.ai_score ?? '—'}</p>
        <p className="muted">{data.ai_rationale}</p>
        <button
          className="btn"
          type="button"
          onClick={async () => {
            try {
              await api(`/requests/${number}/ai-priority`, { method: 'POST' });
              toast.show(lang === 'pt' ? 'Sugestão atualizada' : 'Suggestion updated');
              await load();
            } catch (error) {
              toast.show(error.status === 503
                ? (lang === 'pt' ? 'Sugestão de IA indisponível.' : 'AI suggestion unavailable.')
                : error.message || t('error'));
            }
          }}
        >
          {t('refreshAi')}
        </button>
      </div>
    </div>
  );
}
