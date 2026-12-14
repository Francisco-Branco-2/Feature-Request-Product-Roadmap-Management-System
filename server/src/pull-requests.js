export function parsePullRequestReference(value) {
  if (typeof value !== 'string') return null;
  const reference = value.trim();
  const match = reference.match(
    /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9_.-]+)\/pull\/([1-9]\d*)\/?$/i,
  );
  if (!match) return null;

  const [, owner, repository, number] = match;
  return {
    identifier: `${owner.toLowerCase()}/${repository.toLowerCase()}#${number}`,
    url: `https://github.com/${owner}/${repository}/pull/${number}`,
  };
}
