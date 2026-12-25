// A preview without its own database shows the live site's public data and can change nothing.
// It reads public API answers from digivated.com without any sign-in, refuses every write, and lets
// only read commands reach the storage it shares with production. Production never takes this path.
import { v2dbConfig } from './v2-store.mjs';

const live = 'https://digivated.com';
const MIRRORED = new Set(['wall', 'projects', 'news', 'threads', 'discussions', 'launches', 'content', 'maker-stats', 'creator-profile', 'card-interactions', 'project-views', 'resource-views', 'link-votes', 'carousels']);
const READS = new Set(['GET', 'MGET', 'EXISTS', 'TTL', 'PTTL', 'TYPE', 'STRLEN', 'SCAN', 'SMEMBERS', 'SCARD', 'SISMEMBER', 'SMISMEMBER', 'SRANDMEMBER', 'ZRANGE', 'ZREVRANGE', 'ZRANGEBYSCORE', 'ZREVRANGEBYSCORE', 'ZSCORE', 'ZMSCORE', 'ZCARD', 'ZCOUNT', 'ZRANK', 'ZREVRANK', 'LRANGE', 'LLEN', 'LINDEX', 'HGET', 'HMGET', 'HGETALL', 'HLEN', 'HEXISTS', 'HKEYS', 'HVALS']);

export const isMirror = (env = process.env) => env.VERCEL_ENV === 'preview' && !v2dbConfig(env);

/** True only when every command in a storage request is a read. */
export function readsOnly(body) {
  let commands;
  try { commands = JSON.parse(body); } catch { return false; }
  if (!Array.isArray(commands) || !commands.length) return false;
  return (Array.isArray(commands[0]) ? commands : [commands])
    .every(command => Array.isArray(command) && READS.has(String(command[0]).toUpperCase()));
}

export function guardStorage(env = process.env, scope = globalThis) {
  const endpoint = env.SUBMISSIONS_REDIS_REST_URL;
  if (!isMirror(env) || !endpoint) return;
  const host = new URL(endpoint).host;
  const send = scope.fetch;
  scope.fetch = async (input, options) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.host === host && !(/^\/(?:pipeline|multi-exec)?$/.test(url.pathname) && readsOnly(options?.body))) throw new Error('Preview storage is read-only.');
    return send(input, options);
  };
}
guardStorage();

const reply = (res, status, payload) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
};

export function previewSafe(handler, { env = process.env, fetcher = (...args) => fetch(...args) } = {}) {
  if (!isMirror(env)) return handler;
  return async (req, res) => {
    if (!['GET', 'HEAD'].includes(req.method)) return reply(res, 503, { error: 'This is a preview, so nothing is saved here.' });
    const url = new URL(req.url, live);
    const [, route, slug] = /^\/api\/([^/]+)(?:\/([^/]+))?$/.exec(url.pathname) || [];
    try {
      // "Visit" still opens the product, without counting a click.
      if (route === 'ref' && /^[a-z0-9-]{1,80}$/.test(slug || '')) {
        const answer = await fetcher(`${live}/api/wall?view=product&slug=${slug}`, { signal: AbortSignal.timeout(8000) });
        const target = answer.ok && new URL((await answer.json()).product.url);
        if (!target || !/^https?:$/.test(target.protocol)) return reply(res, 404, { error: 'Listing not found.' });
        res.statusCode = 302;
        res.setHeader('Location', target.href);
        return res.end();
      }
      if (!MIRRORED.has(route) || slug) return await handler(req, res);
      const answer = await fetcher(`${live}/api/${route}${url.search}`, { signal: AbortSignal.timeout(8000) });
      const body = Buffer.from(await answer.arrayBuffer());
      res.statusCode = answer.status;
      res.setHeader('Content-Type', answer.headers.get('content-type') || 'application/json');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      return res.end(req.method === 'HEAD' ? '' : body);
    } catch {
      return res.headersSent ? res.end() : reply(res, 503, { error: 'The live data didn’t answer. Please try again in a moment.' });
    }
  };
}
