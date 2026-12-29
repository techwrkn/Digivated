// Sign-in for AI apps: OAuth 2.1 with PKCE, where the maker says yes on digivated.com and the app never sees a password.
// Tokens are random and kept only as fingerprints. Disconnecting an app stops every token it has at once.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { SCOPES } from '../../src/data/ai-apps.mjs';
import { isSample, memberConfig } from '../member-community.mjs';
import { readPublicJson } from '../project-site.mjs';
import { ApiError, SITE } from './data.mjs';
import { NO_PAYMENTS, TEST_KEY } from './limits.mjs';

export const RESOURCES = { mcp: SITE + '/mcp', api: SITE + '/api/v1', 'no-payments': NO_PAYMENTS };
/** The same server at a second address, for apps that only ask for a sign-in while they connect. A token works at both. */
export const LOGIN = RESOURCES.mcp + '?login';
export const ALL_SCOPES = Object.keys(SCOPES);
const HOUR = 3600, DAY = 24 * HOUR, KEEP = 90 * DAY, GRACE = 60_000;
const prefix = 'digivated:ai:';
const print = value => createHash('sha256').update(value).digest('hex');
const parse = raw => { try { return JSON.parse(raw); } catch { return null; } };
const random = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const grantKey = id => prefix + 'grant:' + id;
export const grantsKey = user => prefix + 'grants:' + user;
const tokenKey = token => prefix + 'token:' + print(token);
const TOKEN = /^dg([arks])_([a-f0-9]{18})_[A-Za-z0-9_-]{43}$/;

/** An OAuth error, in the words apps expect. */
export class SignInError extends Error {
  constructor(error, message, status = 400) { super(message); Object.assign(this, { error, status }); }
}

/* ---------- One secret for signing, made once and kept with the tokens ---------- */

const secrets = new WeakMap();
export async function siteSecret(redis) {
  if (!secrets.has(redis)) {
    const load = (async () => {
      await redis(['SET', prefix + 'secret', random(), 'NX']);
      const kept = await redis(['GET', prefix + 'secret']);
      if (!kept) throw new Error('The AI app secret could not be kept.');
      return kept;
    })();
    secrets.set(redis, load);
    load.catch(() => secrets.delete(redis));
  }
  return secrets.get(redis);
}
const seal = (secret, purpose, text) => createHmac('sha256', secret).update(purpose + ':' + text).digest('base64url');

/* ---------- Which app is asking ---------- */

