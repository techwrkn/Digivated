import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { MAX_SLIDES, makeCarouselHandler, makeCarouselPublishHandler, validateCarousel } from '../server/carousels.mjs';
import { makePublicRouter } from '../server/public-router.mjs';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const image = `data:image/png;base64,${PNG}`;
const secret = 'ab'.repeat(32);
const openEnv = {
  STRIPE_ENABLED: 'true',
  APP_ORIGIN: 'https://example.test',
  STRIPE_SECRET_KEY: 'sk_test_' + 'a'.repeat(24),
  STRIPE_WEBHOOK_SECRET: 'whsec_' + 'a'.repeat(24),
  STRIPE_PRICE_STARTER: 'price_1234567890ab',
  STRIPE_PRICE_PRO: 'price_abcdef123456',
};

function memoryRedis() {
  const kv = new Map();
  const z = new Map();
  const writes = [];
  const redis = async command => {
    const [op, ...args] = command;
    if (op === 'SET' || op === 'ZADD') writes.push(String(args[0]));
    if (op === 'GET') return kv.has(args[0]) ? kv.get(args[0]) : null;
    if (op === 'SET') { kv.set(args[0], String(args[1])); return 'OK'; }
    if (op === 'ZADD') {
      if (!z.has(args[0])) z.set(args[0], new Map());
      z.get(args[0]).set(String(args[2]), Number(args[1]));
      return 1;
    }
    if (op === 'ZREVRANGE') {
      const items = [...(z.get(args[0]) || new Map()).entries()].sort((a, b) => b[1] - a[1]).map(([member]) => member);
      return items.slice(Number(args[1]), Number(args[2]) + 1);
    }
    if (op === 'INCR') { const n = Number(kv.get(args[0]) || 0) + 1; kv.set(args[0], String(n)); return n; }
    if (op === 'EXPIRE') return 1;
    throw new Error(`unsupported ${op}`);
  };
  return { redis, writes };
}

function carousel(slides = 7) {
  return {
    slug: 'how-indexes-work',
    title: 'How an index works',
    summary: 'A short public summary of the idea.',
    created: '2026-10-20T12:00:00.000Z',
    references: [{ label: 'Worked source', url: 'https://example.com/source', note: 'Read the definition.' }],
    slides: Array.from({ length: slides }, (_, index) => ({ text: `Private lesson ${index + 1}`, alt: `Diagram ${index + 1}`, image })),
  };
}

async function call(handler, request) {
  const headers = {};
  let body = Buffer.alloc(0);
  const res = { statusCode: 0, setHeader: (key, value) => { headers[key.toLowerCase()] = value; }, end: value => { body = Buffer.isBuffer(value) ? value : Buffer.from(String(value ?? '')); } };
  await handler({ method: 'GET', url: '/api/carousels', headers: {}, ...request }, res);
  const type = String(headers['content-type'] || '');
  return { status: res.statusCode, headers, body, json: type.includes('json') ? JSON.parse(body.toString('utf8')) : null };
}


test('publishing requires the secret and stores no public image payload', async () => {
  const { redis, writes } = memoryRedis();
  const publish = makeCarouselPublishHandler({ redis, env: { CAROUSEL_PUBLISH_SECRET: secret } });
  assert.equal((await call(publish, { method: 'POST', url: '/api/carousel-publish', headers: { authorization: 'Bearer no', 'content-type': 'application/json' }, body: carousel() })).status, 401);
  assert.equal((await call(publish, { method: 'POST', url: '/api/carousel-publish', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: carousel(6) })).status, 400);
  const saved = await call(publish, { method: 'POST', url: '/api/carousel-publish', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: carousel() });
  assert.equal(saved.status, 201);
  assert.equal(saved.json.slug, 'how-indexes-work');
  assert.equal(writes.every(key => key.startsWith('digivated:carousel:')), true);
  assert.throws(() => validateCarousel({ ...carousel(), slug: 'read' }), /slug/i);
});

