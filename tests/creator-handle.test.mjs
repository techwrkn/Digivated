import test from 'node:test';
import assert from 'node:assert/strict';
import { handleProblem, normalizeHandle } from '../src/lib/creator-handle.mjs';
import { mergeSocials } from '../server/creator-handle.mjs';
import { makeCreatorProfileHandler } from '../server/creator-profile.mjs';
import { makeCreatorPageHandler } from '../server/creator-page.mjs';
import { makePublicRouter } from '../server/public-router.mjs';

const ana = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ben = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFJkAAAAASUVORK5CYII=';

// A small in-memory Redis that understands the commands the profile code sends.
function memory() {
  const data = new Map(), index = new Map();
  const redis = async command => {
    const [op, key, ...rest] = command;
    if (op === 'GET') return data.get(key) ?? null;
    if (op === 'SET') { data.set(key, rest[0]); return 'OK'; }
    if (op === 'DEL') return data.delete(key) ? 1 : 0;
    if (op === 'ZADD') { index.set(rest[1], Number(rest[0])); return 1; }
    if (op === 'ZCARD') return index.size;
    if (op === 'ZREVRANGE') return [...index.keys()];
    if (op === 'MGET') return [key, ...rest].map(item => data.get(item) ?? null);
    if (op === 'SCARD' || op === 'SISMEMBER') return 0;
    if (op === 'EVAL') {
      const [script, count, ...args] = [key, ...rest];
      const keys = args.slice(0, Number(count)), argv = args.slice(Number(count));
      if (String(script).includes('owner~=ARGV[1]')) {
        const owner = data.get(keys[0]);
        if (owner && owner !== argv[0]) return 0;
        data.set(keys[0], argv[0]);
        if (keys[1] !== keys[0] && data.get(keys[1]) === argv[0]) data.delete(keys[1]);
        return 1;
      }
      if (String(script).includes('INCR')) { const next = Number(data.get(keys[0]) || 0) + 1; data.set(keys[0], String(next)); return next; }
    }
    throw Error('Unexpected command ' + op);
  };
  return { redis, data };
}
const response = () => ({ headers: {}, statusCode: 0, setHeader(k, v) { this.headers[k] = v; }, end(body) { this.body = body; } });
async function call(handler, { method = 'GET', url, body, as }) {
  const res = response();
  await handler({ method, url, body, headers: method === 'POST' ? { origin: 'https://digivated.com', 'content-type': 'application/json', ...(as ? { authorization: 'Bearer test' } : {}) } : (as ? { authorization: 'Bearer test' } : {}) }, res);
  return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null, res };
}
function api(redis, current = { id: ana }) {
  const who = { current };
  const handler = makeCreatorProfileHandler({ redis, env: {}, verifyAccount: async () => who.current });
  return { handler, as: next => { who.current = next; } };
}

test('handles are lowercase, tolerate a pasted @ and reject unsafe or reserved names', () => {
  assert.equal(normalizeHandle('  @@Ana_Builds '), 'ana_builds');
  for (const good of ['ana', 'ana_builds', 'a1b2c3', 'x'.repeat(20)]) assert.equal(handleProblem(good), '', good);
  for (const bad of ['', 'ab', 'x'.repeat(21), 'has space', 'dash-ed', 'emoji😀', 'digivated', 'admin', 'maker_1a2b3c4d']) assert.notEqual(handleProblem(bad), '', bad);
});

test('typed @socials become links, X becomes the primary and other platforms the extra links', () => {
  const merged = mergeSocials({}, { x: '@ana', instagram: 'ana.builds', github: '@ana-dev', youtube: '', tiktok: 'anatok' });
  assert.equal(merged.social, 'https://x.com/ana');
  assert.equal(merged.github, 'https://github.com/ana-dev');
  assert.deepEqual(merged.socialLinks, ['https://instagram.com/ana.builds', 'https://tiktok.com/@anatok']);
});

test('adding or removing one social leaves the others and keeps an existing primary link', () => {
  const before = { social: 'https://threads.net/@ana', socialLinks: ['https://instagram.com/old'], github: 'https://github.com/old' };
  const next = mergeSocials(before, { x: 'ana', instagram: 'new', github: '' });
  assert.equal(next.social, 'https://x.com/ana');
  assert.deepEqual(next.socialLinks, ['https://threads.net/@ana', 'https://instagram.com/new']);
  assert.equal(next.github, '');
  const removed = mergeSocials({ social: 'https://x.com/ana', socialLinks: [] }, { x: '' });
  assert.equal(removed.social, '');
});

test('socials that are not a name or a matching link are refused with a clear message', () => {
  for (const socials of [{ x: 'two words' }, { github: '-bad-' + 'x'.repeat(40) }, { instagram: 'javascript:alert(1)' }, [], null])
    assert.match(mergeSocials({}, socials).error, /Check your/);
  assert.match(mergeSocials({}, { x: 'https://evil.example/ana' }).error, /X handle/);
});

