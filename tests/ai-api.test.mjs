import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { makeContext } from '../server/mcp/data.mjs';
import { API_VERSION, LIMITS, SANDBOX, TEST_KEY } from '../server/mcp/limits.mjs';
import { ALL_SCOPES, createKey } from '../server/mcp/oauth.mjs';
import { exampleFor, openapi } from '../server/mcp/openapi.mjs';
import { makeRestHandler } from '../server/mcp/rest.mjs';
import { sandbox } from '../server/mcp/sandbox.mjs';
import { GROUPS, runTool, toolByName, TOOLS } from '../server/mcp/tools.mjs';
import { requestFor } from '../src/lib/api-operations.mjs';
import { aiApps, maker } from './helpers/ai-apps.mjs';

const live = !!process.env.DIGIVATED_TEST_REDIS_PORT;
const PAGE = '<!doctype html><html><head><title>Lanternfish: read later, calmly</title><meta name="description" content="Save articles and read them in the evening."><link rel="apple-touch-icon" href="/touch.png"></head><body><h1>Read later, calmly</h1></body></html>';

async function open(t) {
  const asked = [];
  const app = await aiApps({ redisDb: 10, handlers: { '^/api/(?:sandbox/)?v1(?:/|$)': deps => makeRestHandler(deps) }, deps: {
    readSite: async url => ({ html: PAGE, url }), readImage: async () => ({ type: 'image/png', data: (await sharp({ create: { width: 600, height: 600, channels: 4, background: '#2258dc' } }).png().toBuffer()).toString('base64') }),
    launch: { store: async () => 'https://cglkjclolglwizwepvmy.supabase.co/storage/v1/object/public/logos/new.webp', notify: async () => {} },
    checkBadge: async () => false, payments: { key: 'sk_test_fixture', live: false },
    stripe: async (_config, path, { form, idempotency } = {}) => { asked.push({ path, form, idempotency }); return { id: 'cs_test_' + asked.length, object: 'checkout.session', url: 'https://checkout.stripe.com/c/pay/cs_test_' + asked.length, expires_at: Math.floor(Date.now() / 1000) + 86000, status: 'open', livemode: false }; },
  } });
  t.after(() => app.close());
  const ask = async (method, path, { body, key, headers = {}, base = '/api/v1' } = {}) => {
    const response = await fetch(app.url + base + path, { method, redirect: 'manual', headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(key ? { Authorization: 'Bearer ' + key } : {}), ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text && /json/.test(response.headers.get('content-type')) ? JSON.parse(text) : text };
  };
  const keyFor = async (n, scopes = ['products:write', 'community:write']) => (await createKey(app.redis, maker(n), { name: 'Script', scopes })).key;
  return { app, asked, ask, keyFor };
}
const wrong = (answer, status, code, words) => {
  assert.equal(answer.status, status, JSON.stringify(answer.body));
  assert.deepEqual(Object.keys(answer.body), ['error']);
  assert.equal(answer.body.error.code, code);
  assert.match(answer.body.error.message + ' ' + (answer.body.error.hint || ''), words);
  assert.equal(answer.body.error.documentation_url, 'https://digivated.com/developers/api#errors');
};

test('the public API answers without a key, in plain JSON', { skip: !live }, async t => {
  const { app, ask } = await open(t);
  await app.sql(`INSERT INTO daily_snapshots(snapshot_date,rankings) VALUES (current_date - 1, '[{"slug":"orbit","name":"Orbit","points":12,"clicks":3}]')`);
  const index = await ask('GET', '');
  assert.equal(index.body.endpoints.length, TOOLS.length);
  const list = await ask('GET', '/products?sort=points&limit=2');
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.products.map(item => item.slug), ['tidepool', 'orbit']);
  assert.match(list.headers.get('content-type'), /^application\/json/);
  assert.equal(list.headers.get('access-control-allow-origin'), '*');
  assert.equal(list.headers.get('api-version'), API_VERSION);
  assert.equal(list.headers.get('x-robots-tag'), 'noindex');
  assert.match(list.headers.get('cache-control'), /^public,.*s-maxage/);
  assert.match(list.headers.get('ratelimit-policy'), new RegExp(`;q=${LIMITS.visitor};w=60$`));
  assert.match(list.headers.get('ratelimit'), /^"default";r=\d+;t=\d+$/);
  // The next page is one step away, as a value and as a link.
  const next = /<https:\/\/digivated\.com\/api\/v1(\/products\?[^>]+)>; rel="next"/.exec(list.headers.get('link'))[1], more = await ask('GET', next);
  assert.doesNotMatch(next, /route=/);
  assert.ok(!more.body.products.some(item => ['tidepool', 'orbit'].includes(item.slug)));
  assert.equal(more.body.next_cursor, null);
  assert.equal(more.headers.get('link'), null);
  assert.equal((await ask('GET', '/products/orbit')).body.name, 'Orbit');
  assert.equal((await ask('GET', '/leaderboard?board=all_time')).body.products[0].slug, 'tidepool');
  assert.equal((await ask('GET', '/climb?product=paperlane&target_rank=1')).body.held_by.slug, 'tidepool');
  assert.equal((await ask('GET', '/search?query=calendar')).body.results[0].id, 'product:orbit');
  assert.equal((await ask('GET', '/items/' + encodeURIComponent('product:orbit'))).body.url, 'https://digivated.com/p/orbit');
  assert.match((await ask('GET', '/products/orbit/badge?theme=dark')).body.html, /<a /);
  for (const path of ['/activity', '/launch-options', '/daily-results', '/threads', '/news']) assert.equal((await ask('GET', path)).status, 200, path);
  assert.equal((await ask('GET', '/daily-results')).body.products[0].slug, 'orbit');
  const head = await ask('HEAD', '/products');
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
  const spec = await ask('GET', '/openapi.json');
  assert.equal(spec.headers.get('location'), '/openapi.json');
  const preflight = await ask('OPTIONS', '/me/products', { headers: { 'Access-Control-Request-Headers': 'authorization, idempotency-key' } });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-methods'), /GET.*POST/);
});

