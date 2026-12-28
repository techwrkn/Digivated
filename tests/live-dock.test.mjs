import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { handleWall } from '../server/v2-api.mjs';

const maker = '01000000-0000-4000-8000-000000000001';
const folder = new URL('../supabase/migrations/', import.meta.url);
const fetched = globalThis.fetch;
const environment = { ...process.env };
let db;

const live = async () => (await db.query('SELECT digivated_v2_live() AS result')).rows[0].result;
const add = async (slug, more = {}) => {
  const { status = 'active', launched = 'now()' } = more;
  return (await db.query(`INSERT INTO listings(user_id,slug,name,tagline,url,status,launched_at) VALUES ($1,$2,$2,'Made for makers','https://example.com',$3,${launched}) RETURNING id`, [maker, slug, status])).rows[0].id;
};
let entry = 0;
const point = (listing, bucket, points, { at = 'now()', until = 'NULL', revoked = false } = {}) =>
  db.query(`INSERT INTO point_ledger(listing_id,bucket,points,source_ref,created_at,expires_at,is_revoked) VALUES ($1,$2,$3,$4,${at},${until},$5)`, [listing, bucket, points, 'test:' + ++entry, revoked]);
const names = list => list.map(item => item.slug);

before(async () => {
  db = new PGlite();
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
  for (const name of (await readdir(folder)).filter(name => /_digivated_v2/.test(name) && !/_logos/.test(name)).sort()) {
    await db.exec(await readFile(new URL(name, folder), 'utf8'));
  }
  await db.query('INSERT INTO digivated_v2_users(id) VALUES ($1)', [maker]);
});
after(async () => {
  globalThis.fetch = fetched;
  process.env = environment;
  await db.close();
});

test('an empty Floor gives empty lists, not missing ones', async () => {
  assert.deepEqual(await live(), { activity: [], today: [], fresh: [], fresh_today: 0, upvoted: [], clicked: [], expiring: [], products: 0, clicks: 0 });
});

test('each list follows the rules of the board', async () => {
  const a = await add('alpha');
  const b = await add('beta', { launched: "now() - interval '3 days'" });
  const gone = await add('gone', { status: 'paused' });

  // Two visitors on one day are one line. Taken back, expired and unlisted points never show.
  await point(a, 'referral_visit', 1, { until: "now() + interval '30 days'" });
  await point(a, 'referral_visit', 1, { until: "now() + interval '30 days'" });
  await point(b, 'upvote', 3, { at: "now() - interval '2 days'" });
  await point(b, 'upvote', 50, { revoked: true });
  await point(a, 'feedback', 40, { at: "now() - interval '40 days'", until: "now() - interval '1 hour'" });
  await point(gone, 'upvote', 90);
  // Beta loses two points in five days and more later: only the next day is named.
  await point(b, 'referral_visit', 1, { at: "now() - interval '25 days'", until: "date_trunc('day', now(), 'UTC') + interval '5 days 1 hour'" });
  await point(b, 'referral_visit', 1, { at: "now() - interval '25 days'", until: "date_trunc('day', now(), 'UTC') + interval '5 days 2 hours'" });
  await point(b, 'referral_visit', 1, { at: "now() - interval '20 days'", until: "date_trunc('day', now(), 'UTC') + interval '10 days'" });
  await db.query(`INSERT INTO digivated_v2_daily_clicks VALUES
    ((now() AT TIME ZONE 'UTC')::date, $1, 4), ((now() AT TIME ZONE 'UTC')::date - 5, $2, 6), ((now() AT TIME ZONE 'UTC')::date - 45, $1, 99), ((now() AT TIME ZONE 'UTC')::date, $3, 70)`, [a, b, gone]);

  const now = await live();
  assert.deepEqual([now.activity[0].slug, now.activity[0].bucket, now.activity[0].value], ['alpha', 'referral_visit', 2]);
  assert.equal(now.activity.some(item => item.slug === 'gone' || item.value >= 40), false);
  assert.deepEqual(now.today.map(item => [item.slug, item.value]), [['alpha', 2]]);
  const board = (await db.query("SELECT digivated_v2_board('today',NULL,NULL,0) AS result")).rows[0].result;
  assert.deepEqual(now.today.map(item => [item.slug, item.value]), board.map(item => [item.slug, item.today_points]), 'the same order and points as Today on the board');
  assert.deepEqual(names(now.fresh), ['alpha', 'beta']);
  assert.equal(now.fresh_today, 1);
  assert.deepEqual(now.upvoted.map(item => [item.slug, item.value]), [['beta', 3]]);
  assert.deepEqual(now.clicked.map(item => [item.slug, item.value]), [['beta', 6], ['alpha', 4]], 'only the last 30 days count');
  assert.deepEqual([now.expiring[0].slug, now.expiring[0].value], ['beta', 2]);
  assert.equal(now.products, 2);
  // Nothing about the people behind the points leaves the database.
  assert.doesNotMatch(JSON.stringify(now), /user_id|visitor_hash|source_ref|amount|"id"/);
});

test('every list stops at six', async () => {
  for (let n = 0; n < 9; n++) await point(await add('many-' + n), 'upvote', n + 1);
  const now = await live();
  for (const name of ['activity', 'today', 'fresh', 'upvoted']) assert.equal(now[name].length, 6, name);
  assert.equal(now.upvoted[0].slug, 'many-8');
  assert.equal(now.fresh_today, 10);
});

test('only the server can read it', async () => {
  const { rows } = await db.query(`SELECT role, has_function_privilege(role, 'public.digivated_v2_live()', 'execute') AS allowed FROM unnest(ARRAY['anon','authenticated','service_role']) role`);
  assert.deepEqual(rows.map(row => row.allowed), [false, false, true]);
});

test('visitors share one answer for a minute, and a failure is never kept', async () => {
  process.env.DIGIVATED_V2_SUPABASE_URL = 'https://floor.supabase.co';
  process.env.DIGIVATED_V2_SUPABASE_SECRET_KEY = 'test';
  const call = async () => {
    const res = { headers: {}, setHeader(name, value) { this.headers[name] = value; }, end(text) { this.body = JSON.parse(text); this.writableEnded = true; } };
    await handleWall({ method: 'GET', url: '/api/wall?view=live', headers: {} }, res);
    return res;
  };
  globalThis.fetch = async input => {
    assert.match(String(input), /\/rest\/v1\/rpc\/digivated_v2_live$/);
    return Response.json(await live());
  };
  const good = await call();
  assert.equal(good.statusCode, 200);
  assert.equal(good.body.upvoted.length, 6);
  assert.match(good.headers['Cache-Control'], /^public,.*s-maxage=60/);
  globalThis.fetch = async () => Response.json({ message: 'no such function', code: 'PGRST202' }, { status: 404 });
  const bad = await call();
  assert.equal(bad.statusCode, 503);
  assert.equal(bad.headers['Cache-Control'], 'private, no-store');
});
