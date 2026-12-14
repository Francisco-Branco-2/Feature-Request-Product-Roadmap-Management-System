const fetchWithoutFixture = globalThis.fetch;
const knownPullRequest = '/repos/Francisco-Branco-2/Feature-Request-Product-Roadmap-Management-System/pulls/1';

globalThis.fetch = (input, options) => {
  const url = input instanceof Request ? new URL(input.url) : new URL(input);
  if (url.origin !== 'https://api.github.com') return fetchWithoutFixture(input, options);
  return Promise.resolve(new Response(null, { status: url.pathname === knownPullRequest ? 200 : 404 }));
};