test('a wrong request says what is wrong and what to try next', { skip: !live }, async t => {
  const { app, ask, keyFor } = await open(t), key = await keyFor(1);
  wrong(await ask('GET', '/nothing/here'), 404, 'not_found', /nothing at this address/);
  wrong(await ask('GET', '/products/orbti'), 404, 'not_found', /orbit/i);
  wrong(await ask('GET', '/products?sort=best'), 400, 'invalid_request', /sort/);
  wrong(await ask('GET', '/products?limit=500'), 400, 'invalid_request', /limit/);
  wrong(await ask('GET', '/products?color=blue'), 400, 'unknown_field', /color.*query, category, sort/);
  wrong(await ask('GET', '/products/%E0%A4%A'), 400, 'invalid_request', /encoded/);
  const method = await ask('DELETE', '/products');
  wrong(method, 405, 'method_not_allowed', /GET/);
  assert.equal(method.headers.get('allow'), 'GET, OPTIONS');
  wrong(await ask('POST', '/me/products', { key, body: '{"name":' }), 400, 'invalid_request', /not valid JSON/);
  wrong(await ask('POST', '/me/products', { key, body: '["Orbit"]' }), 400, 'invalid_request', /one JSON object/);
  wrong(await ask('PATCH', '/me/products/orbit', { key, body: { product: 'paperlane' } }), 400, 'unknown_field', /product/);
  // Nobody can act without signing in, or do more than the key allows.
  const stranger = await ask('GET', '/me');
  wrong(stranger, 401, 'sign_in_required', /Sign in/);
  assert.match(stranger.headers.get('www-authenticate'), /^Bearer .*resource_metadata="https:\/\/digivated\.com\/\.well-known\/oauth-protected-resource\/api\/v1"/);
  wrong(await ask('GET', '/products', { key: 'dgk_' + 'x'.repeat(62) }), 401, 'sign_in_required', /does not work/);
  const small = await ask('PATCH', '/me/products/orbit', { key: await keyFor(1, []), body: { tagline: 'Hello there' } });
  wrong(small, 403, 'missing_permission', /not given permission/);
  assert.match(small.headers.get('www-authenticate'), /error="insufficient_scope".*products:write/);
  wrong(await ask('PATCH', '/me/products/tidepool', { key, body: { tagline: 'Taken over' } }), 404, 'not_found', /not one of this maker/);
  assert.ok(!(await app.sql("SELECT tagline FROM listings WHERE slug='tidepool'"))[0].tagline.includes('Taken'));
});

