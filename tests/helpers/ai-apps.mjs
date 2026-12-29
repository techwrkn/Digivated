// The AI app addresses on a real local server, with the real SQL functions, the test Redis and a full set of products.
import { createServer } from 'node:http';
import { makeMcpHandler } from '../../server/mcp/http.mjs';
import { makeAiAppsHandler, makeDiscoveryHandler, makeOauthHandler } from '../../server/mcp/oauth-http.mjs';
import { fillWorkspace, maker, ownerDatabase } from './workspace.mjs';
import { testRedis } from './redis.mjs';

export { maker };
export const SITE = 'https://digivated.com';
export const NOW = Date.now();

/** What fillWorkspace leaves out and AI apps read: public profiles, threads and their addresses. */
async function fillCommunity(redis) {
  for (const n of [1, 2, 3]) await redis(['ZADD', 'digivated:creator:public', NOW - n * 1000, maker(n)]);
  const thread = { id: 'aaaaaaaa-0000-4000-8000-000000000001', slug: 'what-did-you-ship-this-week', title: 'What did you ship this week?', body: 'Share one thing you finished and one you got stuck on.', forum: 'general', status: 'published', authorId: maker(1), authorName: 'Ada', createdAt: new Date(NOW - 3600_000).toISOString() };
  await redis(['SET', 'digivated:thread:' + thread.id, JSON.stringify(thread)]);
  await redis(['SET', 'digivated:thread:slug:' + thread.slug, thread.id]);
  for (const list of ['all', 'forum:general']) await redis(['ZADD', 'digivated:threads:' + list, NOW - 3600_000, thread.id]);
  return thread;
}

export async function aiApps({ redisDb = 9, deps = {}, handlers = {} } = {}) {
  const redis = testRedis(redisDb);
  await redis(['FLUSHDB']);
  const store = await ownerDatabase();
  await fillWorkspace({ sql: store.sql, redis });
  const thread = await fillCommunity(redis);
  const people = Object.fromEntries([1, 2, 3, 4, 5, 6].map(n => [maker(n), { id: maker(n), createdAt: '2026-10-01T00:00:00Z', email: `maker${n}@example.com`, displayName: ['Ada', 'Sam', 'Priya', 'Jonas', 'Mei', 'Rafa'][n - 1] }]));
  const all = {
    db: store.client, redis, kept: new Map(), env: { ...process.env },
    account: async id => { if (!people[id]) throw Object.assign(new Error('This account can no longer sign in.'), { status: 401 }); return people[id]; },
    signedIn: async req => { const id = /^Bearer site-(.+)$/.exec(req.headers.authorization || '')?.[1]; if (!people[id]) throw Object.assign(new Error('Sign in to Digivated to continue.'), { status: 401 }); return people[id]; },
    ...deps,
  };
  const routes = [[/^\/mcp(?:\/(?:docs|sandbox|no-payments))?\/?$/, makeMcpHandler(all)], [/^\/oauth\/(?:authorize|token|register|revoke)$/, makeOauthHandler(all)], [/^\/\.well-known\/oauth-/, makeDiscoveryHandler()], [/^\/api\/ai-apps$/, makeAiAppsHandler(all)]];
  for (const [path, make] of Object.entries(handlers)) routes.push([new RegExp(path), make(all)]);
  const server = createServer((req, res) => {
    const found = routes.find(([path]) => path.test(new URL(req.url, SITE).pathname));
    // Vercel does the same, because the code lives in api/[route].js.
    req.url += (req.url.includes('?') ? '&' : '?') + 'route=ai';
    if (found) return found[1](req, res);
    res.statusCode = 404; res.end('{}');
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const url = 'http://127.0.0.1:' + server.address().port;
  return { url, redis, sql: store.sql, deps: all, thread, people, async close() { server.closeAllConnections(); await new Promise(done => server.close(done)); await store.close(); } };
}
