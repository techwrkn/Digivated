import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { TEST_KEY } from '../server/mcp/limits.mjs';
import { createKey } from '../server/mcp/oauth.mjs';
import { exampleFor } from '../server/mcp/openapi.mjs';
import { MADE_UP } from '../server/mcp/sandbox.mjs';
import { TOOLS } from '../server/mcp/tools.mjs';
import { LAUNCH_LINK } from '../src/lib/launch-link.mjs';
import { aiApps, maker } from './helpers/ai-apps.mjs';

const live = !!process.env.DIGIVATED_TEST_REDIS_PORT;
const png = async () => ({ type: 'image/png', data: (await sharp({ create: { width: 900, height: 900, channels: 4, background: '#2258dc' } }).png().toBuffer()).toString('base64') });
const PAGE = `<!doctype html><html><head><title>Lanternfish: read later, calmly</title><meta name="description" content="Save articles and read them in the evening."><meta property="og:site_name" content="Lanternfish"><link rel="apple-touch-icon" href="/touch.png"></head><body><h1>Read later, calmly</h1><p>Lanternfish saves articles and sends you one each evening.</p><a href="/pricing">Pricing</a></body></html>`;

async function open(t) {
  const asked = [];
  const app = await aiApps({ redisDb: 11, deps: {
    readSite: async url => ({ html: PAGE, url }), readImage: async url => { asked.push(url); return png(); },
    launch: { store: async (_db, image) => { assert.ok(image.bytes.length < 300_000); return 'https://cglkjclolglwizwepvmy.supabase.co/storage/v1/object/public/logos/new.' + image.ext; }, notify: async () => {} },
    checkBadge: async url => url.includes('/with-badge'),
    payments: { key: 'sk_test_fixture', live: false },
    stripe: async (_config, path, { form, idempotency } = {}) => { asked.push({ path, form, idempotency }); return { id: 'cs_test_' + asked.length, object: 'checkout.session', url: 'https://checkout.stripe.com/c/pay/cs_test_' + asked.length, expires_at: Math.floor(Date.now() / 1000) + 86000, status: 'open', livemode: false }; },
  } });
  t.after(() => app.close());
  const connect = async (user, scopes = ['products:write', 'community:write'], options = { versionNegotiation: { mode: 'auto' } }, path = '/mcp') => {
    const headers = user ? { Authorization: 'Bearer ' + (user === TEST_KEY ? user : (await createKey(app.redis, user, { name: 'Test key', scopes })).key) } : {};
    const client = new Client({ name: 'test', version: '1.0.0' }, options);
    await client.connect(new StreamableHTTPClientTransport(new URL(app.url + path), { requestInit: { headers } }));
    t.after(() => client.close());
    const call = (name, args = {}) => client.callTool({ name, arguments: args });
    const ok = async (name, args) => { const answer = await call(name, args); assert.ok(!answer.isError, name + ': ' + answer.content[0].text); assert.deepEqual(JSON.parse(answer.content[0].text), answer.structuredContent); return answer.structuredContent; };
    const no = async (name, args, words) => { const answer = await call(name, args); assert.equal(answer.isError, true, name + ' should not have worked'); assert.equal(answer.structuredContent, undefined); assert.match(answer.content[0].text, words); return answer; };
    return { client, call, ok, no };
  };
  return { app, asked, connect };
}

