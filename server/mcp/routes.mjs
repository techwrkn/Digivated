// The addresses for AI apps and programs, and what answers each one. Nothing here is loaded until someone asks for it.
const later = load => {
  let ready;
  return async (req, res) => {
    // A failed load is tried again on the next request.
    ready ??= load().catch(error => { ready = null; throw error; });
    return (await ready)(req, res);
  };
};
export const aiHandlers = () => ({
  mcp: later(async () => (await import('./http.mjs')).makeMcpHandler()),
  oauth: later(async () => (await import('./oauth-http.mjs')).makeOauthHandler()),
  'oauth-discovery': later(async () => (await import('./oauth-http.mjs')).makeDiscoveryHandler()),
  'ai-apps': later(async () => (await import('./oauth-http.mjs')).makeAiAppsHandler()),
  v1: later(async () => (await import('./rest.mjs')).makeRestHandler()),
});
const PLACES = [
  [/^\/mcp(?:\/docs)?\/?$/, 'mcp'],
  [/^\/oauth\/(?:authorize|token|register|revoke)\/?$/, 'oauth'],
  [/^\/\.well-known\/oauth-(?:authorization-server|protected-resource)(?:\/|$)/, 'oauth-discovery'],
  [/^\/api\/v1(?:\/|$)/, 'v1'],
];
export const aiPlace = path => PLACES.find(([place]) => place.test(path))?.[1];
