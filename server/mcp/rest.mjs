// The public API: the tools of the MCP server as plain addresses under /api/v1. /openapi.json describes them. The same
// addresses under /api/sandbox/v1 answer everyone in test mode.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ApiError, asApiError, makeContext, SITE } from './data.mjs';
import { API_VERSION, LIMITS, SANDBOX, TEST_KEY } from './limits.mjs';
import { askToSignIn, checkToken, RESOURCES } from './oauth.mjs';
import { pretends, runTool, TOOLS } from './tools.mjs';
import { addressOf, bearer, bodyOf, caller, limiter, openToAll, send, showRoom } from './wire.mjs';

const DOCS = SITE + '/developers/api', SANDBOX_BASE = new URL(SANDBOX.api).pathname;
const visitors = limiter(LIMITS.visitor), makers = limiter(LIMITS.maker);
// Public answers are shared for a few seconds, so a busy script does not make the site slower for everyone.
const SHARED = 'public, max-age=0, s-maxage=20, stale-while-revalidate=60';

const routes = TOOLS.map(tool => {
  const [method, path] = tool.rest;
  return { tool, method, names: [...path.matchAll(/\{(\w+)\}/g)].map(found => found[1]), test: new RegExp('^' + path.replace(/\{\w+\}/g, '([^/]+)') + '$'), fields: z.toJSONSchema(tool.input, { io: 'input' }).properties || {} };
});
const index = sandbox => ({
  name: sandbox ? 'Digivated API sandbox' : 'Digivated API', version: API_VERSION,
  description: sandbox ? 'Try the Digivated API without a key, as a made-up maker. Nothing is saved, posted or charged, and everything public is live.' : 'Read The Floor, search products and news, and manage your own launches.',
  documentation_url: DOCS + (sandbox ? '#sandbox' : ''), openapi_url: SITE + '/openapi.json', mcp_url: sandbox ? SANDBOX.mcp : RESOURCES.mcp, ...(sandbox ? { live_url: RESOURCES.api } : { sandbox_url: SANDBOX.api }),
  endpoints: TOOLS.map(tool => ({ operation: tool.name, method: tool.rest[0], url: (sandbox ? SANDBOX.api : RESOURCES.api) + tool.rest[1], summary: tool.title, scope: tool.scope })),
});

const unknown = (name, route) => new ApiError(400, `There is no “${name}” here.`, 'Use only: ' + (Object.keys(route.fields).filter(field => !route.names.includes(field)).join(', ') || 'no fields at all') + '.', 'unknown_field');
/** Words from the address become the numbers and yes or no values the tool expects. A wrong one is left for the tool to explain. */
function fromQuery(route, params) {
  const values = {};
  for (const [name, value] of params) {
    const type = !route.names.includes(name) && Object.hasOwn(route.fields, name) && route.fields[name].type;
    if (!type) throw unknown(name, route);
    values[name] = /^(?:number|integer)$/.test(type) && value.trim() && Number.isFinite(Number(value)) ? Number(value) : type === 'boolean' ? ({ true: true, 1: true, '': true, false: false, 0: false })[value] ?? value : value;
  }
  return values;
}
async function fromBody(route, req) {
  const body = await bodyOf(req) ?? {};
  if (typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'Send one JSON object.');
  for (const name of Object.keys(body)) if (route.names.includes(name) || !Object.hasOwn(route.fields, name)) throw unknown(name, route);
  return body;
}
const inPath = (route, found) => Object.fromEntries(route.names.map((name, at) => {
  try { return [name, decodeURIComponent(found[at + 1])]; } catch { throw new ApiError(400, `The ${name} in the address is not encoded correctly.`); }
}));

/** Runs a change once for each Idempotency-Key. The same request sent again gets the first answer back. */
async function once(redis, user, key, print, seconds, run) {
  if (!key) return run();
  if (!/^[\x21-\x7e]{1,255}$/.test(key)) throw new ApiError(400, 'Idempotency-Key can have up to 255 letters, numbers and signs, without spaces.');
  const place = 'digivated:ai:once:' + createHash('sha256').update(user + ':' + key).digest('hex');
  if (!await redis(['SET', place, JSON.stringify({ print }), 'EX', 120, 'NX'])) {
    const kept = JSON.parse(await redis(['GET', place]) || '{}');
    if (kept.print && kept.print !== print) throw new ApiError(422, 'This Idempotency-Key was already used for a different request.', 'Use a new key for each new request.', 'idempotency_key_reused');
    if (!kept.status) throw new ApiError(409, 'The first request with this Idempotency-Key is still running.', 'Wait a moment, then send it again.', 'in_progress');
    return { ...kept, replayed: true };
  }
  try {
    const done = await run();
    await redis(['SET', place, JSON.stringify({ print, ...done }), 'EX', seconds]);
    return done;
  } catch (error) { await redis(['DEL', place]).catch(() => {}); throw error; }
}

