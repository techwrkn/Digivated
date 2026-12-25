import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWall, adminQueuedListing, saveAdminQueuedListing } from '../server/admin-wall.mjs';
import { makeAdminHandler } from '../server/admin-handler.mjs';

test('Wall admin reads count totals and a bounded, stable filtered listings page', async () => {
  const queries = [];
  const db = { from(table) {
    const calls = []; queries.push(calls); assert.equal(table, 'listings');
    const q = {
      then(resolve) {
        if (calls[0][2]?.head) return resolve({ count: 4 });
        return resolve({ data: Array.from({ length: 26 }, (_, id) => ({ id })) });
      },
    };
    for (const op of ['select', 'eq', 'ilike', 'order', 'range']) q[op] = (...args) => { calls.push([op, ...args]); return q; };
    return q;
  } };
  const result = await adminWall({ db, params: new URLSearchParams({ status: 'queued', page: '2', search: 'Orbit' }) });
  assert.equal(result.next, 3);
  assert.equal(result.items.length, 25);
  assert.deepEqual(result.counts, { active: 4, queued: 4, paused: 4, deleted: 4 });
  assert.deepEqual(queries[4].slice(1), [['eq', 'status', 'queued'], ['ilike', 'name', '%Orbit%'],
    ['order', 'queue_release_date', { ascending: true, nullsFirst: false }], ['order', 'created_at', { ascending: true }], ['order', 'id', { ascending: false }], ['range', 25, 50]]);
  assert.doesNotMatch(queries[4][0][1], /user_id|email|wallet/);
  await assert.rejects(adminWall({ db, params: new URLSearchParams('status=unknown') }), { status: 400 });
  await assert.rejects(adminWall({ db, params: new URLSearchParams('page=0') }), { status: 400 });
});

test('Wall admin requires an owner session before touching the database', async () => {
  const handler = makeAdminHandler({
    env: { DIGIVATED_ADMIN_ORIGIN: 'https://owner.test', DIGIVATED_ADMIN_PASSWORD_HASH: 'scrypt:' + 'a'.repeat(32) + ':' + 'b'.repeat(128), DIGIVATED_ADMIN_SESSION_SECRET: 'c'.repeat(64) },
    redis: () => assert.fail('No cookie should result in no data lookup'),
    wallDb: { from: () => assert.fail('Private listings should not be queried') },
  });
  let body;
  const res = { setHeader() {}, end(value) { body = JSON.parse(value); } };
  await handler({ method: 'GET', url: '/api/admin?action=wall-listings', headers: {} }, res);
  assert.equal(res.statusCode, 401, body?.error);
});


test('Queue editor only updates allowed content on a still-queued row', async () => {
  const id = '11111111-2222-3333-4444-555555555555';
  const row = { id, name: 'Orbit', tagline: 'Original', description: null, category_slug: 'other', status: 'queued', queue_release_date: '2026-12-20', created_at: '2026-12-01' };
  let update; let ops = []; let released = false;
  const db = { from(table) {
    if (table === 'owner_listing_history') {
      const past = { select: () => past, eq: () => past, order: () => past, limit: () => ({ data: [] }) };
      return past;
    }
    assert.equal(table, 'listings');
    let writing = false;
    const q = {
      select() { return q; },
      eq(key, value) { if (writing) ops.push([key,value]); return q; },
      is(key, value) { if (writing) ops.push([key,value]); return q; },
      update(patch) { writing = true; update = patch; ops = []; return q; },
      maybeSingle() { return { data: writing ? released ? null : { ...row, ...update } : row }; },
    };
    return q;
  } };
  const { revision } = await adminQueuedListing({ db, id });
  const change = { id, revision, patch: { tagline: ' Clearer tagline ', description: 'New description' } };
  const result = await saveAdminQueuedListing({ db, body: change });
  assert.deepEqual(update, { tagline: 'Clearer tagline', description: 'New description' });
  assert.deepEqual(ops, [['id',id],['status','queued'],['tagline','Original'],['description',null]]);
  assert.equal(result.record.queue_release_date, row.queue_release_date);
  assert.equal(result.record.created_at, row.created_at);
  assert.notEqual(result.revision, revision);
  for (const key of ['status', 'created_at', 'queue_release_date', 'is_paid', 'url', 'user_id', 'total_points', 'slug']) {
    await assert.rejects(saveAdminQueuedListing({ db, body: { id, revision, patch: { [key]: 'unwanted' } } }), { status: 400 });
  }
  await assert.rejects(saveAdminQueuedListing({ db, body: { ...change, revision: 'stale' } }), { status: 409 });
  released = true;
  await assert.rejects(saveAdminQueuedListing({ db, body: change }), { status: 409 });
});

test('Queued details and saves cannot run unsigned', async () => {
  const handler = makeAdminHandler({
    env: { DIGIVATED_ADMIN_ORIGIN: 'https://owner.test', DIGIVATED_ADMIN_PASSWORD_HASH: 'scrypt:' + 'a'.repeat(32) + ':' + 'b'.repeat(128), DIGIVATED_ADMIN_SESSION_SECRET: 'c'.repeat(64) },
    redis: () => assert.fail('A missing session should not query Redis'),
    wallDb: { from: () => assert.fail('A missing session should not query listings') },
  });
  const res = { setHeader() {}, end() {} };
  await handler({ method: 'GET', url: '/api/admin?action=wall-queue-detail', headers: {} }, res);
  assert.equal(res.statusCode, 401);
  await handler({ method: 'POST', url: '/api/admin', headers: {origin:'https://owner.test','content-type':'application/json'}, body: {action:'wall-queue-save'} }, res);
  assert.equal(res.statusCode, 401);
});