const LOOPBACK = new Set(['127.0.0.1', '[::1]', 'localhost']);
// Links that run code, or open part of a browser or an operating system instead of an app.
const NEVER = /^(?:javascript|vbscript|data|file|filesystem|blob|about|view-source|mailto|tel|sms|ftp|wss?|intent|shell|search|res|jar|chrome|edge|(?:ms-|search-ms|x-apple)[a-z0-9.+-]*):$/;
/** Where a sign-in may return to: a secure address, this computer, or an app's own link. */
export function safeRedirect(value) {
  if (typeof value !== 'string' || value.length > 1000) return null;
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.hash || url.username || url.password || NEVER.test(url.protocol) || /[\s\\]/.test(value)) return null;
  if (url.protocol === 'https:') return url;
  if (url.protocol === 'http:') return LOOPBACK.has(url.hostname) ? url : null;
  return /^[a-z][a-z0-9+.-]{2,60}:$/.test(url.protocol) ? url : null;
}
/** The place an answer goes to, in words: a website, this computer, or the name of the app's own link. */
export function placeOf(redirect) {
  const url = new URL(redirect);
  return url.protocol === 'https:' ? url.hostname : url.protocol === 'http:' ? 'localhost' : url.protocol.slice(0, -1);
}
/** Exact match, except that an app on this computer may pick any free port. */
export function redirectMatches(registered, wanted) {
  const target = safeRedirect(wanted);
  if (!target) return false;
  return registered.some(value => {
    if (value === wanted) return true;
    const known = safeRedirect(value);
    return known?.protocol === 'http:' && target.protocol === 'http:' && known.hostname === target.hostname && known.pathname === target.pathname && known.search === target.search;
  });
}
const redirectsOf = list => Array.isArray(list) && list.length && list.length <= 20 && list.every(value => safeRedirect(value)) ? list : null;
const nameOf = value => String(typeof value === 'string' ? value : '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim().slice(0, 60);

/** Older apps register first. What they send is signed into their id, so nothing has to be stored. */
export async function registerClient(redis, body, now = Date.now()) {
  const redirects = redirectsOf(body?.redirect_uris);
  if (!redirects) throw new SignInError('invalid_redirect_uri', 'Send redirect_uris: https addresses, addresses on this computer or an app link.');
  if (Array.isArray(body.grant_types) && !body.grant_types.includes('authorization_code')) throw new SignInError('invalid_client_metadata', 'Only the authorization_code grant can sign someone in.');
  const name = nameOf(body.client_name) || 'An AI app', at = Math.floor(now / 1000);
  const about = Buffer.from(JSON.stringify([name, redirects, at])).toString('base64url');
  const id = `dgc_${about}.${seal(await siteSecret(redis), 'client', about).slice(0, 32)}`;
  if (id.length > 2000) throw new SignInError('invalid_client_metadata', 'The registration is too long. Send fewer redirect_uris.');
  return {
    client_id: id, client_id_issued_at: at, client_name: name, redirect_uris: redirects, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
    token_endpoint_auth_method: 'none', scope: ALL_SCOPES.join(' '),
  };
}
async function registeredClient(redis, id) {
  const [about, signature = ''] = id.slice(4).split('.'), wanted = seal(await siteSecret(redis), 'client', about).slice(0, 32);
  if (signature.length !== wanted.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(wanted))) return null;
  const [name, redirects] = parse(Buffer.from(about, 'base64url').toString('utf8')) || [];
  return redirects ? { id, name, redirects, host: null } : null;
}
/** Newer apps are an address: the document there says who they are and where a sign-in may return. */
async function documentClient(redis, id, read) {
  let url;
  try { url = new URL(id); } catch { return null; }
  if (url.protocol !== 'https:' || url.pathname === '/' || url.hash || url.username || url.password || url.href !== id || id.length > 500) return null;
  const key = prefix + 'client:' + print(id), kept = parse(await redis(['GET', key]));
  if (kept?.fresh > Date.now()) return kept.client;
  try {
    const found = await read(id), redirects = redirectsOf(found?.redirect_uris);
    if (found?.client_id !== id || !redirects) throw new Error('The document does not describe this app.');
    const client = { id, name: nameOf(found.client_name) || url.hostname, redirects, host: url.hostname };
    await redis(['SET', key, JSON.stringify({ client, fresh: Date.now() + HOUR * 1000 }), 'EX', 30 * DAY]);
    return client;
  } catch (error) {
    if (kept?.client) return kept.client;
    throw new SignInError('invalid_client', `The app’s own details at ${url.hostname} could not be read. ${error.message || ''}`.trim(), 401);
  }
}
export async function clientFor(redis, id, read = readPublicJson) {
  if (typeof id !== 'string' || !id || id.length > 2000) return null;
  return id.startsWith('dgc_') ? registeredClient(redis, id) : /^https:\/\//.test(id) ? documentClient(redis, id, read) : null;
}

/* ---------- Asking the maker ---------- */

