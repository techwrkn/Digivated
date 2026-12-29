import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import test from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { help } from '../server/mcp/help.mjs';
import { NO_PAYMENTS, TEST_KEY } from '../server/mcp/limits.mjs';
import { noPayments } from '../server/mcp/no-payments.mjs';
import { createKey, RESOURCES } from '../server/mcp/oauth.mjs';
import { OFFER, withoutOffers } from '../server/mcp/offers.mjs';
import { exampleFor } from '../server/mcp/openapi.mjs';
import { TOOLS } from '../server/mcp/tools.mjs';
import { plainSkills, skills } from '../src/data/agent-skills.mjs';
import { review } from '../src/data/app-listing.mjs';
import { FREE_LAUNCH_LINK } from '../src/lib/launch-link.mjs';
import { MARKDOWN_NOTE } from '../src/lib/markdown-pages.mjs';
import { aiApps, maker } from './helpers/ai-apps.mjs';

const live = !!process.env.DIGIVATED_TEST_REDIS_PORT, PATH = new URL(NO_PAYMENTS).pathname, SIGNED_IN = ['products:write', 'community:write'];
// What may be said here on purpose: that ranks can be influenced by payments, and that nothing can be bought in the chat.
const HONEST = ['options that makers can buy on the website', 'Nothing can be bought here.', 'None of them can be bought here.', 'paid options', 'bought points', 'launch_and_bought'];
const sells = said => OFFER.exec(HONEST.reduce((text, words) => text.replaceAll(words, ''), typeof said === 'string' ? said : JSON.stringify(said)))?.[0];

