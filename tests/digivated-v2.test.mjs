import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { listingReport, handleCron, handleListings, handleSnipe, handleWall } from '../server/v2-api.mjs';
import { checkoutOffer, handleCheckout, handlePayment } from '../server/v2-payments.mjs';
import { hasBadge } from '../server/v2-badge.mjs';
import { networkPrefix } from '../server/v2-store.mjs';

const alice = '01000000-0000-4000-8000-000000000001';
const bob = '02000000-0000-4000-8000-000000000002';
const carol = '03000000-0000-4000-8000-000000000003';

test('checkout pricing is server-owned and every offer uses the advertised amount', () => {
  const requestId = crypto.randomUUID();
  for (const [kind, fields, amount, points] of [
    ['instant_launch', {}, 100, 10],
    ['boost', { points: 11 }, 110, 11],
    ['wallet_topup', { amount: 500 }, 500, 55],
    ['always_on_today', {}, 300, 0],
    ['sponsor_slot', { dofollow: true }, 500, 0],
    ['streak_freeze', {}, 50, 0],
  ]) {
    const offer = checkoutOffer({ kind, listing: alice, requestId, ...fields });
    assert.equal(offer.amount, amount);
    assert.equal(offer.points, points);
  }
  assert.throws(() => checkoutOffer({ kind: 'boost', listing: alice, requestId, points: 9 }), /between 10/);
  assert.throws(() => checkoutOffer({ kind: 'wallet_topup', requestId, amount: 300 }), /Choose a/);
});

test('badge verification requires an actual anchor for the listing', () => {
  const href = 'https://digivated.com/p/example';
  assert.equal(hasBadge('<A href="' + href + '/">Link</A>', 'example'), true);
  assert.equal(hasBadge('<!-- <a href="' + href + '">Text</a> -->', 'example'), false);
  assert.equal(hasBadge('<a href="https://digivated.com.evil.example/p/example">Link</a>', 'example'), false);
  assert.equal(hasBadge('<a href="' + href + '-other">Link</a>', 'example'), false);
});

test('badges installed before The Floor still count for the imported listing', () => {
  const legacy = '9992ff29-46ed-41e0-a5b8-a73dd20db5e7';
  const badge = '<a href="https://digivated.com/projects/listing/' + legacy + '" data-digivated-project="' + legacy + '">[ listed on Digivated ]</a>';
  assert.equal(hasBadge(badge, 'example', legacy), true);
  assert.equal(hasBadge(badge, 'example'), false);
  assert.equal(hasBadge(badge, 'example', '14333124-c7e2-4731-85df-3f62be4d4ffb'), false);
  assert.equal(hasBadge(badge, 'example', '../p/example'), false);
});