test('every tool says plainly what it does, what it needs and what it changes', () => {
  assert.equal(new Set(TOOLS.map(tool => tool.name)).size, TOOLS.length);
  for (const tool of TOOLS) {
    assert.match(tool.name, /^[a-z]+(?:_[a-z]+)*$/);
    assert.ok(tool.title.length <= 40 && tool.description.length >= 60 && tool.description.length <= 460, `${tool.name}: ${tool.description.length}`);
    for (const hint of ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint']) assert.equal(typeof tool.hints[hint], 'boolean', `${tool.name} ${hint}`);
    if (!tool.hints.readOnlyHint) assert.match(tool.scope, /:write$/, tool.name + ' changes something, so it needs its own permission');
    assert.ok(!/[•·]/.test(tool.description));
  }
});

test('anyone can look around: products, the board, search, threads and help', { skip: !live }, async t => {
  const { app, connect } = await open(t), { client, ok, no } = await connect(null);
  await app.sql("UPDATE listings SET rating_count=1,rating_avg=4 WHERE slug='tidepool'");
  const { tools } = await client.listTools();
  assert.equal(tools.length, TOOLS.length);
  assert.ok(tools.every(tool => tool.inputSchema.type === 'object' && tool.outputSchema && tool.annotations.title));
  const board = await ok('get_leaderboard', { board: 'all_time', limit: 2 });
  assert.deepEqual(board.products.map(item => [item.position, item.slug]), [[1, 'tidepool'], [2, 'orbit']]);
  assert.equal(board.total, 4);
  const next = await ok('get_leaderboard', { board: 'all_time', limit: 2, cursor: board.next_cursor });
  assert.deepEqual(next.products.map(item => item.position), [3, 4]);
  assert.equal(next.next_cursor, null);
  assert.equal((await ok('get_product', { product: 'https://digivated.com/p/orbit' })).name, 'Orbit');
  assert.equal((await ok('get_product', { product: 'Tidepool' })).rating.count, 1);
  assert.match((await no('get_product', { product: 'orbitt calendar' }, /No live product matches/)).content[0].text, /orbit/);
  // Products that are queued, paused or removed are never shown.
  for (const hidden of ['quillbox', 'cobalt-ci', 'marrow']) await no('get_product', { product: hidden }, /No live product/);
  const found = await ok('search', { query: 'calendar for teams' });
  assert.equal(found.results[0].id, 'product:orbit');
  const opened = await ok('fetch', { id: found.results[0].id });
  assert.match(opened.text, /^# Orbit\n/);
  assert.equal(opened.url, 'https://digivated.com/p/orbit');
  assert.equal((await ok('search', { query: 'how much does it cost to launch', type: 'help' })).results[0].type, 'help');
  assert.match((await ok('fetch', { id: 'help:price' })).text, /\$0\.10/);
  assert.match((await ok('fetch', { id: 'thread:what-did-you-ship-this-week' })).text, /What did you ship/);
  await no('fetch', { id: 'nothing' }, /not an id from search/);
  const plan = await ok('plan_climb', { product: 'paperlane', target_rank: 1 });
  assert.equal(plan.held_by.slug, 'tidepool');
  assert.equal(plan.cost_usd, plan.points_needed / 10);
  assert.ok(plan.ways.findIndex(way => way.cost_usd === 0) < plan.ways.findIndex(way => way.cost_usd > 0), 'free ways come first');
  const options = await ok('get_launch_options');
  assert.deepEqual([options.instant.price_usd, options.launch_link.template], [1, LAUNCH_LINK]);
  // Older listings keep their logo as a path on the site, and an app needs the whole address.
  await app.sql("UPDATE listings SET logo_url='/logos/tidepool.png' WHERE slug='tidepool'");
  app.deps.kept.clear();
  assert.equal((await ok('get_product', { product: 'tidepool' })).logo_url, 'https://digivated.com/logos/tidepool.png');
  assert.equal((await ok('get_live_activity')).climbing_today.find(item => item.slug === 'tidepool').logo_url, 'https://digivated.com/logos/tidepool.png');
  // A question goes to the help first, even when a product's name begins with the same word.
  await app.sql("UPDATE listings SET name='Launchry' WHERE slug='paperlane'");
  app.deps.kept.clear();
  assert.match((await ok('search', { query: 'how do I launch' })).results[0].id, /^help:/);
  assert.equal((await ok('search', { query: 'launchry' })).results[0].id, 'product:paperlane');
  // A day's results say how many there were, and link to that day.
  await app.sql(`INSERT INTO daily_snapshots(snapshot_date,rankings) VALUES (current_date - 1, '[{"slug":"tidepool","name":"Tidepool","points":12,"clicks":9},{"slug":"orbit","name":"Orbit","points":7,"clicks":4}]')`);
  const day = await ok('get_daily_results', { limit: 1 });
  assert.deepEqual([day.total, day.products.length, day.page_url], [2, 1, 'https://digivated.com/daily/' + day.date]);
  assert.match((await ok('get_badge', { product: 'orbit', theme: 'dark' })).jsx, /height=\{30\} \/>/);
  // Nothing public carries an email address or an account id.
  const all = JSON.stringify([board, found, opened, await ok('get_live_activity'), await ok('list_products'), await ok('list_threads'), await ok('search', { query: 'ada', type: 'maker' })]);
  assert.ok(!/@example\.com/.test(all));
  assert.ok(!all.includes(maker(1)));
});

test('a maker sees only their own account, products and results', { skip: !live }, async t => {
  const { connect } = await open(t), { ok, no } = await connect(maker(1));
  const me = await ok('whoami');
  assert.deepEqual(Object.keys(me).sort(), ['id', 'name', 'nickname']);
  assert.match(me.id, /^prf_[\w-]{27}$/);
  assert.deepEqual(await ok('whoami'), me);
  assert.equal((await ok('get_my_account')).live_products, 2);
  assert.deepEqual((await ok('list_my_products')).products.map(item => item.slug).sort(), ['orbit', 'paperlane']);
  const stats = await ok('get_my_stats', { product: 'orbit', days: 7 });
  assert.equal(stats.visits.by_day.length, 7);
  assert.equal(stats.visits.total, stats.visits.by_day.reduce((sum, day) => sum + day.visits, 0));
  assert.equal(stats.points.gained, stats.points.by_source.reduce((sum, item) => sum + item.points, 0));
  await no('get_my_stats', {}, /more than one product.*Orbit \(orbit\)/);
  await no('get_my_stats', { product: 'tidepool' }, /not one of this maker’s products/);
  await no('update_product', { product: 'tidepool', tagline: 'Mine now' }, /not one of this maker’s products/);
  await no('verify_badge', { product: 'tidepool' }, /not one of this maker’s products/);
  await no('create_checkout', { item: 'boost', product: 'tidepool', points: 10 }, /not one of this maker’s products/);
  assert.equal(typeof (await ok('list_my_notifications')).unread, 'number');
});

test('the test key and the sandbox address answer as the made-up maker, and every answer says so', { skip: !live }, async t => {
  const { app, asked, connect } = await open(t), state = () => app.sql('SELECT * FROM listings ORDER BY id'), before = await state();
  // At the sandbox address nobody needs a key, and a maker's own key does not reach their account.
  for (const [user, path, options] of [[TEST_KEY, '/mcp', { versionNegotiation: { mode: 'auto' } }], [TEST_KEY, '/mcp', {}], [null, '/mcp/sandbox', { versionNegotiation: { mode: 'auto' } }], [null, '/mcp/sandbox', {}], [maker(1), '/mcp/sandbox', undefined]]) {
    const { client, call } = await connect(user, undefined, options, path), inside = path === '/mcp/sandbox';
    assert.equal(client.getServerVersion().name, inside ? 'digivated-sandbox' : 'digivated');
    assert.equal(/^This is the sandbox/.test(client.getInstructions()), inside);
    for (const tool of TOOLS.filter(row => row.scope)) {
      const answer = await call(tool.name, exampleFor(tool.name));
      assert.ok(!answer.isError, tool.name + ': ' + answer.content[0].text);
      assert.deepEqual(JSON.parse(answer.content[0].text), answer.structuredContent);
      assert.equal(answer.content[1].text, MADE_UP, tool.name);
      assert.equal(answer._meta['digivated/test'], true);
    }
    const refused = await call('update_product', { product: 'orbit', tagline: 'Mine now' });
    assert.equal(refused.isError, true);
    assert.match(refused.content[0].text, /not one of this maker’s products/);
    assert.equal(refused.content.at(-1).text, MADE_UP);
    // What is public stays real, and it is not marked.
    const board = await call('get_leaderboard', { board: 'all_time' });
    assert.equal(board.structuredContent.products[0].slug, 'tidepool');
    assert.ok(board.content.every(part => part.text !== MADE_UP) && !board._meta?.['digivated/test']);
    const { tools } = await client.listTools();
    assert.equal(tools.length, TOOLS.length);
    // An app that reads which tools need a sign-in never offers one in the sandbox.
    assert.deepEqual(tools.filter(tool => tool._meta.securitySchemes[0].type === 'oauth2').map(tool => tool.name), inside ? [] : TOOLS.filter(tool => tool.scope).map(tool => tool.name));
  }
  assert.deepEqual(await state(), before);
  assert.deepEqual(asked, []);
});

test('the sandbox address never asks for a sign-in, and shows people its guide', { skip: !live }, async t => {
  const { app } = await open(t), body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_my_account', arguments: {} } });
  const send = (path, headers = {}) => fetch(app.url + path, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body });
  assert.equal((await send('/mcp')).status, 401);
  for (const [path, headers] of [['/mcp/sandbox'], ['/mcp/sandbox/'], ['/mcp/sandbox?login'], ['/mcp/sandbox', { authorization: 'Bearer nonsense' }], ['/mcp/sandbox', { authorization: 'Basic nonsense' }], ['/mcp/sandbox', { 'user-agent': 'openai-mcp/1.0.0' }]]) {
    const answer = await send(path, headers), said = await answer.json();
    assert.equal(answer.status, 200, path);
    assert.equal(answer.headers.get('www-authenticate'), null);
    assert.equal(said.result.structuredContent.handle, 'example', path);
  }
  const page = await fetch(app.url + '/mcp/sandbox', { redirect: 'manual', headers: { accept: 'text/html' } });
  assert.deepEqual([page.status, page.headers.get('location')], [307, '/developers/api#sandbox']);
  assert.equal((await fetch(app.url + '/mcp/sandbox', { headers: { accept: 'text/event-stream' } })).status, 405);
  // There is no sign-in to find for it either.
  assert.equal((await fetch(app.url + '/.well-known/oauth-protected-resource/mcp/sandbox')).status, 404);
});

test('launching: read the site, preview, submit once, and never twice', { skip: !live }, async t => {
  const { app, connect, asked } = await open(t), { ok, no } = await connect(maker(4));
  const page = await ok('read_website', { url: 'lanternfish.example' });
  assert.equal(page.name, 'Lanternfish');
  assert.deepEqual(page.logo_candidates[0], 'https://lanternfish.example/touch.png');
  const listing = { name: 'Lanternfish', website: 'https://lanternfish.example', tagline: 'Read later, calmly', category: 'productivity', description: 'Saves articles and sends you one each evening.' };
  const count = async () => Number((await app.sql("SELECT count(*) FROM listings WHERE name='Lanternfish'"))[0].count);
  const preview = await ok('launch_product', { ...listing, preview: true });
  assert.equal(preview.status, 'preview');
  assert.match(preview.next_step, /Nothing was submitted/);
  assert.equal(await count(), 0);
  const sent = await ok('launch_product', listing);
  assert.equal(sent.status, 'in_queue');
  assert.match(sent.goes_live_on, /^\d{4}-\d\d-\d\d$/);
  assert.equal(sent.goes_live_on, preview.goes_live_on);
  assert.match(sent.product.logo_url, /new\.png$/);
  assert.equal((await ok('launch_product', listing)).next_step.includes('already in the queue'), true);
  assert.equal(await count(), 1);
  // The instant plan is a payment link for the same listing, and nothing is live before it is paid.
  const instant = await ok('launch_product', { ...listing, plan: 'instant' });
  assert.equal(instant.status, 'in_queue');
  assert.equal(instant.checkout.price_usd, 1);
  assert.match(instant.checkout.url, /^https:\/\/checkout\.stripe\.com\//);
  assert.equal(await count(), 1);
  assert.equal((await app.sql("SELECT is_paid FROM listings WHERE name='Lanternfish'"))[0].is_paid, false);
  const edited = await ok('update_product', { product: 'lanternfish', tagline: 'One good article each evening' });
  assert.deepEqual(edited.changed, ['tagline']);
  assert.equal(edited.product.description, listing.description);
  await no('update_product', { product: 'lanternfish' }, /Say what to change/);
  await no('launch_product', { ...listing, website: 'http://localhost', name: 'Local' }, /./);
  await no('launch_product', { ...listing, name: 'x'.repeat(71) }, /name/);
  assert.ok(asked.length);
});

test('a fourth project needs the $5 plan, and says so before anything is saved', { skip: !live }, async t => {
  const { app, connect } = await open(t), { ok, no } = await connect(maker(3));
  const next = n => ({ name: 'Extra ' + n, website: `https://extra${n}.example`, tagline: 'One more thing', category: 'other' });
  const have = Number((await app.sql("SELECT count(*) FROM listings WHERE user_id=$1 AND status IN ('active','queued')", [maker(3)]))[0].count);
  for (let n = have; n < 3; n++) await ok('launch_product', next(n));
  await no('launch_product', next(9), /costs \$5 once/);
  const paid = await ok('launch_product', { ...next(9), plan: 'instant' });
  assert.equal(paid.status, 'waiting_for_payment');
  assert.equal(paid.checkout.price_usd, 5);
  assert.equal((await ok('list_my_products')).products.find(item => item.name === 'Extra 9').status, 'waiting_for_payment');
});

test('payment links show the real price and never charge', { skip: !live }, async t => {
  const { app, connect, asked } = await open(t), { ok, no } = await connect(maker(1));
  const boost = await ok('create_checkout', { item: 'boost', product: 'orbit', points: 25 });
  assert.deepEqual([boost.price_usd, boost.points, boost.billing], [2.5, 25, 'once']);
  assert.equal((await ok('create_checkout', { item: 'wallet_topup', pack_usd: 5 })).points, 55);
  assert.deepEqual([(await ok('create_checkout', { item: 'sponsor_slot', product: 'orbit', dofollow: true }))].map(item => [item.price_usd, item.billing]), [[5, 'weekly']]);
  assert.equal((await ok('create_checkout', { item: 'always_on_today', product: 'orbit' })).billing, 'monthly');
  await no('create_checkout', { item: 'boost', product: 'orbit' }, /how many points/);
  await no('create_checkout', { item: 'wallet_topup', pack_usd: 3 }, /\$2, \$5 or \$10/);
  assert.ok(asked.filter(item => item.path).every(item => item.path === '/checkout/sessions' || item.path.startsWith('/checkout/sessions')), 'only checkout pages are opened');
  const [{ total }] = await app.sql("SELECT total_points AS total FROM listings WHERE slug='orbit'");
  assert.equal(Number(total), 23);
});

test('the badge is checked on the maker’s own site and adds its points once', { skip: !live }, async t => {
  const { connect } = await open(t), { ok, no } = await connect(maker(1));
  const missing = await ok('verify_badge', { product: 'orbit' });
  assert.deepEqual([missing.found, missing.points_added], [false, 0]);
  const found = await ok('verify_badge', { product: 'orbit', page_url: 'https://example.com/with-badge' });
  assert.deepEqual([found.found, found.points_added], [true, 30]);
  assert.equal((await ok('verify_badge', { product: 'orbit', page_url: 'https://example.com/with-badge' })).points_added, 0);
  await no('verify_badge', { product: 'orbit', page_url: 'https://elsewhere.example/with-badge' }, /your listing’s website/);
});

test('the profile and the community speak as the maker, with their limits', { skip: !live }, async t => {
  const { app, connect } = await open(t), { ok, no } = await connect(maker(1));
  const profile = await ok('update_my_profile', { headline: 'Making calm software', skills: ['Design', 'TypeScript'] });
  assert.equal(profile.headline, 'Making calm software');
  assert.equal(profile.bio, 'Ada builds small tools.');
  const thread = await ok('start_thread', { forum: 'feedback', title: 'Is the week view clear enough?', body: 'I changed how Orbit shows overlapping events.' });
  assert.equal(thread.author, 'Ada Moreno');
  assert.match(thread.page_url, /^https:\/\/digivated\.com\/threads\//);
  const reply = await ok('reply_to_thread', { thread: thread.page_url, text: 'Screenshots are on the product page.' });
  assert.match(reply.page_url, /#comment-/);
  assert.match((await ok('fetch', { id: thread.id })).text, /Screenshots are on the product page/);
  await no('reply_to_thread', { thread: 'no-such-thread', text: 'Hello there' }, /does not exist/);
  assert.equal((await app.redis(['ZSCORE', 'digivated:threads:all', await app.redis(['GET', 'digivated:thread:slug:' + thread.id.slice(7)])])) !== null, true);
});

test('an older app gets the same tools through the older protocol', { skip: !live }, async t => {
  const { connect } = await open(t), { client, ok, no } = await connect(maker(1), ['products:write'], {});
  assert.equal(client.getNegotiatedProtocolVersion(), '2025-11-25');
  assert.equal((await client.listTools()).tools.length, TOOLS.length);
  assert.equal((await ok('list_my_products')).products.length, 2);
  await no('get_product', { product: 'nothing at all' }, /No live product/);
});

test('an app that asks to listen for changes gets an empty yes at once', { skip: !live }, async t => {
  const { app } = await open(t), version = '2026-07-28', field = name => 'io.modelcontextprotocol/' + name;
  for (const path of ['/mcp', '/mcp/docs', '/mcp/sandbox', '/mcp/no-payments']) {
    const answer = await fetch(app.url + path, {
      method: 'POST', signal: AbortSignal.timeout(5000), headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': version, 'mcp-method': 'subscriptions/listen' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'subscriptions/listen', params: { notifications: { toolsListChanged: true, resourceSubscriptions: ['digivated://pricing'] }, _meta: { [field('protocolVersion')]: version, [field('clientCapabilities')]: {} } } }),
    });
    assert.equal(answer.status, 200);
    assert.match(answer.headers.get('content-type'), /^text\/event-stream/);
    const [ack, end, ...more] = (await answer.text()).split('\n\n').filter(Boolean).map(frame => JSON.parse(/^data: (.+)$/m.exec(frame)[1]));
    assert.equal(ack.method, 'notifications/subscriptions/acknowledged');
    assert.deepEqual(ack.params.notifications, {});
    assert.equal(ack.params._meta[field('subscriptionId')], 7);
    assert.deepEqual([end.id, end.result.resultType, more.length], [7, 'complete', 0]);
  }
});

test('a request that is sent wrong gets a clear answer and stays out of the error log', { skip: !live }, async t => {
  const { app } = await open(t), field = name => 'io.modelcontextprotocol/' + name, version = '2026-07-28', logged = t.mock.method(console, 'error', () => {});
  const list = { jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: { [field('protocolVersion')]: version, [field('clientCapabilities')]: {} } } }, right = { 'mcp-protocol-version': version, 'mcp-method': 'tools/list' };
  const send = (body, headers = {}) => fetch(app.url + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify(body) }).then(async answer => [answer.status, (await answer.json()).error?.message]);
  assert.deepEqual(await send(list, right), [200, undefined]);
  for (const [body, headers] of [[list, { ...right, 'mcp-method': 'prompts/list' }], [list, { ...right, 'mcp-protocol-version': '1900-01-01' }], [list, { 'mcp-protocol-version': version }], [{ ...list, params: {} }, right], [[list], right], [[], {}], [{ hello: 1 }, {}],
    [{ ...list, params: { _meta: { [field('protocolVersion')]: '2099-01-01', [field('clientCapabilities')]: {} } } }, { ...right, 'mcp-protocol-version': '2099-01-01' }]]) {
    const [status, message] = await send(body, headers);
    assert.equal(status, 400, JSON.stringify([body, headers]));
    assert.ok(message.length > 10);
  }
  assert.equal(logged.mock.callCount(), 0);
});

test('resources, prompts and the cards can all be read', { skip: !live }, async t => {
  const { connect } = await open(t), { client } = await connect(null);
  const { resources } = await client.listResources();
  for (const { uri } of resources) assert.ok((await client.readResource({ uri })).contents[0].text.length > 40, uri);
  assert.ok(resources.every(item => item.description), 'every resource says what it is');
  const topics = resources.filter(item => item.uri.startsWith('digivated://help/'));
  assert.equal(new Set(topics.map(item => item.description)).size, topics.length);
  const views = resources.filter(item => item.uri.startsWith('ui://'));
  const used = new Set((await client.listTools()).tools.flatMap(tool => tool._meta.ui?.resourceUri || []));
  assert.deepEqual([...used].sort(), views.map(item => item.uri).sort());
  const card = (await client.readResource({ uri: views[0].uri })).contents[0];
  assert.equal(card.mimeType, 'text/html;profile=mcp-app');
  assert.match(card.text, /^<!doctype html>/);
  assert.match(card.text, /<meta name="color-scheme" content="light dark">/);
  assert.ok(!/<script[^>]+src=|https?:\/\/(?!digivated\.com)[\w.-]+/.test(card.text.replace(/<script>[\s\S]*<\/script>/, '')), 'nothing is loaded from elsewhere');
  const { prompts } = await client.listPrompts();
  for (const prompt of prompts) {
    const { messages } = await client.getPrompt({ name: prompt.name, arguments: Object.fromEntries((prompt.arguments || []).map(item => [item.name, item.name === 'target_rank' ? '3' : 'orbit'])) });
    assert.match(messages[0].content.text, /orbit/);
  }
  assert.deepEqual((await client.complete({ ref: { type: 'ref/prompt', name: 'climb-the-floor' }, argument: { name: 'product', value: 'or' } })).completion.values, ['orbit']);
});

test('the documentation server only has documentation', { skip: !live }, async t => {
  const { app } = await open(t), client = new Client({ name: 'test', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });
  await client.connect(new StreamableHTTPClientTransport(new URL(app.url + '/mcp/docs')));
  t.after(() => client.close());
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name), ['search_docs', 'read_doc']);
  for (const tool of tools) {
    assert.ok(tool.description.length >= 80, tool.name);
    assert.ok(Object.values(tool.inputSchema.properties).every(field => field.description), tool.name);
  }
  // It offers exactly what it has: tools, and pages to read with their ids completed. There are no prompts.
  assert.deepEqual(Object.keys(client.getServerCapabilities()).sort(), ['completions', 'resources', 'tools']);
  const { resources } = await client.listResources();
  assert.ok(resources.length > 40 && new Set(resources.map(item => item.uri)).size === resources.length);
  for (const { uri, title, description, mimeType } of resources) {
    assert.ok(title && description && mimeType === 'text/markdown', uri);
    assert.ok((await client.readResource({ uri })).contents[0].text.length > 40, uri);
  }
  const [template] = (await client.listResourceTemplates()).resourceTemplates;
  assert.equal(template.uriTemplate, 'digivated://docs/{id}');
  assert.deepEqual((await client.complete({ ref: { type: 'ref/resource', uri: template.uriTemplate }, argument: { name: 'id', value: 'connect-cl' } })).completion.values, ['connect-claude', 'connect-claude-code', 'connect-cline']);
  assert.match((await client.readResource({ uri: 'digivated://docs/get_badge' })).contents[0].text, /badge/i);
  await assert.rejects(client.readResource({ uri: 'digivated://docs/nope' }));
  const { structuredContent: { results } } = await client.callTool({ name: 'search_docs', arguments: { query: 'badge points' } });
  assert.ok(results.some(item => item.id === 'badge'));
  for (const { id } of results) assert.ok((await client.callTool({ name: 'read_doc', arguments: { id } })).structuredContent.text.length > 40);
  assert.equal((await client.callTool({ name: 'read_doc', arguments: { id: 'nope' } })).isError, true);
});