test('a key works for its owner, and nothing private is shared with a cache', { skip: !live }, async t => {
  const { ask, keyFor } = await open(t), key = await keyFor(1);
  const me = await ask('GET', '/me', { key });
  assert.match(me.body.id, /^prf_/);
  assert.equal(me.headers.get('cache-control'), 'no-store');
  assert.match(me.headers.get('ratelimit-policy'), new RegExp(`;q=${LIMITS.maker};`));
  const mine = (await ask('GET', '/me/products', { key })).body.products.map(item => item.slug), theirs = (await ask('GET', '/me/products', { key: await keyFor(2) })).body.products.map(item => item.slug);
  assert.ok(mine.length && theirs.length && !mine.some(slug => theirs.includes(slug)));
  assert.equal((await ask('GET', '/me/account', { key })).status, 200);
  assert.equal((await ask('GET', '/me/stats?days=7&product=orbit', { key })).body.visits.by_day.length, 7);
  wrong(await ask('GET', '/me/stats', { key }), 400, 'invalid_request', /Say which one: .*orbit/);
  assert.equal((await ask('GET', '/me/notifications?unread_only=true', { key })).status, 200);
});

test('launching through the API: look first, launch once, and never charge', { skip: !live }, async t => {
  const { app, asked, ask, keyFor } = await open(t), key = await keyFor(4);
  const body = { name: 'Lanternfish', website: 'https://lanternfish.example', tagline: 'Read later, calmly', category: 'productivity', plan: 'free' };
  const before = (await app.sql('SELECT count(*)::int AS n FROM listings'))[0].n, count = async () => (await app.sql('SELECT count(*)::int AS n FROM listings'))[0].n;
  const preview = await ask('POST', '/me/products', { key, body: { ...body, preview: true } });
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.status, 'preview');
  assert.equal(await count(), before);
  const once = { 'Idempotency-Key': 'launch-1' };
  const [first, twin] = await Promise.all([ask('POST', '/me/products', { key, body, headers: once }), ask('POST', '/me/products', { key, body, headers: once })]);
  const done = first.status === 201 ? first : twin, other = done === first ? twin : first;
  assert.equal(done.status, 201, JSON.stringify([first.body, twin.body]));
  assert.ok(other.status === 409 || other.headers.get('idempotency-replayed') === 'true');
  const again = await ask('POST', '/me/products', { key, body, headers: once });
  assert.equal(again.status, 201);
  assert.equal(again.headers.get('idempotency-replayed'), 'true');
  assert.deepEqual(again.body, done.body);
  assert.equal(await count(), before + 1);
  wrong(await ask('POST', '/me/products', { key, body: { ...body, name: 'Other' }, headers: once }), 422, 'idempotency_key_reused', /new key/);
  // The same words from someone else are someone else's request.
  assert.notEqual((await ask('POST', '/me/products', { key: await keyFor(5), body: { ...body, website: 'https://emberline.example', preview: true }, headers: once })).headers.get('idempotency-replayed'), 'true');
  wrong(await ask('POST', '/me/products', { key, body: { ...body, preview: true }, headers: { 'Idempotency-Key': 'x'.repeat(256) } }), 400, 'invalid_request', /255/);
  const paid = await ask('POST', '/me/checkouts', { key: await keyFor(1), body: { item: 'boost', product: 'orbit', points: 20 }, headers: { 'Idempotency-Key': 'boost-1' } });
  assert.equal(paid.status, 201, JSON.stringify(paid.body));
  assert.match(paid.body.url, /^https:\/\/checkout\.stripe\.com\//);
  assert.equal(asked.filter(call => call.path === '/checkout/sessions').length, 1);
  assert.ok(asked.every(call => /^\/checkout\/sessions/.test(call.path)), 'only a payment link is made');
});

