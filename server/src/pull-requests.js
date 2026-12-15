export function parsePullRequestReference(value) {
  if (typeof value !== 'string') return null;
  const reference = value.trim();
  const match = reference.match(
    /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9_.-]+)\/pull\/([1-9]\d*)\/?$/i,
  );
  if (!match) return null;

  const [, owner, repository, number] = match;
  if (repository === '.' || repository === '..') return null;
  return {
    apiPath: `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/pulls/${number}`,
    identifier: `${owner.toLowerCase()}/${repository.toLowerCase()}#${number}`,
    url: `https://github.com/${owner}/${repository}/pull/${number}`,
  };
}

export async function assertPullRequestExists(reference) {
  let response;
  try {
    response = await fetch(new URL(reference.apiPath, 'https://api.github.com'), {
      headers: { Accept: 'application/vnd.github+json' },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
  } catch (error) {
    throw Object.assign(new Error('Não foi possível verificar o pull request no GitHub.', { cause: error }), { status: 503 });
  }
  if (response.status === 404 || response.status === 422) {
    throw Object.assign(new Error('Referência inválida: o pull request não foi encontrado.'), { status: 400 });
  }
  if (!response.ok) {
    throw Object.assign(new Error('Não foi possível verificar o pull request no GitHub.'), { status: 503 });
  }
}
