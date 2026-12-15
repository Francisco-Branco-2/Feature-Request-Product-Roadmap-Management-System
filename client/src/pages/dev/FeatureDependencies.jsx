import { api } from '../../api/client';
import { useI18n } from '../../hooks/useI18n';
import { useToast } from '../../hooks/useToast';

export function FeatureDependencies({ code, dependencies, candidates, dependencyCode, setDependencyCode, load }) {
  const { t, lang } = useI18n();
  const toast = useToast();

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>{lang === 'pt' ? 'Dependências' : 'Dependencies'}</h3>
      <div className="stack">
        {dependencies.map((dependency) => (
          <div key={dependency.code} className="row" style={{ justifyContent: 'space-between' }}>
            <span>{dependency.code} · {dependency.title}</span>
            <button
              className="btn btn-sm"
              type="button"
              onClick={async () => {
                try {
                  await api(`/features/${code}/dependencies/${dependency.code}`, { method: 'DELETE' });
                  await load();
                } catch (error) {
                  toast.show(error.message || t('error'));
                }
              }}
            >
              {lang === 'pt' ? 'Remover' : 'Remove'}
            </button>
          </div>
        ))}
        {!dependencies.length ? <p className="muted">{t('noResults')}</p> : null}
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <select value={dependencyCode} onChange={(event) => setDependencyCode(event.target.value)}>
          <option value="">{lang === 'pt' ? 'Selecionar funcionalidade' : 'Select feature'}</option>
          {candidates.map((candidate) => (
            <option key={candidate.id} value={candidate.code}>
              {candidate.code} · {candidate.title}
            </option>
          ))}
        </select>
        <button
          className="btn btn-primary"
          type="button"
          disabled={!dependencyCode}
          onClick={async () => {
            try {
              await api(`/features/${code}/dependencies`, {
                method: 'POST',
                body: JSON.stringify({ dependency_code: dependencyCode }),
              });
              setDependencyCode('');
              await load();
            } catch (error) {
              toast.show(error.message || t('error'));
            }
          }}
        >
          {lang === 'pt' ? 'Adicionar dependência' : 'Add dependency'}
        </button>
      </div>
    </div>
  );
}