/** Test mode straight from the code, where anything it should not touch says so. */
function pretend() {
  const never = what => new Proxy(() => {}, { get: () => { throw new Error('Test mode used ' + what); }, apply: () => { throw new Error('Test mode used ' + what); } });
  const ctx = makeContext({ user: { id: 'test', test: true }, scopes: ALL_SCOPES, db: never('the database'), redis: never('Redis'), account: never('an account'), readSite: never('a website'), stripe: never('Stripe'), env: {} });
  return (name, args = exampleFor(name)) => runTool(ctx, toolByName.get(name), args);
}

test('in test mode every tool that needs a sign-in answers, and touches nothing', async t => {
  t.mock.method(globalThis, 'fetch', () => { throw new Error('Test mode used the network'); });
  const run = pretend(), scoped = TOOLS.filter(tool => tool.scope).map(tool => tool.name);
  assert.deepEqual(Object.keys(sandbox).sort(), scoped.toSorted());
  for (const name of scoped) assert.doesNotMatch(JSON.stringify(await run(name)), /undefined|NaN|stripe\.com/, name);
  // The made-up numbers agree with each other wherever they are shown.
  const [mine] = (await run('list_my_products')).products, all = await run('get_my_stats', { days: 28 }), week = await run('get_my_stats', { days: 7 });
  assert.deepEqual([all.visits.total, all.points.gained, all.now.rank], [mine.clicks_to_website, mine.points, mine.rank]);
  assert.equal(all.points.by_source.find(item => item.source === 'upvotes').points, mine.upvotes);
  assert.equal(week.visits.by_day.length, 7);
  assert.equal(all.visits.total, all.visits.by_day.reduce((sum, day) => sum + day.visits, 0));
  assert.equal(week.points.gained + week.points.previous_gained, all.points.gained);
  assert.equal((await run('get_my_account')).unread_notifications, (await run('list_my_notifications', { unread_only: true })).notifications.length);
});

test('test mode has the checks and errors of the real thing', async () => {
  const run = pretend(), app = { name: 'My Next App', website: 'https://example.org', tagline: 'Find any note in two words', category: 'productivity' };
  const no = (name, args, status, words) => assert.rejects(run(name, args), error => { assert.equal(error.status, status, error.message); assert.match(`${error.message} ${error.hint}`, words); return true; }, name);
  await no('launch_product', { ...app, website: 'https://example.com' }, 409, /already live/);
  await no('launch_product', { ...app, website: 'https://nothing.invalid' }, 422, /could not be read/);
  await no('launch_product', { ...app, website: 'http://example.org' }, 400, /HTTPS/);
  await no('launch_product', { ...app, logo_url: 'a picture' }, 422, /logo/);
  await no('launch_product', { ...app, tagline: undefined }, 400, /tagline is missing/);
  await no('read_website', { url: 'nothing.invalid' }, 422, /could not be read/);
  await no('update_product', { product: 'orbit', tagline: 'Mine now' }, 404, /not one of this maker’s products.*example-app/);
  await no('update_product', { product: 'example-app' }, 400, /Say what to change/);
  await no('create_checkout', { item: 'boost' }, 400, /how many points/);
  await no('update_my_profile', {}, 400, /Say what to change/);
  await no('start_thread', { forum: 'feedback', title: 'Is this clear?', body: 'Short' }, 400, /between 10 and 4000/);
  await no('reply_to_thread', { thread: 'Not a thread!', text: 'Hello there' }, 404, /does not exist/);
  // What a program sends comes back, so it can follow a whole launch.
  const queued = await run('launch_product', app), paid = await run('launch_product', { ...app, plan: 'instant' });
  assert.deepEqual([queued.status, queued.product.slug, queued.checkout], ['in_queue', 'my-next-app', null]);
  assert.ok(queued.goes_live_on > new Date().toISOString().slice(0, 10));
  assert.deepEqual([paid.status, paid.checkout.price_usd, paid.checkout.url], ['waiting_for_payment', 1, 'https://digivated.com/developers/api#sandbox']);
  assert.deepEqual((await run('update_product', { tagline: 'A new line' })).product.tagline, 'A new line');
  assert.deepEqual([(await run('verify_badge')).points_added, (await run('verify_badge', { page_url: 'https://example.com/no-badge' })).found], [30, false]);
  assert.equal((await run('update_my_profile', { bio: 'New words' })).bio, 'New words');
  assert.equal((await run('start_thread')).title, exampleFor('start_thread').title);
});

