import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import test from 'node:test';
import { checkToken, redirectMatches, RESOURCES, safeRedirect } from '../server/mcp/oauth.mjs';
import { aiApps, maker } from './helpers/ai-apps.mjs';

const live = !!process.env.DIGIVATED_TEST_REDIS_PORT;
const BACK = 'http://localhost:5511/callback', CLAUDE = 'https://claude.ai/oauth/claude-code-client-metadata';

async function open(t, deps = {}) {
  const clock = { now: Date.now() };
  const app = await aiApps({ redisDb: 12, deps: { now: () => clock.now, readClient: async url => ({ client_id: url, client_name: 'Claude Code', redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'], token_endpoint_auth_method: 'none' }), ...deps } });
  t.after(() => app.close());
  const get = (path, headers = {}) => fetch(app.url + path, { headers, redirect: 'manual' });
  const form = (path, fields, headers = {}) => fetch(app.url + path, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(fields) }).then(async res => ({ status: res.status, headers: res.headers, body: await res.json() }));
  const json = (path, body, headers = {}) => fetch(app.url + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }).then(async res => ({ status: res.status, headers: res.headers, body: await res.json().catch(() => null) }));
  const site = (body, user = maker(1), headers = {}) => json('/api/ai-apps', body, { Origin: 'http://localhost:3000', Authorization: 'Bearer site-' + user, ...headers });
  const register = async (fields = {}) => (await json('/oauth/register', { client_name: 'Try App', redirect_uris: [BACK], ...fields })).body.client_id;
  const verifier = randomBytes(32).toString('base64url');
  const authorize = (client, more = {}) => {
    const params = new URLSearchParams({ response_type: 'code', client_id: client, redirect_uri: BACK, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state: 'st-1', resource: RESOURCES.mcp, scope: 'account:read products:write community:write', ...more });
    for (const [key, value] of [...params]) if (value === 'undefined') params.delete(key);
    return get('/oauth/authorize?' + params);
  };
  /** From an app's request to its tokens, saying yes on the way. */
  const signIn = async ({ client, scopes = ['products:write', 'community:write'], user, more } = {}) => {
    client ??= await register();
    const asked = await authorize(client, more), request = new URL(asked.headers.get('location'), app.url).searchParams.get('request');
    const back = new URL((await site({ action: 'answer', request, allow: true, scopes }, user)).body.redirect);
    const code = back.searchParams.get('code'), fields = { grant_type: 'authorization_code', code, client_id: client, redirect_uri: BACK, code_verifier: verifier, resource: more?.resource || RESOURCES.mcp };
    return { client, code, fields, back, tokens: await form('/oauth/token', fields) };
  };
  const call = (token, name = 'whoami', headers = {}) => json('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: {} } }, { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers });
  const refresh = (token, client, more = {}) => form('/oauth/token', { grant_type: 'refresh_token', refresh_token: token, client_id: client, ...more });
  return { app, clock, get, form, json, site, register, authorize, signIn, call, refresh, verifier };
}

test('an answer can only go to a safe address the app gave', () => {
  for (const good of ['https://claude.ai/api/mcp/auth_callback', 'http://localhost:3118/callback', 'http://127.0.0.1/cb', 'http://[::1]:9/cb', 'cursor://anysphere.cursor-mcp/oauth/callback', 'com.example.app:/done']) assert.ok(safeRedirect(good), good);
  for (const bad of ['http://example.com/cb', 'javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'https://user:pass@example.com/', 'https://example.com/#x', 'https://example.com/a b', '', null, 'x'.repeat(2000)]) assert.equal(safeRedirect(bad), null, String(bad));
  assert.ok(redirectMatches(['http://localhost/callback'], 'http://localhost:51234/callback'), 'an app on this computer picks its own port');
  for (const wrong of ['http://localhost:51234/other', 'http://127.0.0.1:51234/callback', 'https://localhost/callback', 'http://localhost:51234/callback?x=1']) assert.ok(!redirectMatches(['http://localhost/callback'], wrong), wrong);
  assert.ok(!redirectMatches(['https://claude.ai/api/mcp/auth_callback'], 'https://claude.ai:444/api/mcp/auth_callback'));
  assert.ok(!redirectMatches(['https://claude.ai/api/mcp/auth_callback'], 'https://claude.ai/api/mcp/auth_callback/'));
});

test('apps can find out where to sign in', { skip: !live }, async t => {
  const { get, json } = await open(t);
  for (const path of ['/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-protected-resource']) {
    const found = await (await get(path)).json();
    assert.equal(found.resource, 'https://digivated.com/mcp');
    assert.deepEqual(found.authorization_servers, ['https://digivated.com']);
    assert.ok(!found.scopes_supported.includes('offline_access'));
  }
  assert.equal((await (await get('/.well-known/oauth-protected-resource/api/v1')).json()).resource, 'https://digivated.com/api/v1');
  const server = await (await get('/.well-known/oauth-authorization-server')).json();
  assert.equal(server.issuer, 'https://digivated.com');
  assert.deepEqual([server.code_challenge_methods_supported, server.token_endpoint_auth_methods_supported, server.client_id_metadata_document_supported, server.authorization_response_iss_parameter_supported], [['S256'], ['none'], true, true]);
  // A maker's tool answers with a real 401 that says where to go, and everything public still works.
  const refused = await json('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_my_products', arguments: {} } });
  assert.equal(refused.status, 401);
  assert.match(refused.headers.get('www-authenticate'), /^Bearer error="invalid_token", error_description="[^"]+", resource_metadata="https:\/\/digivated\.com\/\.well-known\/oauth-protected-resource\/mcp", scope="account:read products:write community:write"$/);
  assert.equal((await json('/mcp', [{ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search', arguments: { query: 'x' } } }, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'whoami', arguments: {} } }])).status, 401, 'one private call in a batch is enough');
  assert.equal((await json('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search', arguments: { query: 'orbit' } } })).status, 200);
});

test('the second address asks for the sign-in at once, and one sign-in works at both', { skip: !live }, async t => {
  const { get, json, signIn, call } = await open(t), hello = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'try', version: '1' } } };
  assert.equal((await json('/mcp', hello)).status, 200, 'the first address lets anyone in');
  for (const asked of [await json('/mcp?login', hello), await json('/mcp?login=', { jsonrpc: '2.0', id: 1, method: 'tools/list' }), await get('/mcp?login', { Accept: 'text/event-stream' })]) {
    assert.equal(asked.status, 401);
    assert.match(asked.headers.get('www-authenticate'), /resource_metadata="https:\/\/digivated\.com\/\.well-known\/oauth-protected-resource\/mcp\?login"/);
  }
  // The details name the address the app was given, which careful apps compare.
  const found = await (await get('/.well-known/oauth-protected-resource/mcp?login')).json();
  assert.deepEqual([found.resource, found.authorization_servers], ['https://digivated.com/mcp?login', ['https://digivated.com']]);
  const { tokens } = await signIn({ more: { resource: found.resource } }), token = tokens.body.access_token;
  assert.equal(tokens.status, 200);
  assert.equal((await json('/mcp?login', hello, { Authorization: 'Bearer ' + token })).body.result.serverInfo.name, 'digivated');
  assert.equal((await call(token)).status, 200);
  // The refusals at each address say what to do in an app that shows no sign-in page.
  assert.match((await call(null)).body.hint, /digivated\.com\/mcp\?login .*dashboard#ai-apps/);
  const ended = await json('/mcp?login', hello, { Authorization: 'Bearer dga_' + '0'.repeat(18) + '_' + 'x'.repeat(43) });
  assert.deepEqual([ended.status, /mcp\?login"/.test(ended.headers.get('www-authenticate')), /instead/.test(ended.body.hint)], [401, true, false]);
  assert.equal((await get('/mcp?login', { Accept: 'text/html' })).headers.get('location'), '/developers/mcp');
});

test('ChatGPT is told to sign in inside the tool’s answer', { skip: !live }, async t => {
  const { call } = await open(t), answer = await call(null, 'whoami', { 'User-Agent': 'openai-mcp/1.0.0 (ChatGPT)' });
  assert.equal(answer.status, 200);
  assert.equal(answer.body.result.isError, true);
  assert.match(answer.body.result._meta['mcp/www_authenticate'][0], /^Bearer error="invalid_token".*resource_metadata=/);
});

test('a sign-in gives an app exactly what the maker agreed to', { skip: !live }, async t => {
  const { signIn, call, site, app } = await open(t), { tokens, back, client } = await signIn({ scopes: ['products:write'] });
  assert.equal(back.origin + back.pathname, BACK);
  assert.deepEqual([back.searchParams.get('state'), back.searchParams.get('iss')], ['st-1', 'https://digivated.com']);
  assert.equal(tokens.status, 200);
  assert.equal(tokens.headers.get('cache-control'), 'no-store');
  assert.equal(tokens.body.scope, 'account:read products:write');
  assert.match((await call(tokens.body.access_token)).body.result.structuredContent.id, /^prf_/);
  const lacking = await call(tokens.body.access_token, 'start_thread');
  assert.equal(lacking.status, 403);
  assert.match(lacking.headers.get('www-authenticate'), /error="insufficient_scope".*scope="account:read products:write community:write"/);
  // The token itself is nowhere in storage, only its fingerprint.
  const keys = await app.redis(['KEYS', 'digivated:ai:*']);
  const all = keys.join() + (await Promise.all(keys.map(key => app.redis(['TYPE', key]).then(type => type === 'string' ? app.redis(['GET', key]) : '')))).join();
  for (const secret of [tokens.body.access_token, tokens.body.refresh_token]) assert.ok(!all.includes(secret) && !all.includes(secret.split('_').pop()));
  const [seen] = (await fetch(app.url + '/api/ai-apps', { headers: { Authorization: 'Bearer site-' + maker(1) } }).then(res => res.json())).connections;
  assert.deepEqual([seen.name, seen.host, seen.scopes], ['Try App', 'localhost', ['account:read', 'products:write']]);
  assert.ok(!JSON.stringify(seen).includes(client));
  // Someone else cannot end it. The maker can, and it stops at once.
  await site({ action: 'disconnect', id: seen.id }, maker(2));
  assert.equal((await call(tokens.body.access_token)).status, 200);
  assert.deepEqual((await site({ action: 'disconnect', id: seen.id })).body.connections, []);
  assert.equal((await call(tokens.body.access_token)).status, 401);
});

test('a code works once, and using it twice ends what it gave', { skip: !live }, async t => {
  const { signIn, form, call } = await open(t), first = await signIn();
  assert.equal((await call(first.tokens.body.access_token)).status, 200);
  const again = await form('/oauth/token', first.fields);
  assert.deepEqual([again.status, again.body.error], [400, 'invalid_grant']);
  assert.equal((await call(first.tokens.body.access_token)).status, 401);
});

test('a wrong proof, app, address or resource spends the code and gives nothing', { skip: !live }, async t => {
  const { app, authorize, site, form, register, verifier } = await open(t), client = await register(), other = await register({ client_name: 'Other' });
  for (const [wrong, error] of [[{ code_verifier: 'a'.repeat(43) }, 'invalid_grant'], [{ code_verifier: '' }, 'invalid_grant'], [{ client_id: other }, 'invalid_grant'], [{ redirect_uri: 'http://localhost:5511/other' }, 'invalid_grant'], [{ resource: RESOURCES.api }, 'invalid_target']]) {
    const asked = await authorize(client), request = new URL(asked.headers.get('location'), app.url).searchParams.get('request');
    const code = new URL((await site({ action: 'answer', request, allow: true, scopes: [] })).body.redirect).searchParams.get('code');
    const good = { grant_type: 'authorization_code', code, client_id: client, redirect_uri: BACK, code_verifier: verifier };
    assert.equal((await form('/oauth/token', { ...good, ...wrong })).body.error, error, JSON.stringify(wrong));
    assert.equal((await form('/oauth/token', good)).body.error, 'invalid_grant');
  }
});

test('bad requests never send anyone anywhere they should not go', { skip: !live }, async t => {
  const { authorize, register, get } = await open(t), client = await register();
  const place = async (id, more) => { const res = await authorize(id, more); assert.equal(res.status, 303); return res.headers.get('location'); };
  assert.equal(await place('dgc_made.up'), '/oauth/consent?problem=app');
  assert.equal(await place(client.slice(0, -2) + 'xx'), '/oauth/consent?problem=app');
  assert.equal(await place(client, { redirect_uri: 'https://evil.example/cb' }), '/oauth/consent?problem=address');
  assert.equal(await place(client, { redirect_uri: 'undefined' }), '/oauth/consent?problem=address');
  // An app on this computer hears what was wrong. A website is never opened for someone who has not said anything yet.
  const website = await register({ redirect_uris: ['https://app.example/cb'] }), there = { redirect_uri: 'https://app.example/cb' };
  for (const [more, error, problem] of [[{ code_challenge_method: 'plain' }, 'invalid_request', 'pkce'], [{ code_challenge: 'undefined' }, 'invalid_request', 'pkce'], [{ response_type: 'token' }, 'unsupported_response_type', 'type'], [{ resource: 'https://elsewhere.example/mcp' }, 'invalid_target', 'resource'], [{ state: 's'.repeat(2001) }, 'invalid_request', 'state']]) {
    const back = new URL(await place(client, more));
    assert.deepEqual([back.origin + back.pathname, back.searchParams.get('error'), back.searchParams.get('state'), back.searchParams.get('iss')], [BACK, error, more.state || 'st-1', 'https://digivated.com']);
    assert.equal(await place(website, { ...there, ...more }), '/oauth/consent?problem=' + problem);
  }
  assert.match(await place(website, there), /^\/oauth\/consent\?request=/);
  assert.match(await place(client, { redirect_uri: 'http://localhost:60000/callback' }), /^\/oauth\/consent\?request=/);
  assert.equal((await get('/api/ai-apps?request=' + 'x'.repeat(32))).status, 410);
});

test('registering keeps nothing and refuses unsafe apps', { skip: !live }, async t => {
  const { app, json } = await open(t), before = (await app.redis(['KEYS', '*'])).length;
  const made = await json('/oauth/register', { client_name: '  My\u0000 App\n', redirect_uris: ['https://app.example/cb', 'cursor://anysphere.cursor-mcp/oauth/callback'], token_endpoint_auth_method: 'client_secret_post' });
  assert.equal(made.status, 201);
  assert.deepEqual([made.body.client_name, made.body.token_endpoint_auth_method, made.body.client_secret], ['My App', 'none', undefined]);
  assert.equal((await app.redis(['KEYS', '*'])).length, before + 1, 'only the signing secret was made');
  for (const bad of [{ redirect_uris: ['http://example.com/cb'] }, { redirect_uris: ['javascript:alert(1)'] }, { redirect_uris: ['ms-msdt:/id'] }, { redirect_uris: ['intent://scan/'] }, { redirect_uris: [] }, {}, { redirect_uris: Array(40).fill('https://app.example/cb') }]) assert.deepEqual([(await json('/oauth/register', bad)).status, (await json('/oauth/register', bad)).body.error], [400, 'invalid_redirect_uri']);
  assert.equal((await json('/oauth/register', '{broken')).status, 400);
});

test('an app that is an address is read from its own document', { skip: !live }, async t => {
  let reads = 0, document = { client_id: CLAUDE, client_name: 'Claude Code', redirect_uris: ['http://localhost/callback'] };
  const { app, authorize, signIn, get } = await open(t, { readClient: async url => { reads++; assert.equal(url, CLAUDE); if (!document) throw new Error('down'); return document; } });
  const asked = await authorize(CLAUDE, { redirect_uri: 'http://localhost:3118/callback' }), request = new URL(asked.headers.get('location'), app.url).searchParams.get('request');
  const shown = await (await get('/api/ai-apps?request=' + request)).json();
  assert.deepEqual([shown.app, shown.host, shown.returns_to, shown.local], ['Claude Code', 'claude.ai', 'localhost', true]);
  await authorize(CLAUDE, { redirect_uri: 'http://localhost:9000/callback' });
  assert.equal(reads, 1, 'the document is kept for an hour');
  assert.equal((await signIn({ client: CLAUDE, more: { redirect_uri: 'http://localhost:5511/callback' } })).tokens.status, 200);
  document = { client_id: 'https://someone.example/else', redirect_uris: ['http://localhost/callback'] };
  await app.redis(['DEL', ...(await app.redis(['KEYS', 'digivated:ai:client:*']))]);
  assert.equal((await authorize(CLAUDE)).headers.get('location'), '/oauth/consent?problem=app', 'a document about another app does not count');
  document = null;
  assert.equal((await authorize(CLAUDE)).headers.get('location'), '/oauth/consent?problem=app');
  for (const bad of ['https://claude.ai/', 'http://claude.ai/x', 'https://claude.ai/x#y', 'https://u:p@claude.ai/x']) assert.equal((await authorize(bad)).headers.get('location'), '/oauth/consent?problem=app');
});

test('refreshing gives a new pair, allows a retry, and catches a stolen token', { skip: !live }, async t => {
  const { signIn, refresh, call, clock, register } = await open(t), { tokens, client } = await signIn();
  clock.now += 3_700_000;
  assert.equal((await call(tokens.body.access_token)).status, 401, 'an hour later the first token has ended');
  const second = await refresh(tokens.body.refresh_token, client);
  assert.equal(second.status, 200);
  assert.notEqual(second.body.refresh_token, tokens.body.refresh_token);
  assert.equal((await call(second.body.access_token)).status, 200);
  clock.now += 20_000;
  assert.equal((await refresh(tokens.body.refresh_token, client)).status, 200, 'the same token within a minute is a retry');
  assert.equal((await refresh(second.body.refresh_token, await register({ client_name: 'Other' }))).body.error, 'invalid_grant');
  const third = await refresh(second.body.refresh_token, client);
  clock.now += 120_000;
  assert.equal((await refresh(tokens.body.refresh_token, client)).body.error, 'invalid_grant');
  assert.equal((await call(third.body.access_token)).status, 401, 'using an old token later ends the connection for everyone');
  assert.equal((await refresh(third.body.refresh_token, client)).body.error, 'invalid_grant');
});

test('a removed account cannot be refreshed, and an outage signs nobody out', { skip: !live }, async t => {
  let down = false;
  const known = new Set([maker(1)]);
  const { signIn, refresh, call, app } = await open(t, { account: async id => { if (down) throw Object.assign(new Error('down'), { status: 503 }); if (!known.has(id)) throw Object.assign(new Error('gone'), { status: 401 }); return { id, email: 'ada@example.com' }; } });
  const { tokens, client } = await signIn();
  down = true;
  assert.equal((await refresh(tokens.body.refresh_token, client)).status, 503);
  down = false;
  const next = await refresh(tokens.body.refresh_token, client);
  assert.equal(next.status, 200);
  known.clear();
  assert.equal((await refresh(next.body.refresh_token, client)).body.error, 'invalid_grant');
  assert.equal((await call(next.body.access_token)).status, 401);
  assert.deepEqual(await app.redis(['SMEMBERS', 'digivated:ai:grants:' + maker(1)]), []);
});

test('a token for the API does not open the tools, and the other way round', { skip: !live }, async t => {
  const { signIn, call, app } = await open(t), { tokens } = await signIn({ more: { resource: RESOURCES.api } });
  assert.equal((await call(tokens.body.access_token)).status, 401);
  assert.equal((await checkToken(app.redis, tokens.body.access_token, RESOURCES.api)).user.id, maker(1));
  assert.equal(await checkToken(app.redis, tokens.body.access_token, RESOURCES.mcp), null);
  assert.equal(await checkToken(app.redis, tokens.body.refresh_token, RESOURCES.api), null, 'a refresh token is not an access token');
});

test('keys: shown once, limited, checked every day and removed at once', { skip: !live }, async t => {
  const known = new Set([maker(1)]);
  const { site, call, clock, app } = await open(t, { account: async id => { if (!known.has(id)) throw Object.assign(new Error('gone'), { status: 401 }); return { id, email: 'ada@example.com' }; } });
  const made = await site({ action: 'key', name: 'My script', scopes: ['products:write', 'made:up'] });
  assert.deepEqual(made.body.created.scopes, ['account:read', 'products:write']);
  assert.ok(!JSON.stringify(made.body.connections).includes(made.body.created.key));
  assert.equal((await call(made.body.created.key)).status, 200);
  assert.equal((await checkToken(app.redis, made.body.created.key, RESOURCES.api, { account: async () => ({}) })).scopes.length, 2, 'a key works for the API too');
  assert.equal((await site({ action: 'key', name: ' ' })).status, 400);
  for (let n = 1; n < 10; n++) assert.equal((await site({ action: 'key', name: 'Key ' + n })).status, 200);
  assert.equal((await site({ action: 'key', name: 'One more' })).status, 409);
  clock.now += 90_000_000;
  assert.equal((await call(made.body.created.key)).status, 200);
  clock.now += 90_000_000;
  known.clear();
  assert.equal((await call(made.body.created.key)).status, 401);
});

test('only the maker on digivated.com can say yes', { skip: !live }, async t => {
  const { app, authorize, register, site, get } = await open(t), client = await register();
  const ask = async () => new URL((await authorize(client)).headers.get('location'), app.url).searchParams.get('request');
  const request = await ask();
  assert.equal((await site({ action: 'answer', request, allow: true }, maker(1), { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await site({ action: 'answer', request, allow: true }, maker(1), { Authorization: '' })).status, 401);
  const shown = await (await get('/api/ai-apps?request=' + request)).json();
  assert.ok(!JSON.stringify(shown).includes('example.com'), 'the request says nothing about anyone');
  const refused = (await site({ action: 'answer', request, allow: false })).body.redirect, no = new URL(refused);
  assert.deepEqual([no.searchParams.get('error'), no.searchParams.get('code'), no.searchParams.get('error_description')], ['access_denied', null, 'The sign-in was cancelled.']);
  assert.ok(!refused.includes('+'), 'some apps would show a plus sign between the words');
  assert.equal((await site({ action: 'answer', request, allow: true })).status, 410, 'a request is answered once');
  assert.equal((await get('/api/ai-apps')).status, 401);
});

test('an app can end its own connection', { skip: !live }, async t => {
  const { signIn, call, form } = await open(t), { tokens } = await signIn();
  assert.equal((await form('/oauth/revoke', { token: 'dga_nothing' })).status, 200);
  assert.equal((await call(tokens.body.access_token)).status, 200);
  assert.equal((await form('/oauth/revoke', { token: tokens.body.refresh_token })).status, 200);
  assert.equal((await call(tokens.body.access_token)).status, 401);
});

test('the address explains itself to browsers and refuses what it cannot serve', { skip: !live }, async t => {
  const { app, get, json } = await open(t);
  const page = await get('/mcp', { Accept: 'text/html,application/xhtml+xml' });
  assert.deepEqual([page.status, page.headers.get('location'), page.headers.get('vary')], [307, '/developers/mcp', 'Accept']);
  const stream = await get('/mcp', { Accept: 'text/event-stream' });
  assert.deepEqual([stream.status, stream.headers.get('allow')], [405, 'POST, OPTIONS']);
  const preflight = await fetch(app.url + '/mcp', { method: 'OPTIONS', headers: { Origin: 'https://app.example', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization, x-custom' } });
  assert.deepEqual([preflight.status, preflight.headers.get('access-control-allow-origin'), preflight.headers.get('access-control-allow-headers')], [204, '*', 'authorization, x-custom']);
  assert.equal((await json('/mcp', '{broken')).body.error.code, -32700);
  assert.equal((await json('/mcp', '"text"')).status, 400);
  assert.equal((await json('/mcp', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: { pad: 'x'.repeat(1_100_000) } }))).status, 413);
  const ok = await json('/mcp', { jsonrpc: '2.0', id: 7, method: 'tools/list' }, { Accept: 'application/json' });
  assert.deepEqual([ok.status, ok.headers.get('content-type'), ok.body.id], [200, 'application/json', 7]);
  assert.match(ok.headers.get('ratelimit'), /^"default";r=\d+;t=\d+$/);
  assert.equal((await json('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, { Authorization: 'Bearer nonsense' })).status, 401);
  assert.equal((await json('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, { Authorization: 'Basic abc' })).status, 401);
});
