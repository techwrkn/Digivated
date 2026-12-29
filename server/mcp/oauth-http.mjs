// The web addresses of the sign-in for AI apps, and what the maker's own pages use to say yes, make a key or disconnect.
import { SCOPES } from '../../src/data/ai-apps.mjs';
import { account, endpoint, inputBody, V2Error } from '../v2-store.mjs';
import { ApiError, asApiError, makeContext } from './data.mjs';
import { ALL_SCOPES, answerAsk, connections, createKey, endConnection, exchange, placeOf, readAsk, registerClient, resourceMetadata, RESOURCES, revokeGrant, serverMetadata, SignInError, startSignIn } from './oauth.mjs';
import { addressOf, bodyOf, caller, limiter, openToAll, send, showRoom } from './wire.mjs';

const HOUR = 'public, max-age=3600';
// Whose address this is. Any other one belongs to the main server.
const KINDS = { '/api/v1': 'api', '/mcp/no-payments': 'no-payments' };
/** What an app reads first: where to sign in and what it may ask for. */
export function makeDiscoveryHandler() {
  return (req, res) => {
    if (openToAll(req, res, 'GET')) return;
    const url = addressOf(req), path = url.pathname.replace(/\/$/, '');
    if (!['GET', 'HEAD'].includes(req.method)) return send(req, res, 405, { error: 'method_not_allowed' }, { headers: { Allow: 'GET, HEAD, OPTIONS' } });
    if (/\/oauth-authorization-server(?:\/mcp(?:\/no-payments)?|\/api\/v1)?$/.test(path)) return send(req, res, 200, serverMetadata, { cache: HOUR });
    const resource = /\/oauth-protected-resource(\/mcp(?:\/no-payments)?|\/api\/v1)?$/.exec(path), kind = KINDS[resource?.[1]] || 'mcp';
    if (resource) return send(req, res, 200, resourceMetadata(kind, kind === 'mcp' && url.searchParams.has('login')), { cache: HOUR });
    return send(req, res, 404, { error: 'not_found' });
  };
}

const askers = limiter(60), tokens = limiter(600);
export function makeOauthHandler(deps = {}) {
  const redis = () => makeContext(deps).redis(), now = () => (deps.now || Date.now)();
  return async (req, res) => {
    const url = addressOf(req), step = url.pathname.replace(/\/$/, '').split('/').pop();
    if (step === 'authorize') {
      res.setHeader('Referrer-Policy', 'no-referrer');
      const show = query => send(req, res, 303, '', { headers: { Location: '/oauth/consent?' + query } });
      if (req.method !== 'GET') return send(req, res, 405, { error: 'invalid_request', error_description: 'Open this address in a browser.' }, { headers: { Allow: 'GET' } });
      if (!askers(caller(req)).ok) return show('problem=busy');
      try {
        const next = await startSignIn(redis(), url.searchParams, { read: deps.readClient, now: now() });
        return next.redirect ? send(req, res, 303, '', { headers: { Location: next.redirect } }) : show(next.ask ? 'request=' + next.ask : 'problem=' + next.problem);
      } catch (error) {
        if (!(error instanceof SignInError)) { asApiError(error); return show('problem=busy'); }
        return show('problem=' + (error.status === 401 ? 'app' : 'address'));
      }
    }
    if (openToAll(req, res, 'POST')) return;
    if (req.method !== 'POST') return send(req, res, 405, { error: 'invalid_request', error_description: 'Send a POST request.' }, { headers: { Allow: 'POST, OPTIONS' } });
    const room = tokens(caller(req));
    if (!room.ok) { showRoom(res, room); return send(req, res, 429, { error: 'temporarily_unavailable', error_description: 'Too many requests. Try again in a minute.' }); }
    const headers = { Pragma: 'no-cache' };
    try {
      const body = await bodyOf(req, 64_000) || {};
      if (step === 'register') return send(req, res, 201, await registerClient(redis(), body, now()), { headers });
      if (step === 'token') return send(req, res, 200, await exchange(redis(), body, { now: now(), account: deps.account, env: deps.env }), { headers });
      if (step === 'revoke') { await endConnection(redis(), body.token); return send(req, res, 200, {}, { headers }); }
      return send(req, res, 404, { error: 'invalid_request', error_description: 'There is nothing at this address.' });
    } catch (error) {
      if (error instanceof SignInError) return send(req, res, error.status, { error: error.error, error_description: error.message }, { headers });
      if (error instanceof ApiError && error.status < 500) return send(req, res, error.status, { error: 'invalid_request', error_description: error.message }, { headers });
      asApiError(error);
      return send(req, res, 503, { error: 'temporarily_unavailable', error_description: 'Digivated could not answer that right now. Try again in a minute.' }, { headers: { ...headers, 'Retry-After': '30' } });
    }
  };
}

const shown = (ids, plain = false) => ALL_SCOPES.filter(id => ids.includes(id)).map(id => ({ id, label: SCOPES[id].label, detail: plain && SCOPES[id].plain || SCOPES[id].detail, required: id === 'account:read' }));
/** The maker's side, used by the approval page and the dashboard with the site's own sign-in. */
export function makeAiAppsHandler(deps = {}) {
  const who = deps.signedIn || account;
  return endpoint('GET POST', async (req, _res, url) => {
    const redis = makeContext(deps).redis();
    try {
      if (req.method === 'GET') {
        const id = url.searchParams.get('request');
        if (!id) return { connections: await connections(redis, (await who(req)).id), scopes: shown(ALL_SCOPES) };
        const ask = await readAsk(redis, id);
        if (!ask) throw new V2Error(410, 'This request has expired. Start again from your AI app.');
        return { app: ask.client.name, host: ask.client.host, local: ask.client.local, returns_to: placeOf(ask.redirect), scopes: shown(ask.scopes, ask.resource === RESOURCES['no-payments']), for: ask.resource === RESOURCES.api ? 'api' : 'mcp' };
      }
      const body = await inputBody(req, 8000), user = await who(req);
      if (body.action === 'answer') return { redirect: await answerAsk(redis, String(body.request || ''), user.id, { allow: body.allow === true, scopes: Array.isArray(body.scopes) ? body.scopes : [], sample: user.sample }) };
      if (body.action === 'disconnect') { await revokeGrant(redis, String(body.id || ''), user.id); return { connections: await connections(redis, user.id) }; }
      if (body.action === 'key') return { created: await createKey(redis, user.id, { ...body, sample: user.sample }), connections: await connections(redis, user.id) };
      throw new V2Error(400, 'Choose what to do.');
    } catch (error) {
      throw error instanceof ApiError ? new V2Error(error.status, error.message) : error;
    }
  });
}
