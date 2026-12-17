import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWall } from '../server/admin-wall.mjs';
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
    ['order', 'created_at', { ascending: false }], ['order', 'id', { ascending: false }], ['range', 25, 50]]);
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
