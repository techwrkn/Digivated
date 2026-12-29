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
  'ai-pages': later(async () => (await import('./pages.mjs')).makePagesHandler()),
  ask: later(async () => (await import('./ask.mjs')).makeAskHandler()),
  'schema-feed': later(async () => (await import('./feed.mjs')).makeFeedHandler()),
});
const PLACES = [
  // First, because /p/orbit.md also looks like a product called orbit.md.
  [/^\/(?!api\/).*\.md$|^\/(?:products|news)\/llms\.txt$/, 'ai-pages'],
  [/^\/mcp(?:\/(?:docs|sandbox|no-payments))?\/?$/, 'mcp'],
  [/^\/oauth\/(?:authorize|token|register|revoke)\/?$/, 'oauth'],
  [/^\/\.well-known\/oauth-(?:authorization-server|protected-resource)(?:\/|$)/, 'oauth-discovery'],
  [/^\/api\/(?:sandbox\/)?v1(?:\/|$)/, 'v1'],
  [/^\/ask\/?$/, 'ask'],
  [/^\/products\/feed\.jsonl$/, 'schema-feed'],
];
export const aiPlace = path => PLACES.find(([place]) => place.test(path))?.[1];
/** An agent that asked for Markdown gets a missing page in Markdown too. */
export const lostPlace = req => /\btext\/markdown\b/i.test(req.headers?.accept || '') ? 'ai-pages' : undefined;
