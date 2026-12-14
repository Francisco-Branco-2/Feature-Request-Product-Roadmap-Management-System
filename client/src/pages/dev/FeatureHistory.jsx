const historyLabels = {
  estado: 'Estado',
  feature_status: 'Estado da funcionalidade',
  feature_estimate: 'Estimativa',
  feature_team: 'Equipa',
  feature_assignee: 'Responsável',
  feature_pull_request: 'Pull request',
  necessidade: 'Necessidade',
  beneficio: 'Benefício',
  fusao: 'Fusão de pedidos',
};

export function FeatureHistory({ history }) {
  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>Histórico de alterações</h3>
      {history.length ? (
        <div className="stack">
          {history.map((entry) => (
            <div key={entry.id} className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <strong>{historyLabels[entry.field] || entry.field}</strong>
                <div>{entry.previous_value != null && entry.new_value != null
                  ? `${entry.previous_value} → ${entry.new_value}`
                  : entry.changed_content || 'Alteração registada'}</div>
                <div className="muted">{entry.author_name}</div>
              </div>
              <time className="muted" dateTime={entry.created_at}>
                {new Date(entry.created_at).toLocaleString('pt-PT')}
              </time>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">Esta funcionalidade ainda não tem alterações registadas.</p>
      )}
    </div>
  );
}