export function makeRestHandler(deps = {}) {
  return async (req, res) => {
    const url = addressOf(req), sandbox = url.pathname.startsWith(SANDBOX_BASE), base = new URL(sandbox ? SANDBOX.api : RESOURCES.api), path = url.pathname.replace(/\/$/, '').slice(base.pathname.length), method = req.method === 'HEAD' ? 'GET' : req.method;
    const here = routes.map(route => ({ route, found: route.test.exec(path) })).filter(row => row.found), match = here.find(row => row.route.method === method);
    const methods = path ? here.map(row => row.route.method) : ['GET'];
    if (openToAll(req, res, (methods.length ? methods : ['GET']).join(', '))) return;
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader('API-Version', API_VERSION);
    const fail = (error, headers = {}) => send(req, res, error.status, { error: { code: error.code, message: error.message, ...(error.hint ? { hint: error.hint } : {}), documentation_url: DOCS + '#errors' } }, { headers });
    const signIn = (error, message, status, scopes) => fail(new ApiError(status, message, 'Connect with a personal key or sign in with OAuth.', status === 403 ? 'missing_permission' : 'sign_in_required'), { 'WWW-Authenticate': askToSignIn('api', { error, message, scopes }) });
    try {
      // In the sandbox a key that was sent is not looked at, so nobody's account can be reached from there by mistake.
      const now = (deps.now || Date.now)(), token = sandbox ? TEST_KEY : bearer(req), redis = () => makeContext(deps).redis();
      const signed = token ? await checkToken(redis(), token, RESOURCES.api, { now, account: deps.account, env: deps.env }) : null;
      // The test key is everyone's, so its room and its retries are counted for each caller.
      const testing = signed?.user.test, room = signed && !testing ? makers(signed.user.id) : visitors(caller(req));
      showRoom(res, room);
      if (!room.ok) return fail(new ApiError(429, 'Too many requests.', `Try again in ${room.reset} seconds.`));
      if (req.headers.authorization && !signed) return signIn('invalid_token', 'This key or sign-in does not work here.', 401);
      if (path === '/openapi.json') return send(req, res, 307, '', { headers: { Location: '/openapi.json' } });
      if (!path && method === 'GET') return send(req, res, 200, index(sandbox), { cache: SHARED });
      if (!match) return methods.length ? fail(new ApiError(405, `${req.method} does not work on this address.`, 'Use ' + methods.join(' or ') + '.', 'method_not_allowed'), { Allow: [...methods, 'OPTIONS'].join(', ') }) : fail(new ApiError(404, 'There is nothing at this address.', 'Every address is listed at ' + base + '.'));

      const { route: { tool, ...route }, found } = match;
      if (tool.scope && !signed) return signIn('invalid_token', 'Sign in to Digivated to use this.', 401);
      if (tool.scope && !signed.scopes.includes(tool.scope)) return signIn('insufficient_scope', 'This key or app was not given permission for that.', 403, [...signed.scopes, tool.scope]);
      if (pretends({ user: signed?.user }, tool)) res.setHeader('Test-Mode', 'true');
      const reading = method === 'GET', args = { ...(reading ? fromQuery(route, url.searchParams) : await fromBody(route, req)), ...inPath(route, found) };
      const key = reading ? '' : String(req.headers['idempotency-key'] || '');
      const run = async () => {
        const ctx = makeContext({ ...deps, user: signed?.user || null, scopes: signed?.scopes || [], requestKey: key }), body = await runTool(ctx, tool, args);
        if (ctx.madeUp) res.setHeader('Test-Mode', 'true');
        return { status: { preview: 200, waiting_for_payment: 202 }[body.status] || tool.status, body };
      };
      const print = createHash('sha256').update(JSON.stringify([method, path, args])).digest('hex');
      const { status, body, replayed } = await once(redis(), testing ? 'test:' + caller(req) : signed?.user.id, key, print, testing ? LIMITS.testMinutes * 60 : LIMITS.idempotencyHours * 3600, run);
      const headers = {};
      if (replayed) headers['Idempotency-Replayed'] = 'true';
      if (body.next_cursor) { url.searchParams.set('cursor', body.next_cursor); headers.Link = `<${SITE}${url.pathname}${url.search}>; rel="next"`; }
      return send(req, res, status, body, { headers, cache: tool.scope || signed ? 'no-store' : SHARED });
    } catch (error) {
      const known = asApiError(error);
      return fail(known, known.status === 503 ? { 'Retry-After': '30' } : {});
    }
  };
}