test('the availability check explains each outcome and treats your own handle as available', async () => {
  const { redis } = memory();
  const { handler, as } = api(redis);
  assert.deepEqual((await call(handler, { url: '/api/creator-profile?action=handle&h=Ana_Builds' })).json, { handle: 'ana_builds', available: true });
  assert.match((await call(handler, { url: '/api/creator-profile?action=handle&h=ab' })).json.reason, /at least 3/);
  assert.match((await call(handler, { url: '/api/creator-profile?action=handle&h=admin' })).json.reason, /reserved/);
  await call(handler, { method: 'POST', url: '/api/creator-profile?action=claim', body: { image: PHOTO, handle: 'ana_builds' }, as: true });
  assert.equal((await call(handler, { url: '/api/creator-profile?action=handle&h=ana_builds', as: true })).json.mine, true);
  as({ id: ben });
  assert.deepEqual((await call(handler, { url: '/api/creator-profile?action=handle&h=ana_builds', as: true })).json, { handle: 'ana_builds', available: false, reason: 'That handle is taken.' });
});

test('claiming creates a public profile with the handle and socials, and nobody else can take it', async () => {
  const { redis, data } = memory();
  const { handler, as } = api(redis);
  const claimed = await call(handler, { method: 'POST', url: '/api/creator-profile?action=claim', as: true, body: { image: PHOTO, handle: '@Ana_Builds', headline: '  Indie maker  ', website: 'https://ana.example/', socials: { x: '@ana', github: 'ana-dev' } } });
  assert.equal(claimed.status, 200);
  assert.equal(claimed.json.handle, 'ana_builds');
  const saved = JSON.parse(data.get(`digivated:creator:profile:${ana}`));
  assert.deepEqual({ name: saved.name, handle: saved.handle, public: saved.public, social: saved.social, github: saved.github }, { name: 'ana_builds', handle: 'ana_builds', public: true, social: 'https://x.com/ana', github: 'https://github.com/ana-dev' });
  const publicView = await call(handler, { url: `/api/creator-profile?id=${ana}` });
  assert.equal(publicView.json.profile.handle, 'ana_builds');
  assert.equal(publicView.json.profile.headline, 'Indie maker');
  assert.equal(publicView.json.profile.website, 'https://ana.example/');
  as({ id: ben });
  const taken = await call(handler, { method: 'POST', url: '/api/creator-profile?action=claim', as: true, body: { image: PHOTO, handle: 'ana_builds' } });
  assert.equal(taken.status, 409);
  assert.match(taken.json.error, /taken/);
});

test('changing handle frees the old one, and a claim never overwrites the rest of the profile', async () => {
  const { redis, data } = memory();
  data.set(`digivated:creator:profile:${ana}`, JSON.stringify({ name: 'Ana Maker', bio: 'Builds things', website: 'https://ana.example/', headline: 'Founder', skills: ['Design'], public: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }));
  const { handler, as } = api(redis);
  await call(handler, { method: 'POST', url: '/api/creator-profile?action=claim', as: true, body: { image: PHOTO, handle: 'ana_one' } });
  await call(handler, { method: 'POST', url: '/api/creator-profile?action=claim', as: true, body: { image: PHOTO, handle: 'ana_two' } });
  const saved = JSON.parse(data.get(`digivated:creator:profile:${ana}`));
  assert.deepEqual({ name: saved.name, bio: saved.bio, headline: saved.headline, skills: saved.skills, handle: saved.handle }, { name: 'Ana Maker', bio: 'Builds things', headline: 'Founder', skills: ['Design'], handle: 'ana_two' });
  assert.equal(data.has('digivated:creator:handle:ana_one'), false);
  as({ id: ben });
  assert.equal((await call(handler, { method: 'POST', url: '/api/creator-profile?action=claim', as: true, body: { image: PHOTO, handle: 'ana_one' } })).status, 200);
});

test('invalid, reserved and over-limit claims are refused', async () => {
  const { redis } = memory();
  const { handler } = api(redis);
  for (const handle of ['no', 'admin', 'has space', ''])
    assert.equal((await call(handler, { method: 'POST', url: '/api/creator-profile?action=claim', as: true, body: { image: PHOTO, handle } })).status, 400, handle);
  assert.equal((await call(handler, { method: 'POST', url: '/api/creator-profile?action=claim', as: true, body: { image: PHOTO, handle: 'fine_one', socials: { x: 'bad name' } } })).status, 400);
  for (let i = 0; i < 12; i++) await call(handler, { method: 'POST', url: '/api/creator-profile?action=claim', as: true, body: { image: PHOTO, handle: 'name_' + i + 'xx' } });
  assert.equal((await call(handler, { method: 'POST', url: '/api/creator-profile?action=claim', as: true, body: { image: PHOTO, handle: 'one_more' } })).status, 429);
});