async function migrate(db) {
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
  // The owner desk joins Supabase's auth table, which PGlite does not have.
  await db.exec('CREATE SCHEMA IF NOT EXISTS auth; CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz, created_at timestamptz, last_sign_in_at timestamptz, raw_user_meta_data jsonb);');
  for (const name of [
    '20261216174226_digivated_v2', '20261216174349_digivated_v2_actions',
    '20261216174430_digivated_v2_read', '20261216174433_digivated_v2_launch_quote', '20261217032843_digivated_v2_verify', '20261217041509_digivated_v2_own_clicks', '20261217042319_digivated_v2_verify_limits', '20261218025250_digivated_v2_visitor_cap', '20261218030044_digivated_v2_disputes', '20261219032519_digivated_v2_floor_stats', '20261219035535_digivated_v2_lifetime_points', '20261219153200_digivated_v2_five_free_launches',
    '20261219212820_digivated_v2_sponsor_click', '20261219222207_digivated_v2_earliest_free_slot', '20261220230122_digivated_v2_legacy_taglines', '20261225093033_three_included_projects', '20261225093842_private_owner_launch_desk', '20261225150836_digivated_v2_owner_confirms', '20261227193411_ten_free_launches', '20261227195333_one_free_launch_per_maker_per_day',
  ]) {
    await db.exec(await readFile(new URL('../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8'));
  }
}

test('free launches fill ten slots per day and a cron retry cannot exceed the cap', async () => {
  const db = new PGlite();
  try {
    await migrate(db);
    const action = async (op, actor = null, input = {}) =>
      (await db.query('SELECT digivated_v2_action($1, $2, $3) AS result', [op, actor, JSON.stringify(input)])).rows[0].result;
    const maker = index => `040000${String(index).padStart(2, '0')}-0000-4000-8000-000000000004`;
    const submit = index => action('submit', maker(index), {
      name: 'Queue ' + index, slug: 'queue-' + index, tagline: 'Made for makers', url: 'https://example.com', category: 'ai',
    });
    const launchQuote = async () => (await db.query('SELECT digivated_v2_launch_quote() AS quote')).rows[0].quote;
    const queue = [];
    for (let index = 0; index < 11; index++) queue.push(await submit(index));
    assert.equal(new Set(queue.slice(0, 10).map(item => item.queue_release_date)).size, 1);
    assert.ok(queue[10].queue_release_date > queue[9].queue_release_date);
    const quote = await launchQuote();
    assert.equal(quote.date, queue[10].queue_release_date);
    assert.equal(quote.capacity, 10);
    assert.equal(quote.booked, 1);

    await db.exec('BEGIN');
    // The owner desk honours the same cap: day one is full, day two has room.
    const schedule = (id, date) => db.query("SELECT owner_listing_change($1, '{}', 'schedule', $2) AS result", [id, date]);
    await schedule(queue[0].id, queue[10].queue_release_date);
    await schedule(queue[10].id, queue[1].queue_release_date);
    await assert.rejects(schedule(queue[0].id, queue[1].queue_release_date), /open spot/);
    await db.exec('ROLLBACK');

    await db.exec('BEGIN');
    // A later booking must not hide an opening on an earlier release date.
    await db.query('UPDATE listings SET queue_release_date = queue_release_date + 3 WHERE id = $1', [queue[9].id]);
    assert.equal((await launchQuote()).date, queue[0].queue_release_date);
    assert.equal((await launchQuote()).booked, 9);
    assert.equal((await submit(11)).queue_release_date, queue[0].queue_release_date);
    assert.equal((await launchQuote()).date, queue[10].queue_release_date);
    await db.exec('ROLLBACK');

    await db.exec("UPDATE listings SET queue_release_date = (now() AT TIME ZONE 'UTC')::date");
    assert.equal((await launchQuote()).date, queue[10].queue_release_date);
    assert.equal((await launchQuote()).booked, 1);
    assert.equal((await action('release-queue')).released, 10);
    assert.equal((await action('release-queue')).released, 0);
    assert.equal((await launchQuote()).date, queue[0].queue_release_date);
    assert.equal((await launchQuote()).booked, 1);
    const { rows } = await db.query("SELECT status, count(*)::int AS total FROM listings GROUP BY status ORDER BY status");
    assert.deepEqual(rows, [{ status: 'queued', total: 1 }, { status: 'active', total: 10 }]);
  } finally {
    await db.close();
  }
});

test('a maker gets one free launch per day and other makers fill the gaps', async () => {
  const db = new PGlite();
  try {
    await migrate(db);
    let index = 0;
    const submit = async actor => (await db.query("SELECT digivated_v2_action('submit', $1, $2) AS result", [actor, JSON.stringify({
      name: 'Spread ' + ++index, slug: 'spread-' + index, tagline: 'Made for makers', url: 'https://example.com', category: 'ai',
    })])).rows[0].result;
    const quote = async maker => (await db.query('SELECT digivated_v2_launch_quote($1) AS quote', [maker])).rows[0].quote;
    const days = date => Math.round((Date.parse(date) - Date.parse(new Date().toISOString().slice(0, 10))) / 864e5);
    const mine = [await submit(alice), await submit(alice), await submit(alice)];
    assert.deepEqual(mine.map(item => days(item.queue_release_date)), [1, 2, 3]);
    assert.equal(days((await quote(alice)).date), 4);
    assert.equal(days((await quote(null)).date), 1);
    assert.equal(days((await submit(bob)).queue_release_date), 1);

    // Fill day one: the next maker moves to day two, and Bob skips to it as well.
    for (let other = 0; other < 8; other++) await submit(`050000${String(other).padStart(2, '0')}-0000-4000-8000-000000000005`);
    assert.deepEqual([days((await quote(carol)).date), (await quote(carol)).booked], [2, 1]);
    assert.equal(days((await submit(bob)).queue_release_date), 2);

    // Restoring a paused listing follows the same rule.
    const change = async (id, command) => (await db.query("SELECT owner_listing_change($1, '{}', $2) AS result", [id, command])).rows[0].result;
    await change(mine[0].id, 'pause');
    await submit(carol);
    assert.equal(days((await change(mine[0].id, 'restore')).date), 4);
  } finally {
    await db.close();
  }
});

test('migrations, wallet, reviews, referrals and scheduled rewards run as Postgres transactions', async () => {
  const db = new PGlite();
  try {
    await migrate(db);
    const sql = async (query, params) => (await db.query(query, params)).rows;
    const action = async (op, actor = null, input = {}) =>
      (await sql('SELECT digivated_v2_action($1, $2, $3) AS result', [op, actor, JSON.stringify(input)]))[0].result;
    const submit = (actor, slug) => action('submit', actor, { name:slug, slug, tagline:'Made for makers', url:'https://example.com', category:'ai' });
    const checkout = (actor, mode, listing, amount, points = 0, extra = {}) =>
      action('checkout', actor, { mode, listing, amount, points, requestId:crypto.randomUUID(), ...extra });
    const paid = (order, source, extra = {}) => action('payment', null, { checkout:order.id, source, amount:order.amount_cents, ...extra });
    const scores = id => sql('SELECT total_points, permanent_points, today_points, status, rating_count, outbound_clicks FROM listings WHERE id = $1', [id]).then(x => x[0]);

    const first = await submit(alice, 'first');
    const second = await submit(bob, 'second');
    const third = await submit(carol, 'third');
    assert.equal(first.queue_release_date, second.queue_release_date);
    const launch = await checkout(alice, 'instant_launch', first.id, 100, 10);
    await paid(launch, 'checkout:first', {intent:'pi_launch'});
    await paid(launch, 'checkout:first', {intent:'pi_launch'});
    assert.equal((await scores(first.id)).total_points, 10);
    await paid(await checkout(bob, 'instant_launch', second.id, 100, 10), 'checkout:second');

    const purchase = await checkout(bob, 'wallet_topup', null, 200, 20);
    await paid(purchase, 'checkout:wallet', {intent:'pi_wallet'});
    await paid(purchase, 'checkout:wallet', {intent:'pi_wallet'});
    const snipe = { listing: second.id, competitor:'first', points:1, requestId:crypto.randomUUID() };
    await action('snipe', bob, snipe);
    await action('snipe', bob, snipe);
    assert.equal((await sql('SELECT wallet_points FROM digivated_v2_users WHERE id = $1', [bob]))[0].wallet_points, 19);
    assert.equal((await scores(second.id)).total_points, 11);

    // Bob's own device (seen while signed in) never earns his product visitor points.
    await sql('SELECT digivated_v2_note_visitor($1, $2)', [bob, 'bob-device']);
    const click = (listing, visitor) => sql('SELECT digivated_v2_referral($1, $2) AS result', [listing, visitor]).then(x => x[0].result);
    assert.deepEqual(await click(second.id, 'bob-device'), { own: true });
    assert.equal((await scores(second.id)).outbound_clicks, 0);
    assert.equal((await scores(second.id)).total_points, 11);
    for (let i = 0; i < 2; i++) await click(second.id, 'visitor-test');
    assert.equal((await scores(second.id)).outbound_clicks, 2);
    assert.equal((await scores(second.id)).total_points, 12);
    await action('review', alice, { listing:second.id, rating:5, body:'A useful tool with clear copy and a thoughtful experience for independent makers.', visitor:'visitor-test' });
    assert.equal((await scores(first.id)).total_points, 12);
    assert.equal((await scores(second.id)).rating_count, 1);
    await assert.rejects(action('review', bob, { listing:second.id }), /another maker/);
    const reviewId = (await sql('SELECT id FROM feedback_reviews LIMIT 1'))[0].id;
    const days = n => new Date(Date.now() - n * 86400000).toISOString();
    const verify = (actor, id = reviewId, created = days(10)) =>
      sql('SELECT digivated_v2_verify($1, $2, $3) AS result', [actor, id, created]).then(x => x[0].result);
    await assert.rejects(verify(alice), /own feedback/);
    // The product's own maker can confirm it, and the reviewer still earns one point only once.
    assert.deepEqual(await verify(bob), { verified: 1, added: true });
    await assert.rejects(verify(carol), /Launch a product/);
    await sql("UPDATE listings SET status = 'active' WHERE id = $1", [third.id]);
    await assert.rejects(verify(carol, reviewId, days(1)), /3 days old/);
    await assert.rejects(verify(carol, reviewId, null), /3 days old/);
    assert.deepEqual(await verify(carol), { verified: 2, added: true });
    assert.deepEqual(await verify(carol), { verified: 2, added: false });
    assert.equal((await scores(first.id)).total_points, 13);
    // Any two makers can verify at most two pieces of each other's feedback a month, both ways.
    const extra = id => sql(`INSERT INTO feedback_reviews(reviewer_user_id, reviewer_listing_id, target_listing_id, rating, body)
      VALUES ($1, $2, $3, 5, $4) RETURNING id`, [alice, first.id, id, 'x'.repeat(80)]).then(x => x[0].id);
    const onFirst = await extra(first.id);
    const onThird = await extra(third.id);
    await verify(bob, onFirst);
    await assert.rejects(verify(bob, onThird), /already verified each other/);
    assert.equal((await verify(bob, onFirst)).added, false);
    const bobReview = (await sql(`INSERT INTO feedback_reviews(reviewer_user_id, reviewer_listing_id, target_listing_id, rating, body)
      VALUES ($1, $2, $3, 4, $4) RETURNING id`, [bob, second.id, third.id, 'y'.repeat(80)]))[0].id;
    await assert.rejects(verify(alice, bobReview), /already verified each other/);
    const referralPurchase = await checkout(alice, 'boost', first.id, 100, 10, { visitor:'visitor-test' });
    await paid(referralPurchase, 'checkout:referred', {intent:'pi_boost'});
    assert.equal((await scores(second.id)).total_points, 17);

    await action('badge', bob, { listing:second.id, url:'https://example.com', found:true });
    assert.equal((await scores(second.id)).total_points, 47);
    for (let i = 0; i < 7; i++) {
      await sql("UPDATE listings SET badge_last_checked_at = now() - interval '1 day' WHERE id = $1", [second.id]);
      await action('badge', null, { listing:second.id, url:'https://example.com', found:false });
    }
    assert.equal((await scores(second.id)).total_points, 17);
    assert.equal((await sql("SELECT is_revoked FROM point_ledger WHERE bucket = 'badge_bonus'"))[0].is_revoked, true);

    const subscription = await checkout(bob, 'always_on_today', second.id, 300);
    await paid(subscription, 'invoice:daily', { renewal:true, intent:'pi_daily', periodStart:new Date(Date.now()-86400000).toISOString(), version:2, status:'active', subscription:'sub_daily', periodEnd:new Date(Date.now() + 604800000).toISOString() });
    await action('daily-subs');
    await action('daily-subs');
    assert.equal((await scores(second.id)).total_points, 18);
    const sponsor = await checkout(bob, 'sponsor_slot', second.id, 500, 0, { dofollow:true });
    await paid(sponsor, 'invoice:sponsor', { renewal:true, intent:'pi_sponsor', periodStart:new Date(Date.now()-86400000).toISOString(), version:2, status:'active', subscription:'sub_sponsor', periodEnd:new Date(Date.now() + 604800000).toISOString() });
    assert.equal((await sql('SELECT is_dofollow FROM sponsor_slots'))[0].is_dofollow, true);
    assert.equal((await scores(second.id)).total_points, 18);
    const [{ id: sponsorId }] = await sql('SELECT id FROM sponsor_slots');
    const sponsorClick = visitor => sql('SELECT digivated_v2_sponsor_click($1, $2)', [sponsorId, visitor]);
    const beforeAd = await scores(second.id);
    await sponsorClick('bob-device');
    assert.deepEqual(await scores(second.id), beforeAd);
    await sponsorClick('ad-visitor');
    await sponsorClick('ad-visitor');
    await click(second.id, 'ad-visitor');
    await sponsorClick('another-ad-visitor');
    const afterAd = await scores(second.id);
    assert.equal(afterAd.total_points, beforeAd.total_points + 2);
    assert.equal(afterAd.outbound_clicks, beforeAd.outbound_clicks + 4);
    await db.exec('BEGIN');
    await sql("UPDATE sponsor_slots SET starts_at = now() - interval '2 days', ends_at = now() - interval '1 day' WHERE id = $1", [sponsorId]);
    await sponsorClick('expired-ad-visitor');
    assert.deepEqual(await scores(second.id), afterAd);
    await db.exec('ROLLBACK');
    const freeze = await checkout(bob, 'streak_freeze', null, 50);
    await paid(freeze, 'checkout:freeze', {intent:'pi_freeze'});
    const streak = await action('streak', bob);
    assert.ok(streak.frozen_until);
    assert.ok(streak.assigned_ids.includes(first.id));
    await action('discovery_visit', bob, { listing:first.id, mode:'visit' });
    const rated = await action('discovery_visit', bob, { listing:first.id, mode:'rating', rating:5 });
    assert.equal(rated.banked_points, 1);

    await sql("UPDATE listings SET queue_release_date = CURRENT_DATE WHERE id = $1", [third.id]);
    await action('release-queue');
    assert.equal((await scores(third.id)).status, 'active');
    await sql("UPDATE listings SET free_expires_at = now() - interval '1 day' WHERE id = $1", [third.id]);
    await action('reap-free');
    assert.equal((await scores(third.id)).status, 'deleted');
    await action('daily-snapshot');
    await action('daily-snapshot');
    assert.equal((await sql('SELECT count(*)::int AS count FROM daily_snapshots'))[0].count, 1);
    await action('prune-expired');
    await sql(`INSERT INTO point_ledger(listing_id,bucket,points,source_ref,expires_at,is_revoked) VALUES
      ($1,'referral_visit',7,'expired-history',now()-interval '1 day',false),
      ($1,'referral_visit',9,'revoked-history',NULL,true)`, [first.id]);
    const result = await sql("SELECT digivated_v2_board('all', NULL, NULL, 0) AS board");
    assert.equal(result[0].board[0].slug, 'first');
    assert.equal(result[0].board[1].rank, 2);
    assert.equal(result[0].board[0].lifetime_points, result[0].board[0].total_points + 7);

    // Even if a stored score lags expiry, the public totals follow the live board.
    await sql('UPDATE listings SET total_points = 999 WHERE id = $1', [first.id]);
    const [{ stats }] = await sql('SELECT digivated_v2_floor_stats() AS stats');
    assert.deepEqual(stats, {
      products: 2, makers: 2,
      lifetime_points: result[0].board.reduce((sum, item) => sum + item.lifetime_points, 0),
      points: result[0].board.reduce((sum, item) => sum + item.total_points, 0),
      clicks: result[0].board.reduce((sum, item) => sum + item.outbound_clicks, 0),
    });

    for (let i = 0; i < 101; i++) await click(first.id, 'cap-test-' + i);
    const visitorPoints = await sql("SELECT sum(points)::int AS total FROM point_ledger WHERE listing_id = $1 AND bucket = 'referral_visit'", [first.id]);
    assert.equal(visitorPoints[0].total, 100);

    const change = (kind, outcome) => action('dispute',null,{intent:'pi_'+kind,dispute:'dp_'+kind,outcome});
    const field = async query => Object.values((await sql(query))[0])[0];
    for (const [kind,query,held,restored] of [
      ['launch', "SELECT status FROM listings WHERE slug='first'", 'queued', 'active'],
      ['daily', "SELECT status FROM daily_subscriptions", 'disputed', 'active'],
      ['sponsor', "SELECT is_active FROM sponsor_slots", false, true],
      ['freeze', "SELECT frozen_until IS NULL AS missing FROM discovery_streaks WHERE user_id='"+bob+"'", true, false],
      ['boost', "SELECT is_revoked FROM point_ledger WHERE bucket='referral_buyer'", true, false],
    ]) {
      await change(kind,'open');
      assert.equal(await field(query),held);
      await change(kind,'won');
      assert.equal(await field(query),restored);
    }
    const dispute = (outcome) => action('dispute', null, {intent:'pi_wallet', dispute:'dp_wallet', outcome});
    const walletBalance = async () => (await sql('SELECT wallet_points FROM digivated_v2_users WHERE id=$1',[bob]))[0].wallet_points;
    const balance = await walletBalance();
    const beforeHold = (await scores(second.id)).total_points;
    await dispute('open');
    assert.equal(await walletBalance(),0);
    assert.ok((await scores(second.id)).total_points < beforeHold);
    await dispute('open');
    await dispute('won');
    await dispute('open');
    assert.equal(await walletBalance(),balance);
    assert.equal((await scores(second.id)).total_points,beforeHold);

    await db.exec('SET ROLE anon');
    await assert.rejects(sql('SELECT * FROM wallet_transactions'), /permission denied/);
    await assert.rejects(sql("SELECT digivated_v2_action('release-queue', NULL, '{}'::jsonb)"), /permission denied/);
  } finally {
    await db.close();
  }
});

test('HTTP checkout, signed payment and snipe share the same persistent ledger', async t => {
  const db = new PGlite();
  await migrate(db);
  t.after(() => db.close());

  const routes = {
    '/api/listings': handleListings,
    '/api/checkout': handleCheckout,
    '/api/webhooks/payments': handlePayment,
    '/api/wallet/snipe': handleSnipe,
    '/api/wall': handleWall,
    '/api/cron/release-queue': handleCron('release-queue'),
  };
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    void routes[path](req, res);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const secret = 'whsec_digivatedfixture';
  const variables = {
    COMMUNITY_SUPABASE_URL: 'https://auth-fixture.supabase.co',
    COMMUNITY_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    DIGIVATED_V2_SUPABASE_URL: 'https://db-fixture.supabase.co',
    DIGIVATED_V2_SUPABASE_SECRET_KEY: 'sb_secret_fixture',
    DIGIVATED_V2_STRIPE_SECRET_KEY: 'sk_test_fixture',
    DIGIVATED_V2_STRIPE_WEBHOOK_SECRET: secret,
    DIGIVATED_V2_ORIGIN: origin,
    CRON_SECRET: 'fixture-cron',
  };
  for (const [name, value] of Object.entries(variables)) {
    const original = process.env[name];
    process.env[name] = value;
    t.after(() => { if (original === undefined) delete process.env[name]; else process.env[name] = original; });
  }
  const token = (id, email) => 'header.' + Buffer.from(JSON.stringify({sub:id,email,amr:[{method:'password'}]})).toString('base64url') + '.signature';
  const users = new Map([[alice,'alice@example.com'],[bob,'bob@example.com']]);
  const sessions = new Map();
  const uploads = [];
  const realFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (url.hostname === 'auth-fixture.supabase.co') {
      const matches = [...users].find(([id,email]) => req.headers.get('authorization') === 'Bearer ' + token(id, email));
      if (!matches) return new Response(null, {status:401});
      return Response.json({id:matches[0],email:matches[1],email_confirmed_at:new Date().toISOString()});
    }
    if (url.hostname === 'db-fixture.supabase.co') {
      assert.equal(req.headers.get('apikey'), 'sb_secret_fixture');
      if (url.pathname.startsWith('/storage/v1/object/wall-logos/')) {
        uploads.push({path:url.pathname, type:req.headers.get('content-type')});
        return Response.json({Key:url.pathname.slice('/storage/v1/object/'.length), Id:crypto.randomUUID()});
      }
      const input = await req.json();
      const rpc = {
        digivated_v2_action: ['SELECT digivated_v2_action($1,$2,$3) AS value',[input.operation,input.actor,JSON.stringify(input.input)]],
        digivated_v2_launch_quote: ['SELECT digivated_v2_launch_quote($1) AS value',[input.maker ?? null]],
      };
      const [sql, args] = rpc[url.pathname.split('/').at(-1)];
      try { return Response.json((await db.query(sql,args)).rows[0].value); }
      catch (error) { return Response.json({code:error.code,message:error.message}, {status:400}); }
    }
    assert.equal(req.url, 'https://api.stripe.com/v1/checkout/sessions');
    assert.equal(req.headers.get('authorization'), 'Bearer sk_test_fixture');
    const fields = new URLSearchParams(await req.text());
    const checkout = fields.get('metadata[digivated_v2_checkout]');
    const id = 'cs_test_' + checkout.replaceAll('-', '');
    sessions.set(id, {checkout, cents:Number(fields.get('line_items[0][price_data][unit_amount]'))});
    assert.equal(fields.get('mode'), 'payment');
    assert.match(fields.get('success_url'), /[?&]session_id=\{CHECKOUT_SESSION_ID\}/);
    return Response.json({status:'open',url:'https://checkout.stripe.com/c/pay/' + id});
  });

  const call = (path, {actor, body, headers = {}} = {}) => realFetch(origin + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Origin: origin,
      ...(body === undefined ? {} : {'Content-Type':'application/json'}),
      ...(actor ? {Authorization:'Bearer ' + token(actor, users.get(actor))} : {}),
      ...headers,
    },
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  const logoImage = 'data:image/png;base64,' + Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]).toString('base64');
  const launchFields = name => ({name,url:'https://example.com',tagline:'Real HTTP launch',category:'ai',logoImage});
  assert.equal((await call('/api/listings',{body:launchFields('Denied')})).status,401);
  // A logo upload is required, must be a real image, and no outside logo link is accepted.
  const { logoImage: _logo, ...noLogo } = launchFields('No logo');
  assert.equal((await call('/api/listings',{actor:alice,body:{...noLogo,logo:'https://example.com/logo.png'}})).status,400);
  assert.equal((await call('/api/listings',{actor:alice,body:{...noLogo,logoImage:'data:image/png;base64,' + Buffer.from('<svg onload=alert(1)>').toString('base64')}})).status,400);
  assert.equal(uploads.length,0);

  async function submit(actor, name) {
    const response = await call('/api/listings', {actor,body:launchFields(name)});
    assert.equal(response.status,200);
    const {listing} = await response.json();
    assert.equal(listing.status,'queued');
    return listing;
  }
  const first = await submit(alice, 'First product');
  assert.equal(uploads.length,1);
  assert.match(uploads[0].path,/^\/storage\/v1\/object\/wall-logos\/[0-9a-f-]{36}\.png$/);
  assert.equal(first.logo_url,'https://db-fixture.supabase.co/storage/v1/object/public' + uploads[0].path.slice('/storage/v1/object'.length));
  const second = await submit(bob, 'Second product');
  assert.equal(first.queue_release_date, second.queue_release_date);

  async function pay(actor, details, cents) {
    const checkout = await call('/api/checkout',{actor,body:{...details,requestId:crypto.randomUUID()}});
    assert.equal(checkout.status,200);
    const {url} = await checkout.json();
    const id = new URL(url).pathname.split('/').at(-1);
    const session = sessions.get(id);
    assert.equal(session.cents,cents);
    const event = JSON.stringify({livemode:false,type:'checkout.session.completed',data:{object:{
      id, payment_intent:'pi_'+id, mode:'payment', currency:'usd',payment_status:'paid',amount_total:cents,metadata:{digivated_v2_checkout:session.checkout},
    }}});
    const stamp = Math.floor(Date.now()/1000);
    const signature = createHmac('sha256',secret).update(stamp + '.' + event).digest('hex');
    const payload = {body:event,headers:{'Stripe-Signature':'t=' + stamp + ',v1=' + signature}};
    assert.equal((await call('/api/webhooks/payments',{body:event})).status,400);
    assert.equal((await call('/api/webhooks/payments',payload)).status,200);
    assert.equal((await call('/api/webhooks/payments',payload)).status,200);
  }
  await pay(alice,{kind:'instant_launch',listing:first.id},100);
  await pay(bob,{kind:'instant_launch',listing:second.id},100);
  await pay(bob,{kind:'wallet_topup',amount:200},200);

  const before = await call('/api/wall?view=queue');
  assert.equal((await before.json()).instantRank,3);
  const snipe = {listing:second.id,competitor:first.slug,points:1,requestId:crypto.randomUUID()};
  assert.equal((await call('/api/wallet/snipe',{actor:bob,body:snipe})).status,200);
  assert.equal((await call('/api/wallet/snipe',{actor:bob,body:snipe})).status,200);
  assert.equal((await call('/api/cron/release-queue')).status,401);
  assert.equal((await call('/api/cron/release-queue',{headers:{Authorization:'Bearer fixture-cron'}})).status,200);
  assert.deepEqual((await db.query('SELECT name, status, is_dofollow, total_points FROM listings ORDER BY total_points DESC')).rows,[
    {name:'Second product',status:'active',is_dofollow:true,total_points:11},
    {name:'First product',status:'active',is_dofollow:true,total_points:10},
  ]);
  assert.equal((await db.query('SELECT wallet_points FROM digivated_v2_users WHERE id=$1',[bob])).rows[0].wallet_points,19);
  const intent = (await db.query("SELECT intent FROM digivated_v2_payments p JOIN digivated_v2_checkout c ON p.checkout_id=c.id WHERE c.kind='wallet_topup'")).rows[0].intent;
  async function bankEvent(type,status) {
    const event = JSON.stringify({livemode:false,type,data:{object:{id:'dp_fixture',payment_intent:intent,status}}});
    const stamp = Math.floor(Date.now()/1000);
    const signature = createHmac('sha256',secret).update(stamp + '.' + event).digest('hex');
    return call('/api/webhooks/payments',{body:event,headers:{'Stripe-Signature':'t='+stamp+',v1='+signature}});
  }
  assert.equal((await bankEvent('charge.dispute.created','needs_response')).status,200);
  assert.equal((await db.query('SELECT wallet_points FROM digivated_v2_users WHERE id=$1',[bob])).rows[0].wallet_points,0);
  assert.equal((await bankEvent('charge.dispute.closed','won')).status,200);
  assert.equal((await db.query('SELECT wallet_points FROM digivated_v2_users WHERE id=$1',[bob])).rows[0].wallet_points,19);
  async function refundEvent(refunded) {
    const event = JSON.stringify({livemode:false,type:'charge.refunded',data:{object:{id:'ch_fixture',payment_intent:intent,refunded}}});
    const stamp = Math.floor(Date.now()/1000);
    const signature = createHmac('sha256',secret).update(stamp + '.' + event).digest('hex');
    return call('/api/webhooks/payments',{body:event,headers:{'Stripe-Signature':'t='+stamp+',v1='+signature}});
  }
  // A partial refund keeps the pack; a full refund removes what is left of it, once.
  assert.equal((await refundEvent(false)).status,200);
  assert.equal((await db.query('SELECT wallet_points FROM digivated_v2_users WHERE id=$1',[bob])).rows[0].wallet_points,19);
  assert.equal((await refundEvent(true)).status,200);
  assert.equal((await refundEvent(true)).status,200);
  assert.equal((await db.query('SELECT wallet_points FROM digivated_v2_users WHERE id=$1',[bob])).rows[0].wallet_points,0);
  assert.equal((await bankEvent('charge.dispute.closed','won')).status,200);
  assert.equal((await db.query('SELECT wallet_points FROM digivated_v2_users WHERE id=$1',[bob])).rows[0].wallet_points,0);
});

