import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { handleWall } from '../server/v2-api.mjs';
import { makeBadgeHandler } from '../server/badge.mjs';

const maker = '01000000-0000-4000-8000-000000000001';
const fan = '02000000-0000-4000-8000-000000000002';
const id = index => '0a000000-0000-4000-8000-' + String(index).padStart(12, '0');
const folder = new URL('../supabase/migrations/', import.meta.url);

async function database() {
  const db = new PGlite();
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
  // Logo storage lives in Supabase itself, not in these tables.
  const names = (await readdir(folder)).filter(name => /_digivated_v2/.test(name) && !/_logos/.test(name)).sort();
  for (const name of names) await db.exec(await readFile(new URL(name, folder), 'utf8'));
  await db.query('INSERT INTO digivated_v2_users(id) VALUES ($1)', [maker]);
  const add = async slug => (await db.query(
    "INSERT INTO listings(user_id,slug,name,tagline,url,status) VALUES ($1,$2,$2,'Made for makers','https://example.com','active') RETURNING id", [maker, slug])).rows[0].id;
  const vote = async (actor, target, wanted = true, visitor = null) =>
    (await db.query('SELECT digivated_v2_upvote($1,$2,$3,$4) AS result', [actor, target, wanted, visitor])).rows[0].result;
  const board = async slug => (await db.query("SELECT digivated_v2_board('all',NULL,$1,0) AS result", [slug])).rows[0].result[0];
  return { db, add, vote, board };
}

test('each upvote is one earned point, once per account, and can be taken back', async t => {
  const { db, add, vote, board } = await database();
  t.after(() => db.close());
  const target = await add('sample');

  assert.deepEqual(await vote(fan, target), { upvoted: true, upvotes: 1, total_points: 1, today_points: 1 });
  assert.equal((await vote(fan, target)).upvotes, 1, 'a repeated tap adds nothing');
  assert.equal((await vote(id(1), target)).total_points, 2);

  const live = await board('sample');
  assert.deepEqual([live.upvotes, live.earned, live.total_points, live.lifetime_points], [2, 2, 2, 2]);
  assert.equal(live.purchased + live.subscription + live.earned + live.badge, live.total_points, 'the breakdown adds up');

  assert.deepEqual(await vote(fan, target, false), { upvoted: false, upvotes: 1, total_points: 1, today_points: 1 });
  assert.equal((await vote(fan, target, false)).upvotes, 1);
  assert.equal((await vote(fan, target)).total_points, 2);
  const ledger = (await db.query("SELECT count(*)::int AS n FROM point_ledger WHERE source_ref = $1", ['upvote:' + target + ':' + fan])).rows[0].n;
  assert.equal(ledger, 1, 'toggling reuses one ledger row');
});

test('upvotes reject own products, shared devices, closed listings and vote floods', async t => {
  const { db, add, vote } = await database();
  t.after(() => db.close());
  const target = await add('sample');
  await assert.rejects(vote(maker, target), /your own product/);
  await db.query('SELECT digivated_v2_note_visitor($1,$2)', [maker, 'maker-device']);
  await assert.rejects(vote(fan, target, true, 'maker-device'), /your own product/);

  await vote(id(1), target, true, 'shared');
  await vote(id(2), target, true, 'shared');
  await assert.rejects(vote(id(3), target, true, 'shared'), /from your network/);

  await db.query("UPDATE listings SET status = 'paused' WHERE id = $1", [target]);
  await assert.rejects(vote(fan, target), /open for upvotes/);

  for (let index = 0; index < 30; index++) await vote(fan, await add('product-' + index));
  await assert.rejects(vote(fan, await add('one-more')), /30 upvotes today/);
});

test('the upvote endpoint requires an account', async () => {
  let body;
  const res = { headers: {}, setHeader(name, value) { this.headers[name] = value; }, end(text) { body = JSON.parse(text); this.writableEnded = true; } };
  await handleWall({ method: 'POST', url: '/api/wall?view=upvote', headers: {} }, res);
  assert.equal(res.statusCode, 401);
  assert.match(body.error, /Sign in/);
});

test('restored upvotes count once, stay off Today and add to new votes', async t => {
  const { db, add, vote, board } = await database();
  t.after(() => db.close());
  const target = await add('maczentra');
  await db.query("UPDATE listings SET legacy_ref = '0964eafb-d233-4a85-8b7f-cdfbf4999d24', created_at = now() - interval '30 days' WHERE id = $1", [target]);
  const restore = await readFile(new URL('20261222192228_digivated_v2_restore_upvotes.sql', folder), 'utf8');
  await db.exec(restore);
  await db.exec(restore);
  const live = await board('maczentra');
  assert.deepEqual([live.upvotes, live.earned, live.total_points, live.today_points], [9, 9, 9, 0]);
  assert.deepEqual(await vote(fan, target), { upvoted: true, upvotes: 10, total_points: 10, today_points: 1 });
  assert.equal((await vote(fan, target, false)).upvotes, 9);
});

test('an embed badge shows the same rank as The Floor, and follows it', async t => {
  const { db, add, vote } = await database();
  const fetched = globalThis.fetch;
  t.after(() => { globalThis.fetch = fetched; return db.close(); });
  const first = await add('first');
  const second = await add('second');
  await vote(id(1), first);

  // Only the network is replaced: the badge runs its real lookup against the real ranking function.
  globalThis.fetch = async (input, init) => {
    assert.match(String(input), /^https:\/\/floor\.supabase\.co\/rest\/v1\/rpc\/digivated_v2_board$/);
    const { mode, category, product_slug: slug, page_offset: offset } = JSON.parse(init.body);
    const result = (await db.query('SELECT digivated_v2_board($1,$2,$3,$4) AS result', [mode, category, slug, offset])).rows[0].result;
    return new Response(JSON.stringify(result), { headers: { 'content-type': 'application/json' } });
  };
  const handler = makeBadgeHandler({ env: { DIGIVATED_V2_SUPABASE_URL: 'https://floor.supabase.co', DIGIVATED_V2_SUPABASE_SECRET_KEY: 'test' } });
  const title = slug => new Promise(resolve => {
    void handler({ method: 'GET', url: `/badge/${slug}.svg?style=rank`, headers: {} },
      { setHeader() {}, end: body => resolve(/<title>([^<]*)/.exec(body)[1]) });
  });
  assert.equal(await title('first'), '#1 on Digivated');
  assert.equal(await title('second'), '#2 on Digivated');
  await vote(id(1), second);
  await vote(id(2), second);
  assert.equal(await title('second'), '#1 on Digivated', 'a climb shows up without new code on the maker’s site');
  assert.equal(await title('missing'), 'Find us on Digivated');
  await db.query("UPDATE listings SET status = 'paused' WHERE id = $1", [first]);
  assert.equal(await title('first'), 'Find us on Digivated', 'a listing that is not live has no rank');
});