test('saving the dashboard form keeps the handle, and can claim one', async () => {
  const { redis, data } = memory();
  const { handler } = api(redis);
  await call(handler, { method: 'POST', url: '/api/creator-profile?action=claim', as: true, body: { image: PHOTO, handle: 'ana_builds' } });
  const keep = await call(handler, { method: 'POST', url: '/api/creator-profile', as: true, body: { name: 'Ana', bio: 'Hi there' } });
  assert.equal(keep.status, 200);
  assert.equal(JSON.parse(data.get(`digivated:creator:profile:${ana}`)).handle, 'ana_builds');
  const change = await call(handler, { method: 'POST', url: '/api/creator-profile', as: true, body: { name: 'Ana', bio: 'Hi there', handle: 'ana_next' } });
  assert.equal(change.json.profile.handle, 'ana_next');
  assert.equal(data.has('digivated:creator:handle:ana_builds'), false);
});

test('digivated.com/@handle redirects to the profile page, and unclaimed names still resolve', async () => {
  const { redis, data } = memory();
  const { handler } = api(redis);
  await call(handler, { method: 'POST', url: '/api/creator-profile?action=claim', as: true, body: { image: PHOTO, name: 'Ana Maker', handle: 'ana_builds' } });
  data.set(`digivated:creator:profile:${ben}`, JSON.stringify({ name: 'Ben Older', public: true }));
  await redis(['ZADD', 'digivated:creator:public', 1, ben]);
  const page = makeCreatorPageHandler({ template: '<html></html>', redis });
  for (const url of ['/@ana_builds', '/@Ana_Builds/', '/api/creator-page?handle=ana_builds']) {
    const res = response(); await page({ method: 'GET', url }, res);
    assert.equal(res.statusCode, 301, url);
    assert.equal(res.headers.Location, '/creator/ana-maker', url);
  }
  const named = response(); await page({ method: 'GET', url: '/@ben-older' }, named);
  assert.equal(named.statusCode, 301);
  assert.equal(named.headers.Location, '/creator/ben-older');
  const missing = response(); await page({ method: 'GET', url: '/@nobody_here' }, missing);
  assert.equal(missing.statusCode, 404);
  assert.equal(missing.headers['X-Robots-Tag'], 'noindex, follow');
});

test('a handle whose profile moved on is not served, and the router dispatches /@handle to the creator page', async () => {
  const { redis, data } = memory();
  data.set('digivated:creator:handle:ghost_one', ana);
  data.set(`digivated:creator:profile:${ana}`, JSON.stringify({ name: 'Ana', handle: 'someone_else', public: true }));
  const page = makeCreatorPageHandler({ template: '<html></html>', redis });
  const res = response(); await page({ method: 'GET', url: '/@ghost_one' }, res);
  assert.equal(res.statusCode, 404);
  const router = makePublicRouter({ 'creator-page': async (req, out) => { out.statusCode = 204; out.end(); } });
  const routed = response(); await router({ method: 'GET', url: '/@ana_builds' }, routed);
  assert.equal(routed.statusCode, 204);
});

test('a profile needs a photo: a save without one is refused and changes nothing, and a saved photo is enough after that', async () => {
  const { redis, data } = memory();
  const { handler } = api(redis);
  const profile = `digivated:creator:profile:${ana}`;
  for (const [url, body] of [['/api/creator-profile?action=claim', { handle: 'ana_builds' }], ['/api/creator-profile', { name: 'Ana', bio: 'Hi' }]]) {
    const refused = await call(handler, { method: 'POST', url, as: true, body });
    assert.equal(refused.status, 400);
    assert.match(refused.json.error, /photo/);
  }
  const broken = await call(handler, { method: 'POST', url: '/api/creator-profile?action=claim', as: true, body: { handle: 'ana_builds', image: 'data:image/png;base64,AAAA' } });
  assert.equal(broken.status, 400);
  assert.equal(data.has(profile), false);
  assert.equal(data.has('digivated:creator:handle:ana_builds'), false);

  const saved = await call(handler, { method: 'POST', url: '/api/creator-profile?action=claim', as: true, body: { handle: 'ana_builds', name: 'Ana', bio: 'Small tools', website: 'https://ana.example', image: PHOTO } });
  assert.equal(saved.status, 200);
  assert.deepEqual([saved.json.profile.hasLogo, saved.json.profile.bio, saved.json.profile.website], [true, 'Small tools', 'https://ana.example/']);
  assert.equal(data.get(`digivated:creator:logo:${ana}`), PHOTO);
  assert.equal((await call(handler, { method: 'POST', url: '/api/creator-profile', as: true, body: { name: 'Ana Maker', bio: 'Hi' } })).status, 200);
  assert.equal(data.get(`digivated:creator:logo:${ana}`), PHOTO);
});