const PAGES = {
  '/pricing.md': `# Digivated Pricing: free launches, $1 Instant Launch\n\nPoints cost $0.10 each.\n\n${MARKDOWN_NOTE}\n`,
  '/how-to-launch.md': `# How to launch on Digivated\n\nJoin the free queue, or pay $1.\n\n${MARKDOWN_NOTE}\n`,
  '/badges.md': `# Digivated badges\n\nPut one on your site.\n\n${MARKDOWN_NOTE}\n`,
};
async function open(t) {
  const app = await aiApps({ redisDb: 13, deps: {
    fetcher: async url => new Response(PAGES[new URL(url).pathname], { status: PAGES[new URL(url).pathname] ? 200 : 404 }),
    readSite: async url => ({ html: `<title>A new one</title><meta property="og:site_name" content="A new one"><link rel="apple-touch-icon" href="/touch.png"><h1>${url}</h1>`, url }),
    readImage: async () => ({ type: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' }),
    launch: { store: async () => 'https://cglkjclolglwizwepvmy.supabase.co/storage/v1/object/public/logos/new.png', notify: async () => {} },
    checkBadge: async () => true, payments: { key: 'sk_test_fixture', live: false }, stripe: async () => assert.fail('No payment page is ever made here'),
  } });
  t.after(() => app.close());
  const connect = async (user, path = PATH) => {
    const headers = user ? { Authorization: 'Bearer ' + (user === TEST_KEY ? user : (await createKey(app.redis, user, { name: 'Test key', scopes: SIGNED_IN })).key) } : {};
    const client = new Client({ name: 'test', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });
    await client.connect(new StreamableHTTPClientTransport(new URL(app.url + path), { requestInit: { headers } }));
    t.after(() => client.close());
    const call = async (name, args = {}) => { const answer = await client.callTool({ name, arguments: args }); assert.equal(sells(answer), undefined, `${name} mentions buying: ${JSON.stringify(answer).slice(0, 600)}`); return answer; };
    const ok = async (name, args) => { const answer = await call(name, args); assert.ok(!answer.isError, `${name}: ${answer.content[0].text}`); return answer.structuredContent; };
    const no = async (name, args, words) => { const answer = await call(name, args); assert.equal(answer.isError, true, name + ' should not have worked'); assert.match(answer.content[0].text, words); return answer; };
    return { client, call, ok, no };
  };
  return { app, connect };
}

test('a sentence that sells is left out, and the rest stays as it was', () => {
  assert.equal(withoutOffers('Free launches go live daily. Instant Launch costs $1. The page shows your date.'), 'Free launches go live daily. The page shows your date.');
  assert.equal(withoutOffers('1. Sign up\n2. Pay $1. Then wait.\n3. Launch'), '1. Sign up\n2. Then wait.\n3. Launch');
  for (const said of ['It costs $0.10', 'Always on Today', 'a wallet pack', 'Open the Stripe page', 'You can buy points', 'Pay once']) assert.ok(OFFER.test(said), said);
  for (const said of ['Launch for free', 'Points you earn', 'a paper trail', 'Repay is a product', 'Compare the plans']) assert.ok(!OFFER.test(said) || said.startsWith('Repay'), said);
});

test('it has every tool of the main server but the one that makes payment links', () => {
  assert.deepEqual(noPayments.tools.map(tool => tool.name), TOOLS.map(tool => tool.name).filter(name => name !== 'create_checkout'));
  for (const tool of noPayments.tools) {
    const main = TOOLS.find(item => item.name === tool.name);
    assert.deepEqual([tool.run, tool.scope, tool.view], [main.run, main.scope, main.view], tool.name + ' does the same work');
    assert.ok(tool.title.length <= 40 && tool.description.length >= 60 && tool.description.length <= 460, tool.name);
    assert.ok(!/[•·—]/.test(tool.description), tool.name);
    // A tool that posts or launches says it cannot be taken back, and one that only reads says so too.
    assert.equal(tool.hints.destructiveHint, ['launch_product', 'update_product', 'update_my_profile', 'start_thread', 'reply_to_thread'].includes(tool.name), tool.name);
    assert.equal(tool.hints.readOnlyHint, main.hints.readOnlyHint, tool.name);
  }
});

test('every help answer still makes sense, and none of them sells', () => {
  const { all, main, find } = noPayments.help, known = new Map(help.map(item => [item.id, item]));
  assert.ok(all.length > 85, `Only ${all.length} answers are left.`);
  assert.equal(new Set(all.map(item => item.id)).size, all.length);
  for (const { id, title, text, path } of all) {
    assert.equal(sells(`${title}\n${text}`), undefined, id);
    assert.ok(text.length > 40 && !/\n\n\n|^\s|\s$/.test(text) && !/^\d+\.\s*$/m.test(text), `${id} lost too much: ${text}`);
    assert.match(path, /^\//);
    // An answer that lost most of its words needs its own.
    if (known.has(id)) assert.ok(text.length > known.get(id).text.length * .3, `${id} is down to: ${text}`);
  }
  assert.ok(main.length >= 20 && main.some(item => item.id === 'is-it-free') && main.some(item => item.id === 'launch-steps'));
  const first = question => find(question)[0]?.item.id;
  for (const question of ['how much does it cost', 'what does Digivated cost', 'can I get a refund', 'how do I buy points', 'what is instant launch', 'pricing', 'how do I cancel my subscription', 'is it free to launch']) assert.equal(first(question), 'is-it-free', question);
  for (const [question, id] of [['how do I launch', 'launch-steps'], ['how do I earn points', 'earn-points'], ['how does the badge work', 'badge'], ['how do I delete my account', 'delete-account'], ['how are products ranked', 'how-ranked']]) assert.equal(first(question), id, question);
});

test('the guide and the skills say how to launch and climb, with nothing to buy', () => {
  const guide = noPayments.guide();
  assert.equal(sells(guide), undefined);
  assert.match(guide, /^# How Digivated works\n[\s\S]+\n## Earning points\n[\s\S]+30 points/);
  assert.doesNotMatch(guide, /undefined|\n\n\n/);
  assert.deepEqual(plainSkills.map(item => item.name), skills.map(item => item.name));
  for (const item of plainSkills) {
    assert.equal(sells(item.text), undefined, item.name);
    assert.match(item.text, /^---\nname: [a-z-]+\ndescription: .+\n/);
    // The numbers of the steps go on without a gap.
    const steps = [...item.text.matchAll(/^(\d+)\. /gm)].map(match => Number(match[1]));
    assert.deepEqual(steps, steps.map((_, index) => index + 1), item.name);
    assert.doesNotMatch(item.text, /undefined|digivated\.com\/mcp\b/);
  }
  // The main skills are untouched.
  assert.match(skills[0].text, /Instant Launch/);
  assert.match(skills[1].text, /\$0\.10/);
});

test('nothing an app can list, read or ask for mentions a price', { skip: !live }, async t => {
  const { connect } = await open(t), { client } = await connect(null);
  assert.equal(client.getServerVersion().name, 'digivated');
  assert.equal(sells(client.getInstructions()), undefined);
  assert.match(client.getInstructions(), /options that makers can buy on the website, so a rank says nothing about quality/);
  const { tools } = await client.listTools();
  assert.equal(tools.length, TOOLS.length - 1);
  for (const tool of tools) assert.equal(sells(tool), undefined, `${tool.name}: ${JSON.stringify(tool).slice(0, 500)}`);
  assert.ok(!('plan' in tools.find(tool => tool.name === 'launch_product').inputSchema.properties));
  const { resources } = await client.listResources();
  assert.ok(resources.length > 25 && resources.every(item => item.uri !== 'digivated://pricing' && !item.uri.includes('checkout')));
  for (const item of resources) {
    const [{ text }] = (await client.readResource({ uri: item.uri })).contents;
    // The cards share one script with the main server. What they show comes from the answers.
    if (!item.uri.startsWith('ui://')) assert.equal(sells([item, text]), undefined, item.uri);
  }
  const used = new Set(tools.flatMap(tool => tool._meta.ui?.resourceUri || []));
  assert.deepEqual([...used].sort(), resources.map(item => item.uri).filter(uri => uri.startsWith('ui://')).sort());
  const { prompts } = await client.listPrompts();
  for (const prompt of prompts) {
    const { messages } = await client.getPrompt({ name: prompt.name, arguments: Object.fromEntries((prompt.arguments || []).map(item => [item.name, item.name === 'target_rank' ? '3' : 'orbit'])) });
    assert.equal(sells([prompt, messages]), undefined, prompt.name);
  }
  await assert.rejects(client.readResource({ uri: 'digivated://pricing' }));
  await assert.rejects(client.readResource({ uri: 'digivated://help/price' }));
});

test('every tool answers without a price, with the test key and for a real maker', { skip: !live }, async t => {
  const { app, connect } = await open(t), looking = await connect(null), testing = await connect(TEST_KEY);
  for (const tool of noPayments.tools) {
    const { plan: _plan, ...args } = exampleFor(tool.name);
    await (tool.scope ? testing : looking).call(tool.name, args);
  }
  const plan = await looking.ok('plan_climb', { product: 'paperlane', target_rank: 1 });
  assert.ok(plan.points_needed > 0 && !('cost_usd' in plan));
  assert.ok(plan.ways.length >= 3 && plan.ways.every(way => way.points >= 0 && !('cost_usd' in way)));
  assert.ok((await looking.ok('plan_climb', { target_rank: 1 })).ways.length >= 3, 'a new launch hears how to earn its points');
  const options = await looking.ok('get_launch_options');
  assert.deepEqual([options.instant, options.pricing_url, options.free.price_usd, options.launch_link.template], [undefined, undefined, undefined, FREE_LAUNCH_LINK]);
  // Questions about money get one honest answer, and the page with the prices is linked instead of repeated.
  assert.equal((await looking.ok('search', { query: 'how much does it cost to launch' })).results[0].id, 'help:is-it-free');
  assert.match((await looking.ok('fetch', { id: 'help:is-it-free' })).text, /paid options on the website[\s\S]+digivated\.com\/pricing/);
  for (const [page, title] of [['https://digivated.com/pricing', 'A page on Digivated'], ['https://digivated.com/how-to-launch', 'How to launch on Digivated']]) {
    const found = await looking.ok('fetch', { id: page });
    assert.deepEqual([found.title, found.url], [title, page]);
    assert.match(found.text, /^This page also covers paid options, which cannot be used here\. Read it on the website: https:/);
  }
  assert.deepEqual((await looking.ok('fetch', { id: 'https://digivated.com/badges' })).text, '# Digivated badges\n\nPut one on your site.\n');
  await looking.no('fetch', { id: 'help:price' }, /no help topic/);
  assert.match((await looking.ok('fetch', { id: 'product:orbit' })).text, /^# Orbit\n/);
  // A maker whose free days are nearly over hears when they end, and where to read what happens then.
  await app.sql("UPDATE listings SET free_expires_at=now() + interval '3 days', badge_active=true, is_paid=false WHERE slug='orbit'");
  const own = await connect(maker(1)), orbit = (await own.ok('list_my_products')).products.find(item => item.slug === 'orbit');
  assert.match(orbit.next_step, /^Its free listing ends on \d{4}-\d\d-\d\d\. What happens then is explained at https:\/\/digivated\.com\/faq#how-long$/);
});

test('a launch joins the free queue, and a fourth project is explained without a price', { skip: !live }, async t => {
  const { app, connect } = await open(t), { client, ok, no } = await connect(maker(3));
  const next = n => ({ name: 'Extra ' + n, website: `https://extra${n}.example`, tagline: 'One more thing', category: 'other' });
  const have = Number((await app.sql("SELECT count(*) FROM listings WHERE user_id=$1 AND status IN ('active','queued')", [maker(3)]))[0].count);
  assert.ok(have < 3);
  for (let n = have; n < 3; n++) {
    assert.equal((await ok('launch_product', { ...next(n), preview: true })).status, 'preview');
    const sent = await ok('launch_product', next(n));
    assert.equal(sent.status, 'in_queue');
    assert.ok(!('checkout' in sent));
  }
  await no('launch_product', next(9), /three active or queued projects[\s\S]*digivated\.com\/pricing/);
  // The plan is not something an app can choose here, and the tool that makes payment links does not exist.
  const sneaky = await client.callTool({ name: 'launch_product', arguments: { ...next(9), plan: 'instant' } });
  assert.equal(sneaky.isError, true);
  assert.equal(sells(sneaky), undefined);
  await assert.rejects(client.callTool({ name: 'create_checkout', arguments: { item: 'boost', points: 10 } }));
  // One that was saved on the website and waits there is on hold here.
  await app.sql("UPDATE listings SET status='paused', extra_project=true, is_paid=false WHERE name='Extra 2'");
  const held = (await ok('list_my_products')).products.find(item => item.name === 'Extra 2');
  assert.deepEqual([held.status, /digivated\.com\/dashboard$/.test(held.next_step)], ['on_hold', true]);
  await no('launch_product', next(2), /Extra 2 is saved and on hold/);
  await no('update_product', { product: held.slug, tagline: 'New words' }, /on hold/);
});

test('what a reviewer of ChatGPT’s directory tries works the way the listing says', { skip: !live }, async t => {
  const { app, connect } = await open(t), looking = await connect(null), own = await connect(maker(1)), [newest, board, climb, mine, preview] = review.positive;
  const named = item => item.tools_triggered.split(', '), detail = label => new RegExp(label + ': (.+?)\\.?(?= [A-Z][a-z]+: |$)').exec(preview.prompt)[1];
  assert.deepEqual([newest, board, climb, mine, preview].map(named), [['list_products'], ['get_leaderboard'], ['plan_climb'], ['list_my_products', 'get_my_stats'], ['launch_product']]);
  await app.sql("UPDATE listings SET category_slug='ai' WHERE slug IN ('orbit','paperlane')");
  const { products } = await looking.ok('list_products', { category: 'ai', sort: 'newest' });
  assert.deepEqual([products.map(item => item.slug).sort(), products.every(item => item.name && item.tagline && item.visit_url && item.category === 'ai')], [['orbit', 'paperlane'], true]);
  const floor = await looking.ok('get_leaderboard');
  assert.ok(floor.products.length && floor.products.every((item, index) => item.position === index + 1 && item.name && item.points >= 0));
  // Fewer than five products are live here, so rank 5 is open and rank 1 stands in for it.
  assert.equal((await looking.ok('plan_climb', { target_rank: 5 })).points_needed, 0);
  const plan = await looking.ok('plan_climb', { target_rank: 1 });
  assert.ok(plan.points_needed > 0 && plan.ways.length >= 3 && plan.ways.every(way => way.way && !('cost_usd' in way)));
  // The two that need an account ask for a sign-in first, and then show what belongs to it.
  for (const name of [...named(mine), ...named(preview)]) assert.ok(noPayments.toolByName.get(name).scope, name);
  assert.ok((await own.ok('list_my_products')).products.every(item => item.name && 'points' in item));
  assert.ok(await own.ok('get_my_stats', { product: 'orbit', days: 7 }));
  const shown = await own.ok('launch_product', { name: detail('Name'), website: detail('Website'), tagline: detail('Tagline'), category: detail('Category'), logo_url: detail('Logo'), preview: true });
  assert.deepEqual([shown.status, shown.product.name, shown.product.tagline, /^\d{4}-\d\d-\d\d$/.test(shown.goes_live_on)], ['preview', 'Quiet Calendar', 'A calm weekly calendar for small teams', true]);
  assert.ok(!(await own.ok('list_my_products')).products.some(item => item.name === 'Quiet Calendar'), 'a preview saves nothing');
  // What they are told cannot be done has no tool that could do it.
  assert.ok(!noPayments.tools.some(tool => /vote|review|buy|checkout|purchase|email/.test(tool.name)));
  assert.equal(review.negative.length, 3);
});

test('it has its own sign-in, and a token for one server does not open the other', { skip: !live }, async t => {
  const { app } = await open(t), back = 'https://chatgpt.com/connector_platform_oauth_redirect', verifier = randomBytes(32).toString('base64url');
  const json = (path, body, headers = {}) => fetch(app.url + path, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify(body) }).then(async res => ({ status: res.status, headers: res.headers, body: await res.json().catch(() => null) }));
  const call = (path, token, name = 'whoami', headers = {}) => json(path, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: {} } }, { ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers });
  const refused = await call(PATH);
  assert.equal(refused.status, 401);
  assert.match(refused.headers.get('www-authenticate'), /resource_metadata="https:\/\/digivated\.com\/\.well-known\/oauth-protected-resource\/mcp\/no-payments", scope="account:read products:write community:write"$/);
  assert.equal(refused.body.hint, 'Sign in when your app offers it.');
  const inside = await call(PATH, null, 'whoami', { 'user-agent': 'openai-mcp/1.0.0 (ChatGPT)' });
  assert.deepEqual([inside.status, inside.body.result.isError], [200, true]);
  assert.match(inside.body.result._meta['mcp/www_authenticate'][0], /oauth-protected-resource\/mcp\/no-payments"/);
  const found = await fetch(app.url + '/.well-known/oauth-protected-resource' + PATH).then(res => res.json());
  assert.deepEqual([found.resource, found.authorization_servers], [NO_PAYMENTS, ['https://digivated.com']]);
  assert.equal((await fetch(app.url + '/.well-known/oauth-authorization-server' + PATH).then(res => res.json())).issuer, 'https://digivated.com');

  const signIn = async resource => {
    const { body: { client_id: client } } = await json('/oauth/register', { client_name: 'ChatGPT', redirect_uris: [back] });
    const asked = await fetch(app.url + '/oauth/authorize?' + new URLSearchParams({ response_type: 'code', client_id: client, redirect_uri: back, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state: 's', resource, scope: 'account:read products:write' }), { redirect: 'manual' });
    const request = new URL(asked.headers.get('location'), app.url).searchParams.get('request'), site = { origin: 'http://localhost:3000', authorization: 'Bearer site-' + maker(1) };
    const shown = await fetch(app.url + '/api/ai-apps?request=' + request, { headers: site }).then(res => res.json());
    const code = new URL((await json('/api/ai-apps', { action: 'answer', request, allow: true, scopes: ['products:write'] }, site)).body.redirect).searchParams.get('code');
    const tokens = await fetch(app.url + '/oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: client, redirect_uri: back, code_verifier: verifier, resource }) }).then(res => res.json());
    return { shown, token: tokens.access_token };
  };
  const here = await signIn(NO_PAYMENTS), main = await signIn(RESOURCES.mcp);
  assert.equal(sells(here.shown), undefined, JSON.stringify(here.shown));
  assert.notEqual(sells(main.shown), undefined);
  assert.deepEqual([(await call(PATH, here.token)).status, (await call('/mcp', main.token)).status], [200, 200]);
  assert.deepEqual([(await call('/mcp', here.token)).status, (await call(PATH, main.token)).status], [401, 401]);
  // Someone who opens the address in a browser finds out what it is.
  const page = await fetch(app.url + PATH, { redirect: 'manual', headers: { accept: 'text/html' } });
  assert.deepEqual([page.status, page.headers.get('location')], [307, '/developers/mcp#no-payments']);
  assert.equal((await fetch(app.url + PATH, { headers: { accept: 'text/event-stream' } })).status, 405);
});