test('visitors are identified by network range, not the exact address', () => {
  assert.equal(networkPrefix('203.0.113.7'), '203.0.113.0/24');
  assert.equal(networkPrefix('203.0.113.250'), '203.0.113.0/24');
  assert.equal(networkPrefix('::ffff:203.0.113.9'), '203.0.113.0/24');
  assert.equal(networkPrefix('2001:db8:abcd:12:aaaa:bbbb:cccc:dddd'), '2001:0db8:abcd:0012::/64');
  assert.equal(networkPrefix('2001:db8::1'), '2001:0db8:0000:0000::/64');
  assert.equal(networkPrefix('not an ip'), null);
  assert.equal(networkPrefix(undefined), null);
});

test('imported taglines end at a whole word', async () => {
  const { shortTagline } = await import('../server/v2-import.mjs');
  assert.equal(shortTagline('Short and complete.'), 'Short and complete.');
  const long = 'Block Reels, Shorts and short videos inside Instagram, YouTube, Facebook, X and other iPhone apps. Choose any app to block. Free and open source.';
  const cut = shortTagline(long);
  assert.ok(cut.length <= 130 && cut.endsWith('…'));
  assert.equal(cut, 'Block Reels, Shorts and short videos inside Instagram, YouTube, Facebook, X and other iPhone apps. Choose any app to block. Free…');
});