test('carousel length has no editorial cap below the abuse ceiling', async () => {
  const { redis } = memoryRedis();
  const env = { CAROUSEL_PUBLISH_SECRET: secret, FOUNDING_ACCESS_ENABLED: 'false' };
  const publish = makeCarouselPublishHandler({ redis, env });
  const headers = { authorization: `Bearer ${secret}`, 'content-type': 'application/json' };
  assert.equal(MAX_SLIDES, 100);
  assert.equal((await call(publish, { method: 'POST', url: '/api/carousel-publish', headers, body: carousel(17) })).status, 201);
  const saved = await call(publish, { method: 'POST', url: '/api/carousel-publish', headers, body: carousel(MAX_SLIDES) });
  assert.equal(saved.status, 201);
  assert.equal(saved.json.slideCount, MAX_SLIDES);
  const over = await call(publish, { method: 'POST', url: '/api/carousel-publish', headers, body: carousel(MAX_SLIDES + 1) });
  assert.equal(over.status, 400);
  assert.match(over.json.error, /at most 100 slides/);
  const handler = makeCarouselHandler({ redis, env, fetcher: () => { throw new Error('no outside call expected'); } });
  const detail = await call(handler, { url: '/api/carousels?slug=how-indexes-work' });
  assert.equal(detail.json.item.slideCount, MAX_SLIDES);
  assert.equal(detail.json.item.previewCount, 4);
  assert.equal(detail.json.item.slides.length, 4);
  assert.equal(detail.json.item.locked.from, 5);
  assert.equal(detail.json.item.locked.count, MAX_SLIDES - 4);
  assert.equal(detail.json.item.slides.at(-1).text, 'Private lesson 4');
});

test('anonymous readers receive four slides and no locked image bytes', async () => {
  const { redis } = memoryRedis();
  const env = { CAROUSEL_PUBLISH_SECRET: secret, FOUNDING_ACCESS_ENABLED: 'false' };
  await call(makeCarouselPublishHandler({ redis, env }), { method: 'POST', url: '/api/carousel-publish', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: carousel() });
  const handler = makeCarouselHandler({ redis, env, fetcher: () => { throw new Error('no outside call expected'); } });
  const list = await call(handler, { url: '/api/carousels' });
  assert.equal(list.json.items.length, 1);
  assert.equal(list.json.items[0].title, 'How an index works');
  assert.equal(list.json.memberAccess, 'prelaunch');
  assert.equal(JSON.stringify(list.json).includes('Private lesson'), false);
  assert.equal(JSON.stringify(list.json).includes(PNG), false);
  const detail = await call(handler, { url: '/api/carousels?slug=how-indexes-work' });
  assert.equal(detail.json.item.slides.length, 4);
  assert.equal(detail.json.item.slides[0].text, 'Private lesson 1');
  assert.equal(detail.json.item.locked.message, 'The rest of this carousel is for Digivated Pro.');
  assert.equal(detail.json.item.locked.href, '/membership');
  assert.deepEqual(detail.json.item.references, []);
  assert.equal(JSON.stringify(detail.json).includes(PNG), false);
  assert.equal(JSON.stringify(detail.json).includes('example.com/source'), false);
  const preview = await call(handler, { url: '/api/carousels?slug=how-indexes-work&slide=4&media=1' });
  assert.equal(preview.headers['content-type'], 'image/png');
  assert.equal(preview.body.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), true);
  const locked = await call(handler, { url: '/api/carousels?slug=how-indexes-work&slide=5&media=1' });
  assert.equal(locked.status, 403);
  assert.equal(locked.headers['content-type'].includes('json'), true);
  assert.equal(locked.headers['cache-control'].includes('no-store'), true);
  assert.equal(locked.body.includes(Buffer.from([137, 80, 78, 71])), false);
  assert.equal(locked.json.href, '/membership');
  assert.equal(locked.body.toString().includes(PNG), false);
});