const resourceFor = value => {
  if (!value) return RESOURCES.mcp;
  const wanted = String(value).replace(/\/?\?login=?$/, '').replace(/\/+$/, '');
  return Object.values(RESOURCES).includes(wanted) ? wanted : null;
};
const once = (params, name) => { const all = params.getAll(name); if (all.length > 1) throw new SignInError('invalid_request', `Send ${name} once.`); return all[0] || ''; };
/** The address an app gets its answer on. `iss` says it is really from Digivated. */
export function answer(redirect, values) {
  const url = new URL(redirect);
  for (const [key, value] of Object.entries({ ...values, iss: SITE })) if (value) url.searchParams.set(key, value);
  // Some apps show a plus sign as it is, so a space is written the longer way.
  url.search = url.search.replaceAll('+', '%20');
  return url.href;
}
/** Checks an app's request. What is wrong with it is shown to the person, in the words of src/scripts/ai-consent.js. */
export async function startSignIn(redis, params, { read, now = Date.now() } = {}) {
  const client = await clientFor(redis, once(params, 'client_id'), read), redirect = once(params, 'redirect_uri');
  if (!client) throw new SignInError('invalid_client', 'This app is not known to Digivated. Remove it from your AI app, add it again and try once more.', 401);
  if (!redirectMatches(client.redirects, redirect)) throw new SignInError('invalid_request', 'This sign-in would return to an address the app did not register.');
  // Anyone can register a website, so a mistake is only sent straight back to an app on this computer. Otherwise the person
  // reads about it here, and no link on digivated.com can be used to send someone to another site.
  const state = params.get('state') || '', local = safeRedirect(redirect).protocol === 'http:';
  const back = (problem, error, message) => local ? { redirect: answer(redirect, { error, error_description: message, state }) } : { problem };
  try {
    if (state.length > 2000) return back('state', 'invalid_request', 'The state is too long.');
    if (once(params, 'response_type') !== 'code') return back('type', 'unsupported_response_type', 'Use response_type=code.');
    const challenge = once(params, 'code_challenge');
    if (once(params, 'code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return back('pkce', 'invalid_request', 'PKCE with S256 is required.');
    const resource = resourceFor(once(params, 'resource'));
    if (!resource) return back('resource', 'invalid_target', `Use resource=${RESOURCES.mcp}.`);
    const asked = once(params, 'scope').split(/\s+/).filter(scope => Object.hasOwn(SCOPES, scope));
    const id = random(24), scopes = ALL_SCOPES.filter(scope => !asked.length || asked.includes(scope) || scope === 'account:read');
    await redis(['SET', prefix + 'ask:' + id, JSON.stringify({ client: { id: client.id, name: client.name, host: client.host, local: client.redirects.every(value => value.startsWith('http:')) }, redirect, state, challenge, resource, scopes, at: now }), 'EX', HOUR]); // An hour, so there is time to make an account on the way.
    return { ask: id };
  } catch (error) {
    if (error instanceof SignInError) return back('twice', error.error, error.message);
    throw error;
  }
}
export const readAsk = async (redis, id) => /^[A-Za-z0-9_-]{32}$/.test(id || '') ? parse(await redis(['GET', prefix + 'ask:' + id])) : null;
/** The maker's answer. A yes becomes a code that works once, for five minutes, only for this app. */
export async function answerAsk(redis, id, user, { allow, scopes = [], sample }) {
  const ask = await readAsk(redis, id);
  if (!ask || Number(await redis(['DEL', prefix + 'ask:' + id])) !== 1) throw new ApiError(410, 'This request has expired. Start again from your AI app.');
  if (!allow) return answer(ask.redirect, { error: 'access_denied', error_description: 'The sign-in was cancelled.', state: ask.state });
  const given = ask.scopes.filter(scope => scope === 'account:read' || scopes.includes(scope)), code = 'dgs_' + random();
  await redis(['SET', prefix + 'code:' + print(code), JSON.stringify({ user, sample, client: ask.client, redirect: ask.redirect, challenge: ask.challenge, resource: ask.resource, scopes: given }), 'EX', 300]);
  return answer(ask.redirect, { code, state: ask.state });
}

/* ---------- Tokens ---------- */

// A grant is one app one maker said yes to. KEYS: grant, access token, refresh token, the maker's list.
const ISSUE = `redis.call('SET',KEYS[1],ARGV[1],'EX',ARGV[4]); redis.call('SET',KEYS[2],ARGV[2],'EX',ARGV[5]); redis.call('SET',KEYS[3],ARGV[3],'EX',ARGV[4])
redis.call('SADD',KEYS[4],ARGV[6]); return 1`;
// Marks a refresh token as used and returns how it was before, with its grant.
const SPEND = `local raw=redis.call('GET',KEYS[1]); if not raw then return false end
local row=cjson.decode(raw); if not row.used then row.used=tonumber(ARGV[1]); redis.call('SET',KEYS[1],cjson.encode(row),'KEEPTTL') end
return raw`;

async function issue(redis, grant, now) {
  const access = `dga_${grant.id}_${random()}`, refresh = `dgr_${grant.id}_${random()}`;
  const kept = { ...grant, used: now };
  await redis(['EVAL', ISSUE, 4, grantKey(grant.id), tokenKey(access), tokenKey(refresh), grantsKey(grant.user), JSON.stringify(kept), JSON.stringify({ g: grant.id, e: now + HOUR * 1000 }), JSON.stringify({ g: grant.id }), KEEP, HOUR, grant.id]);
  return { access_token: access, token_type: 'Bearer', expires_in: HOUR, refresh_token: refresh, scope: grant.scopes.join(' ') };
}
export async function revokeGrant(redis, id, user) {
  const grant = parse(await redis(['GET', grantKey(id)]));
  if (!grant || (user && grant.user !== user)) return false;
  await redis(['DEL', grantKey(id)]);
  await redis(['SREM', grantsKey(grant.user), id]);
  return true;
}
const challengeOf = verifier => createHash('sha256').update(verifier).digest('base64url');

/** The token address: a code becomes tokens once, and a refresh token becomes the next pair. */
export async function exchange(redis, form, { now = Date.now(), account = accountById, env = process.env } = {}) {
  if (form.grant_type === 'authorization_code') {
    const key = print(String(form.code || '')), code = parse(await redis(['GETDEL', prefix + 'code:' + key]));
    if (!code) {
      // A code that is sent twice may have been stolen, so everything it gave stops working.
      const before = await redis(['GET', prefix + 'spent:' + key]);
      if (before) await revokeGrant(redis, before);
      throw new SignInError('invalid_grant', 'This code has expired or was already used.');
    }
    if (code.client.id !== form.client_id) throw new SignInError('invalid_grant', 'This code belongs to another app.');
    if (form.redirect_uri !== undefined && form.redirect_uri !== code.redirect) throw new SignInError('invalid_grant', 'redirect_uri does not match the sign-in.');
    if (typeof form.code_verifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(form.code_verifier) || challengeOf(form.code_verifier) !== code.challenge) throw new SignInError('invalid_grant', 'code_verifier does not match the sign-in.');
    if (form.resource && resourceFor(form.resource) !== code.resource) throw new SignInError('invalid_target', 'resource does not match the sign-in.');
    const grant = { id: randomBytes(9).toString('hex'), kind: 'app', user: code.user, sample: code.sample, client: code.client.id, name: code.client.name, host: code.client.host || placeOf(code.redirect), resource: code.resource, scopes: code.scopes, at: now };
    const tokens = await issue(redis, grant, now);
    await redis(['SET', prefix + 'spent:' + key, grant.id, 'EX', 600]);
    return tokens;
  }
  if (form.grant_type === 'refresh_token') {
    const token = String(form.refresh_token || ''), id = TOKEN.exec(token)?.[1] === 'r' ? TOKEN.exec(token)[2] : null;
    const row = id && parse(await redis(['EVAL', SPEND, 1, tokenKey(token), now])), grant = row && parse(await redis(['GET', grantKey(id)]));
    if (!grant || row.g !== id) throw new SignInError('invalid_grant', 'This connection has ended. Sign in again.');
    if (form.client_id && form.client_id !== grant.client) throw new SignInError('invalid_grant', 'This token belongs to another app.');
    if (form.resource && resourceFor(form.resource) !== grant.resource) throw new SignInError('invalid_target', 'resource does not match the sign-in.');
    // The same token twice within a minute is a retry. Later, someone else may have a copy.
    if (row.used && now - row.used > GRACE) { await revokeGrant(redis, id); throw new SignInError('invalid_grant', 'This token was already used. Sign in again.'); }
    let person;
    try { person = await account(grant.user, env); }
    catch (error) { if (error?.status !== 401) throw error; await revokeGrant(redis, id); throw new SignInError('invalid_grant', 'This account can no longer sign in.'); }
    return issue(redis, { ...grant, sample: person.sample }, now);
  }
  throw new SignInError('unsupported_grant_type', 'Use authorization_code or refresh_token.');
}
/** Ends a connection from the app's side. Any of its tokens will do, and an unknown one is fine. */
export async function endConnection(redis, token) {
  const found = TOKEN.exec(String(token || ''));
  if (found && await redis(['EXISTS', tokenKey(token)])) await revokeGrant(redis, found[2]);
}

/** Who a token speaks for, or null when it does not work here. A failed lookup throws, so nobody is signed out by an outage. */
export async function checkToken(redis, token, resource, { now = Date.now(), account = accountById, env = process.env } = {}) {
  const hourAhead = Math.floor((now + HOUR * 1000) / 1000);
  if (token === TEST_KEY) return { user: { id: 'test', test: true }, scopes: ALL_SCOPES, client: 'test', name: 'Test key', grant: 'test', expiresAt: hourAhead };
  const found = TOKEN.exec(token || '');
  if (!found || !['a', 'k'].includes(found[1])) return null;
  const [row, grant] = (await redis(['MGET', tokenKey(token), grantKey(found[2])])).map(parse);
  if (!row || !grant || row.g !== grant.id) return null;
  if (grant.kind === 'app' && (grant.resource !== resource || !(row.e > now))) return null;
  // A key has no refresh, so its account is looked at once a day.
  if (grant.kind === 'key' && !(now - grant.used < DAY * 1000)) {
    try { grant.sample = (await account(grant.user, env)).sample; } catch (error) { if (error?.status !== 401) throw error; await revokeGrant(redis, grant.id); return null; }
    await redis(['SET', grantKey(grant.id), JSON.stringify({ ...grant, used: now }), 'XX']);
  }
  return { user: { id: grant.user, ...(grant.sample ? { sample: true } : {}) }, scopes: grant.scopes, client: grant.client || 'key', name: grant.name, grant: grant.id, expiresAt: row.e ? Math.floor(row.e / 1000) : hourAhead };
}

/* ---------- What the maker sees and controls ---------- */

export async function connections(redis, user) {
  const ids = await redis(['SMEMBERS', grantsKey(user)]);
  if (!ids.length) return [];
  const grants = (await redis(['MGET', ...ids.map(grantKey)])).map(parse), gone = ids.filter((_, index) => !grants[index]);
  if (gone.length) await redis(['SREM', grantsKey(user), ...gone]);
  return grants.filter(grant => grant?.user === user).sort((a, b) => (b.used || b.at) - (a.used || a.at))
    .map(({ id, kind, name, host, scopes, at, used, resource }) => ({ id, kind, name, host: host || null, scopes, created_at: new Date(at).toISOString(), last_used_at: new Date(used || at).toISOString(), for: resource === RESOURCES.api ? 'api' : 'mcp' }));
}
/** A key for programs and apps that cannot open a sign-in page. It is shown once and works until it is removed. */
export async function createKey(redis, user, { name, scopes, sample }, now = Date.now()) {
  const title = nameOf(name), given = ALL_SCOPES.filter(scope => scope === 'account:read' || (Array.isArray(scopes) && scopes.includes(scope)));
  if (title.length < 2) throw new ApiError(400, 'Name the key, so you know later what uses it.');
  if ((await connections(redis, user)).filter(item => item.kind === 'key').length >= 10) throw new ApiError(409, 'You have ten keys. Remove one first.');
  const id = randomBytes(9).toString('hex'), key = `dgk_${id}_${random()}`;
  await redis(['SET', grantKey(id), JSON.stringify({ id, kind: 'key', user, sample, name: title, scopes: given, at: now, used: now })]);
  await redis(['SET', tokenKey(key), JSON.stringify({ g: id })]);
  await redis(['SADD', grantsKey(user), id]);
  return { id, key, name: title, scopes: given };
}
export async function removeConnections(redis, user) {
  for (const id of await redis(['SMEMBERS', grantsKey(user)])) await revokeGrant(redis, id, user);
  await redis(['DEL', grantsKey(user)]);
}

let admin;
/** The account behind a connection, checked with the sign-in service. A removed or blocked account is a 401. */
export async function accountById(id, env = process.env) {
  const cfg = memberConfig(env);
  if (!cfg || !env.COMMUNITY_SUPABASE_SECRET_KEY) throw new ApiError(503, 'Accounts are not answering right now.', 'Try again in a minute.');
  const client = admin ??= createClient(cfg.url, env.COMMUNITY_SUPABASE_SECRET_KEY, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const { data, error } = await client.auth.admin.getUserById(id);
  if (error && error.status !== 404 && !/not.?found/i.test(error.message || '')) throw new ApiError(503, 'Accounts are not answering right now.', 'Try again in a minute.');
  const user = data?.user;
  if (!user?.email || !user.email_confirmed_at || Date.parse(user.banned_until || 0) > Date.now()) throw new ApiError(401, 'This account can no longer sign in.');
  const name = String(user.user_metadata?.full_name || user.user_metadata?.name || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return { id: user.id, createdAt: user.created_at, email: user.email.trim().toLowerCase(), ...(name.length >= 2 && !name.includes('@') ? { displayName: name } : {}), ...(isSample(user) ? { sample: true } : {}) };
}

/** An id that stays the same for as long as the account exists and says nothing about who it is. */
export const publicId = async (redis, user) => 'prf_' + seal(await siteSecret(redis), 'profile', user).slice(0, 27);

/* ---------- What apps read before they ask ---------- */

export const serverMetadata = {
  issuer: SITE, authorization_endpoint: SITE + '/oauth/authorize', token_endpoint: SITE + '/oauth/token', registration_endpoint: SITE + '/oauth/register', revocation_endpoint: SITE + '/oauth/revoke',
  scopes_supported: ALL_SCOPES, response_types_supported: ['code'], response_modes_supported: ['query'], grant_types_supported: ['authorization_code', 'refresh_token'],
  token_endpoint_auth_methods_supported: ['none'], revocation_endpoint_auth_methods_supported: ['none'], code_challenge_methods_supported: ['S256'],
  client_id_metadata_document_supported: true, authorization_response_iss_parameter_supported: true,
  service_documentation: SITE + '/developers', op_policy_uri: SITE + '/privacy', op_tos_uri: SITE + '/terms',
};
export const resourceMetadata = (kind, login = false) => ({
  resource: login ? LOGIN : RESOURCES[kind], resource_name: kind === 'api' ? 'Digivated API' : 'Digivated', authorization_servers: [SITE], scopes_supported: ALL_SCOPES, bearer_methods_supported: ['header'],
  resource_documentation: SITE + '/developers', resource_policy_uri: SITE + '/privacy', resource_tos_uri: SITE + '/terms',
});
export const metadataUrl = (kind, login = false) => { const { pathname, search } = new URL(login ? LOGIN : RESOURCES[kind]); return SITE + '/.well-known/oauth-protected-resource' + pathname + search; };
/** The header that starts a sign-in. Everything is asked for at once, so a maker says yes one time. */
export const askToSignIn = (kind, { error = '', message = '', scopes = ALL_SCOPES, login = false } = {}) =>
  `Bearer ${error ? `error="${error}", error_description="${message}", ` : ''}resource_metadata="${metadataUrl(kind, login)}", scope="${scopes.join(' ')}"`;
