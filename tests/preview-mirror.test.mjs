import test from 'node:test';
import assert from 'node:assert/strict';
import { guardStorage, isMirror, previewSafe, readsOnly } from '../server/preview-mirror.mjs';

const env = { VERCEL_ENV: 'preview', SUBMISSIONS_REDIS_REST_URL: 'https://store.example' };
const response = () => ({ headers: {}, statusCode: 200, setHeader(k, v) { this.headers[k] = v; }, end(body = '') { this.body = String(body); this.headersSent = true; } });
const answer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('production and previews with their own database keep the real handler', () => {
  const handler = () => {};
  const own = { COMMUNITY_SUPABASE_URL: 'https://abc.supabase.co', COMMUNITY_SUPABASE_SECRET_KEY: 'fixture' };
  assert.equal(previewSafe(handler, { env: { VERCEL_ENV: 'production' } }), handler);
  assert.equal(previewSafe(handler, { env: { ...env, ...own } }), handler);
  assert.equal(isMirror({ ...env }), true);
});

test('a preview refuses every write without calling anything', async () => {
  let called = 0;
  const safe = previewSafe(() => { called++; }, { env, fetcher: () => { called++; } });
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const res = response();
    await safe({ method, url: '/api/listings', headers: {} }, res);
    assert.equal(res.statusCode, 503);
  }
  assert.equal(called, 0);
});

test('public reads come from the live site and carry no sign-in', async () => {
  const seen = [];
  const safe = previewSafe(() => assert.fail(), { env, fetcher: async (...args) => { seen.push(args); return answer({ listings: [] }); } });
  const res = response();
  await safe({ method: 'GET', url: '/api/wall?mode=all', headers: { authorization: 'Bearer secret', cookie: 'a=b' } }, res);
  assert.equal(seen[0][0], 'https://digivated.com/api/wall?mode=all');
  assert.deepEqual(Object.keys(seen[0][1]), ['signal']);
  assert.equal(res.body, '{"listings":[]}');
});

test('accounts are never mirrored, and Visit opens the product without a counted click', async () => {
  const seen = [];
  let local = 0;
  const safe = previewSafe((req, res) => { local++; res.end(); }, { env, fetcher: async url => { seen.push(url); return answer({ product: { url: 'https://maker.example/' } }); } });
  await safe({ method: 'GET', url: '/api/project-account?action=config', headers: {} }, response());
  assert.equal(local, 1);
  assert.equal(seen.length, 0);
  const res = response();
  await safe({ method: 'GET', url: '/api/ref/zipora', headers: {} }, res);
  assert.equal(res.headers.Location, 'https://maker.example/');
  assert.ok(seen.every(url => !url.includes('/api/ref/')));
});

test('shared storage accepts reads only', async () => {
  assert.equal(readsOnly('["GET","a"]'), true);
  assert.equal(readsOnly('[["GET","a"],["ZCARD","b"]]'), true);
  for (const body of ['["SET","a",1]', '["EVAL","return 1",0]', '[["GET","a"],["DEL","a"]]', '["GETDEL","a"]', '', undefined]) assert.equal(readsOnly(body), false);
  let sent = 0;
  const scope = { fetch: async () => { sent++; return 'ok'; } };
  guardStorage(env, scope);
  await scope.fetch('https://store.example', { method: 'POST', body: '["GET","a"]' });
  await assert.rejects(scope.fetch('https://store.example', { method: 'POST', body: '["SET","a",1]' }));
  await assert.rejects(scope.fetch('https://store.example/set/a/1', {}));
  await scope.fetch('https://elsewhere.example/', { method: 'POST', body: 'x' });
  assert.equal(sent, 2);
});