test('only a Pro account with a verified Stripe purchase can open locked slides', async () => {
  const { redis } = memoryRedis();
  const env = { ...openEnv, CAROUSEL_PUBLISH_SECRET: secret };
  await call(makeCarouselPublishHandler({ redis, env }), { method: 'POST', url: '/api/carousel-publish', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: carousel() });
  await redis(['SET', 'digivated:account-plan:pro-account', JSON.stringify({ plan: 'member', checkedAt: Date.now() })]);
  await redis(['SET', 'digivated:account-plan:starter-account', JSON.stringify({ plan: 'starter', checkedAt: Date.now() })]);
  const as = id => makeCarouselHandler({ redis, env, verifyAccount: async () => (id ? { id, email: `${id}@example.test` } : null) });
  const headers = { authorization: 'Bearer fixture-token' };
  const full = await call(as('pro-account'), { url: '/api/carousels?slug=how-indexes-work', headers });
  assert.equal(full.json.member, true);
  assert.equal(full.json.item.slides.length, 7);
  assert.equal(full.json.item.references[0].url, 'https://example.com/source');
  assert.equal(full.json.item.locked, null);
  const image7 = await call(as('pro-account'), { url: '/api/carousels?slug=how-indexes-work&slide=7&media=1', headers });
  assert.equal(image7.headers['content-type'], 'image/png');
  assert.match(image7.headers['cache-control'], /private/);
  for (const who of ['starter-account', 'someone-free', null]) {
    const denied = await call(as(who), { url: '/api/carousels?slug=how-indexes-work&slide=7&media=1', headers });
    assert.equal(denied.status, 401, String(who));
    assert.equal(denied.headers['content-type'].includes('json'), true);
  }
  // No bearer token, no lookup at all.
  const anonymous = await call(makeCarouselHandler({ redis, env, verifyAccount: async () => { throw new Error('unexpected'); } }), { url: '/api/carousels?slug=how-indexes-work' });
  assert.equal(anonymous.json.item.slides.length, 4);
  // Checkout closed: nothing unlocks, and the state says so.
  const closed = await call(makeCarouselHandler({ redis, env: { CAROUSEL_PUBLISH_SECRET: secret }, verifyAccount: async () => ({ id: 'pro-account', email: 'p@example.test' }) }), { url: '/api/carousels?slug=how-indexes-work', headers });
  assert.equal(closed.json.member, false);
  assert.equal(closed.json.memberAccess, 'prelaunch');
});

test('carousel routes stay on the shared function and do not add an API file', async () => {
  const entries = readdirSync(new URL('../api/', import.meta.url)).filter(name => name.endsWith('.js'));
  assert.ok(entries.includes('weekly-digest.js'));
  assert.equal(entries.includes('sitemap.js'), true);
  assert.equal(entries.includes('google-site-verification.js'), true);
  assert.equal(entries.includes('carousels.js'), false);
  const headers = {};
  let body = '';
  const res = { statusCode: 0, setHeader: (key, value) => { headers[key] = value; }, end: value => { body = value; } };
  await makePublicRouter()({ method: 'GET', url: '/api/carousels', headers: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(body).memberAccess, 'prelaunch');
  const source = readFileSync(new URL('../src/scripts/carousel-library.js', import.meta.url), 'utf8');
  assert.equal(/buy now|join now/i.test(source), false);
  assert.match(source, /\/membership#previous-purchases/);
  assert.match(source, /resource-card carousel-resource-card/);
  assert.match(source, /View carousel/);
  assert.match(source, /slides free/);
  assert.match(source, /observeResourceViews/);
  assert.match(source, /resourceViewId/);
  assert.match(source, /resourceViews/);
  assert.equal(source.includes('carousel-card'), false);
  assert.equal(/coming soon/i.test(source), false);
  const pages = readFileSync(new URL('../src/pages/resources/guides.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(pages, /Bought the toolkit before|Prompt Packet/);
  assert.doesNotMatch(pages, /costs \$4 USD once/);
  assert.doesNotMatch(pages, /Educational carousels|data-carousel-shelf|carousel-library\.js/);
  const offerPages = ['founding-members.astro', 'terms.astro'].map(name => readFileSync(new URL(`../src/pages/${name}`, import.meta.url), 'utf8')).join('\n');
  const offer = `${offerPages}\n${source}\n${readFileSync(new URL('../src/components/MembershipOffer.astro', import.meta.url), 'utf8')}\n${readFileSync(new URL('../src/data/membership.mjs', import.meta.url), 'utf8')}`;
  assert.match(offer, /data-checkout-plan="member"/);
  assert.doesNotMatch(offer, /gumroad/i);
  assert.match(offer, /Digivated Pro/);
  assert.match(offer, /\$\{PLANS\.member\.priceUSD\} USD once/);
  assert.doesNotMatch(offer, /\$2/);
  assert.doesNotMatch(offer, /full member News summaries|Full News access/i);
  assert.match(offer, /News<\/a> is free for everyone/);
  assert.equal(offer.includes('\u2014'), false);
});