test('dashboard reports check ownership before reading scores and fill missing UTC days', async () => {
  const id = '22222222-2222-4222-8222-222222222222', user = {id:'owner'};
  let reads = 0;
  const db = {
    from(table) {
      const filter = {};
      return {
        select() { return this; },
        eq(k,v) { filter[k]=v; return this; },
        maybeSingle() {
          assert.equal(table,'listings');
          assert.equal(filter.status,'active');
          assert.equal(filter.id,id);
          return {data:filter.user_id === user.id ? {id,slug:'first'} : null};
        },
        gte() { return this; },
        lte() {
          assert.equal(table,'digivated_v2_daily_clicks');
          assert.equal(filter.listing_id,id);
          return {data:[{click_date:'2026-12-31',clicks:3}]};
        },
      };
    },
    rpc(name, args) {
      reads++;
      assert.equal(name,'digivated_v2_board');
      assert.equal(args.product_slug,'first');
      return {data:[{id,user_id:user.id,rank:2,upvotes:5,outbound_clicks:3,total_points:10}]};
    },
  };
  await assert.rejects(listingReport(db,{id:'another'},id), /unavailable/);
  assert.equal(reads,0);
  const result = await listingReport(db,user,id,Date.parse('2027-01-01T00:00:01Z'));
  assert.equal(result.history.length,60);
  assert.deepEqual(result.history.slice(-2),[{date:'2026-12-31',visits:3},{date:'2027-01-01',visits:0}]);
  assert.equal(result.upvotes,5);
  assert.equal(result.user_id,undefined);
});