test('the test key works for everyone over the API, says so, and saves nothing', { skip: !live }, async t => {
  const { app, asked, ask, keyFor } = await open(t), key = TEST_KEY;
  t.after(() => { delete process.env.VERCEL; });
  const state = async () => ({ listings: await app.sql('SELECT * FROM listings ORDER BY id'), threads: await app.redis(['ZRANGE', 'digivated:threads:all', 0, -1]), kept: (await app.redis(['KEYS', '*'])).sort() }), before = await state();
  for (const tool of TOOLS.filter(row => row.scope)) {
    const { method, path, query, body } = requestFor(tool.name), answer = await ask(method, path + (query ? '?' + new URLSearchParams(query) : ''), { key, body });
    assert.ok(answer.status >= 200 && answer.status < 300, tool.name + JSON.stringify(answer.body));
    assert.equal(answer.headers.get('test-mode'), 'true', tool.name);
    assert.equal(answer.headers.get('cache-control'), 'no-store');
  }
  assert.deepEqual(await state(), before);
  assert.deepEqual(asked, []);
  const refused = await ask('PATCH', '/me/products/orbit', { key, body: { tagline: 'Mine now' } });
  wrong(refused, 404, 'not_found', /example-app/);
  assert.equal(refused.headers.get('test-mode'), 'true');
  // What is public stays real, and it is not marked.
  const board = await ask('GET', '/leaderboard?board=all_time', { key });
  assert.equal(board.body.products[0].slug, 'tidepool');
  assert.equal(board.headers.get('test-mode'), null);
  assert.equal((await ask('GET', '/me/products', { key: await keyFor(1) })).headers.get('test-mode'), null);
  wrong(await ask('GET', '/me/products', { key: TEST_KEY + '2' }), 401, 'sign_in_required', /does not work/);
  // Everyone shares the key, so its room and its retries belong to each caller.
  process.env.VERCEL = '1';
  const send = (from, tagline) => ask('PATCH', '/me/products/example-app', { key, body: { tagline }, headers: { 'Idempotency-Key': 'same', 'x-real-ip': from } });
  const [first, again, other] = [await send('192.0.2.1', 'One line'), await send('192.0.2.1', 'One line'), await send('192.0.2.2', 'Another line')];
  assert.equal(first.status, 200);
  assert.equal(again.headers.get('idempotency-replayed'), 'true');
  assert.deepEqual([other.body.product.tagline, other.headers.get('idempotency-replayed')], ['Another line', null]);
  assert.match(first.headers.get('ratelimit-policy'), new RegExp(`;q=${LIMITS.visitor};`));
});

