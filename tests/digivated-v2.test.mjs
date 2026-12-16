import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { checkoutOffer } from '../server/v2-payments.mjs';
import { hasBadge } from '../server/v2-badge.mjs';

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

test('migrations, wallet, reviews, referrals and scheduled rewards run as Postgres transactions', async () => {
  const db = new PGlite();
  try {
    await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
    for (const name of ['20261216_digivated_v2','20261217_digivated_v2_actions','20261218_digivated_v2_read']) {
      await db.exec(await readFile(new URL('../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8'));
    }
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
    assert.ok(first.queue_release_date < second.queue_release_date);
    const launch = await checkout(alice, 'instant_launch', first.id, 100, 10);
    await paid(launch, 'checkout:first');
    await paid(launch, 'checkout:first');
    assert.equal((await scores(first.id)).total_points, 10);
    await paid(await checkout(bob, 'instant_launch', second.id, 100, 10), 'checkout:second');

    const purchase = await checkout(bob, 'wallet_topup', null, 200, 20);
    await paid(purchase, 'checkout:wallet');
    await paid(purchase, 'checkout:wallet');
    const snipe = { listing: second.id, competitor:'first', points:1, requestId:crypto.randomUUID() };
    await action('snipe', bob, snipe);
    await action('snipe', bob, snipe);
    assert.equal((await sql('SELECT wallet_points FROM digivated_v2_users WHERE id = $1', [bob]))[0].wallet_points, 19);
    assert.equal((await scores(second.id)).total_points, 11);

    for (let i = 0; i < 2; i++) await action('referral', null, { listing:second.id, visitor:'visitor-test' });
    assert.equal((await scores(second.id)).outbound_clicks, 2);
    assert.equal((await scores(second.id)).total_points, 12);
    await action('review', alice, { listing:second.id, rating:5, body:'A useful tool with clear copy and a thoughtful experience for independent makers.', visitor:'visitor-test' });
    assert.equal((await scores(first.id)).total_points, 12);
    assert.equal((await scores(second.id)).rating_count, 1);
    await assert.rejects(action('review', bob, { listing:second.id }), /another maker/);
    const referralPurchase = await checkout(alice, 'boost', first.id, 100, 10, { visitor:'visitor-test' });
    await paid(referralPurchase, 'checkout:referred');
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
    await paid(subscription, 'invoice:daily', { renewal:true, version:2, status:'active', subscription:'sub_daily', periodEnd:new Date(Date.now() + 604800000).toISOString() });
    await action('daily-subs');
    await action('daily-subs');
    assert.equal((await scores(second.id)).total_points, 18);
    const sponsor = await checkout(bob, 'sponsor_slot', second.id, 500, 0, { dofollow:true });
    await paid(sponsor, 'invoice:sponsor', { renewal:true, version:2, status:'active', subscription:'sub_sponsor', periodEnd:new Date(Date.now() + 604800000).toISOString() });
    assert.equal((await sql('SELECT is_dofollow FROM sponsor_slots'))[0].is_dofollow, true);
    assert.equal((await scores(second.id)).total_points, 18);
    const freeze = await checkout(bob, 'streak_freeze', null, 50);
    await paid(freeze, 'checkout:freeze');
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
    const result = await sql("SELECT digivated_v2_board('all', NULL, NULL, 0) AS board");
    assert.equal(result[0].board[0].slug, 'first');
    assert.equal(result[0].board[1].rank, 2);

    await db.exec('SET ROLE anon');
    await assert.rejects(sql('SELECT * FROM wallet_transactions'), /permission denied/);
    await assert.rejects(sql("SELECT digivated_v2_action('release-queue', NULL, '{}'::jsonb)"), /permission denied/);
  } finally {
    await db.close();
  }
});
