import { api } from '../../api/client';
import { useI18n } from '../../hooks/useI18n';
import { useToast } from '../../hooks/useToast';

export function FeaturePullRequests({ code, userStoryId, canManage, pullRequests, pullRequestReference, setPullRequestReference, load }) {
  const { t } = useI18n();
  const toast = useToast();


  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>Pull requests associados</h3>
      <div className="stack">
        {pullRequests.map((pullRequest) => (
          <div key={pullRequest.id} className="row" style={{ justifyContent: 'space-between' }}>
            <div>
              <a href={pullRequest.url} target="_blank" rel="noreferrer">
                {pullRequest.reference}
              </a>
              {pullRequest.user_story_id ? (
                <div className="muted">História de utilizador #{pullRequest.user_story_id}</div>
              ) : null}
            </div>
            {canManage ? (
              <button
                className="btn btn-sm"
                type="button"
                onClick={async () => {
                  try {
                    await api(`/features/${code}/pull-requests/${pullRequest.id}`, { method: 'DELETE' });
                    await load();
                  } catch (error) {
                    toast.show(error.message || t('error'));
                  }
                }}
              >
                Remover
              </button>
            ) : null}
          </div>
        ))}
        {!pullRequests.length ? <p className="muted">Ainda não existem pull requests associados.</p> : null}
      </div>
      {canManage ? (
        <form
          className="row"
          style={{ marginTop: 12 }}
          noValidate
          onSubmit={async (event) => {
            event.preventDefault();
            try {
              await api(`/features/${code}/pull-requests`, {
                method: 'POST',
                body: JSON.stringify({
                  reference: pullRequestReference,
                  user_story_id: userStoryId,
                }),
              });
              setPullRequestReference('');
              await load();
              toast.show('Pull request associado');
            } catch (error) {
              toast.show(error.message || t('error'));
            }
          }}
        >
          <label className="field" style={{ flex: 1, margin: 0 }}>
            <span>Referência do pull request</span>
            <input
              type="url"
              required
              placeholder="https://github.com/organizacao/repositorio/pull/123"
              value={pullRequestReference}
              onChange={(event) => setPullRequestReference(event.target.value)}
            />
          </label>
          <button className="btn btn-primary" type="submit">
            Associar
          </button>
        </form>
      ) : null}
    </div>
  );
}