test('the sandbox address does the same without a key, whatever key is sent', { skip: !live }, async t => {
  const { app, asked, ask, keyFor } = await open(t), base = new URL(SANDBOX.api).pathname, state = () => app.sql('SELECT * FROM listings ORDER BY id'), before = await state();
  for (const key of [undefined, await keyFor(1), 'nonsense']) {
    for (const tool of TOOLS.filter(row => row.scope)) {
      const { method, path, query, body } = requestFor(tool.name), answer = await ask(method, path + (query ? '?' + new URLSearchParams(query) : ''), { key, body, base });
      assert.ok(answer.status >= 200 && answer.status < 300, tool.name + JSON.stringify(answer.body));
      assert.equal(answer.headers.get('test-mode'), 'true', tool.name);
    }
    // Their own product is not there, so a key sent by mistake changes nothing.
    wrong(await ask('PATCH', '/me/products/orbit', { key, body: { tagline: 'Mine now' }, base }), 404, 'not_found', /example-app/);
  }
  assert.deepEqual(await state(), before);
  assert.deepEqual(asked, []);
  // What is public is live, pages lead on inside the sandbox, and its index lists its own addresses.
  const list = await ask('GET', '/products?sort=points&limit=2', { base });
  assert.deepEqual([list.body.products.map(item => item.slug), list.headers.get('test-mode')], [['tidepool', 'orbit'], null]);
  assert.match(list.headers.get('link'), /^<https:\/\/digivated\.com\/api\/sandbox\/v1\/products\?/);
  const [index, live] = [(await ask('GET', '', { base })).body, (await ask('GET', '')).body];
  assert.equal(live.sandbox_url, SANDBOX.api);
  assert.ok(index.endpoints.length === TOOLS.length && index.endpoints.every(row => row.url.startsWith(SANDBOX.api + '/')) && live.endpoints.every(row => row.url.startsWith('https://digivated.com/api/v1/')));
  wrong(await ask('GET', '/nowhere', { base }), 404, 'not_found', /api\/sandbox\/v1\.$/);
});

test('the description of the API covers every tool and can be followed by a program', () => {
  const spec = openapi(), names = [], known = name => name.split('/').slice(1).reduce((at, part) => at?.[part], spec);
  assert.equal(spec.openapi, '3.1.0');
  // Programs use the first server, so the real one stays first.
  assert.deepEqual(spec.servers.map(server => server.url), ['https://digivated.com/api/v1', SANDBOX.api]);
  assert.deepEqual(GROUPS.flatMap(group => group.tools).sort(), TOOLS.map(tool => tool.name).sort());
  for (const [path, methods] of Object.entries(spec.paths)) for (const [method, call] of Object.entries(methods)) {
    names.push(call.operationId);
    const tool = TOOLS.find(row => row.name === call.operationId);
    assert.deepEqual([method.toUpperCase(), path], tool.rest);
    assert.ok(call.summary && call.description.length >= 60, call.operationId);
    const fields = (call.parameters || []).map(field => field.$ref ? known(field.$ref) : field);
    assert.ok(fields.every(field => field.description && field.schema.type), call.operationId);
    for (const field of path.matchAll(/\{(\w+)\}/g)) assert.ok(fields.some(row => row.in === 'path' && row.name === field[1] && row.required), path);
    if (method !== 'get') assert.ok(fields.some(field => field.name === 'Idempotency-Key'), call.operationId);
    assert.deepEqual(call.security, tool.scope ? [{ oauth: [tool.scope] }, { personalKey: [] }] : []);
    const good = Object.entries(call.responses).filter(([status]) => status.startsWith('2'));
    assert.ok(good.length && good.every(([, answer]) => answer.content['application/json'].schema.type === 'object' || answer.content['application/json'].schema.$ref), call.operationId);
    for (const status of ['400', '429', '503', ...(tool.scope ? ['401', '403'] : [])]) assert.ok(known(call.responses[status].$ref).content['application/json'].schema.$ref, `${call.operationId} ${status}`);
    assert.ok(tool.input.safeParse(exampleFor(tool.name)).success || !Object.keys(exampleFor(tool.name)).length, call.operationId + ' has a working example');
  }
  assert.equal(new Set(names).size, TOOLS.length);
  for (const [, name] of JSON.stringify(spec).matchAll(/"\$ref":"(#[^"]+)"/g)) assert.ok(known(name), name);
  assert.ok(!/[•·]|dgk_[\w-]{20}/.test(JSON.stringify(spec)));
});
