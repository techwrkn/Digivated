import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import { deskPulse } from '../server/admin-desk.mjs';
import { lastSync, runStripeSync, syncPayments } from '../server/stripe-sync.mjs';
import { applyWallEvent, isWallEvent } from '../server/v2-payments.mjs';
import { maker, ownerDatabase } from './helpers/workspace.mjs';

const config = { key: 'sk_test_fixture', live: false };
const NOW = Date.now(), ago = days => Math.floor(NOW / 1000 - days * 86400);
const realFetch = globalThis.fetch;
let db, sql, client, stripe, listing;

const post = (path, options) => {
  const url = new URL(path), at = url.pathname.replace('/v1', '');
  // Whether the key may cancel a plan is asked about one that doesn't exist.
  if (at === '/subscriptions/sub_DigivatedKeyCheck') return null;
  assert.equal(options.method, 'GET', 'the check only ever reads from Stripe');
  if (at === '/charges') return { data: stripe.charges, has_more: false };
  if (at === '/checkout/sessions') return { data: stripe.sessions.filter(item => item.payment_intent === url.searchParams.get('payment_intent')) };
  if (at.startsWith('/invoices/')) return stripe.charges.find(item => item.invoice?.id === at.split('/')[2]).invoice;
  if (at.startsWith('/subscriptions/')) return stripe.subscriptions[at.split('/')[2]];
  throw new Error('Unexpected ' + at);
};
before(async () => {
  db = await ownerDatabase();
  ({ sql, client } = db);
  await sql("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ($1,'maker1@example.com',now())", [maker(1)]);
  await sql('INSERT INTO digivated_v2_users(id) VALUES ($1) ON CONFLICT DO NOTHING', [maker(1)]);
  [{ id: listing }] = await sql("INSERT INTO listings(user_id,slug,name,tagline,url,status,launched_at) VALUES ($1,'orbit','Orbit','Made for makers','https://example.com','active',now()) RETURNING id", [maker(1)]);
  globalThis.fetch = async (path, options) => {
    if (!String(path).startsWith('https://api.stripe.com/v1/')) throw new Error('No network in tests.');
    const found = post(path, options);
    return new Response(JSON.stringify(found), { status: stripe.down ? 500 : found ? 200 : stripe.write ? 404 : 403 });
  };
});
after(async () => { globalThis.fetch = realFetch; await db.close(); });
beforeEach(async () => {
  stripe = { charges: [], sessions: [], subscriptions: {}, write: true };
  await sql('DELETE FROM sponsor_slots'); await sql('DELETE FROM digivated_v2_disputes');
  await sql('UPDATE point_ledger SET payment_ref=NULL'); await sql('DELETE FROM digivated_v2_payments'); await sql('DELETE FROM digivated_v2_checkout');
});

const order = async (kind, cents) => (await sql(`INSERT INTO digivated_v2_checkout(user_id,kind,listing_id,amount_cents,points,slot_position,dofollow,request_id)
  VALUES ($1,$2,$3,$4,10,1,true,gen_random_uuid()) RETURNING id`, [maker(1), kind, listing, cents]))[0].id;
const charge = (name, cents, days, extra) => ({ id: 'ch_' + name, payment_intent: 'pi_' + name, amount_captured: cents, currency: 'usd', paid: true, status: 'succeeded', refunded: false, created: ago(days), invoice: null, ...extra });
/** One week of a sponsor slot, as the pinned API version returns it. */
function week(name, checkout, days) {
  stripe.subscriptions.sub_one = { status: 'active', current_period_end: ago(-3), metadata: { digivated_v2_checkout: checkout } };
  const invoice = { id: 'in_' + name, status: 'paid', currency: 'usd', amount_paid: 500, subscription: 'sub_one', payment_intent: 'pi_' + name,
    subscription_details: { metadata: { digivated_v2_checkout: checkout } }, lines: { data: [{ type: 'subscription', period: { start: ago(days), end: ago(days - 7) } }] } };
  const paid = charge(name, 500, days, { invoice });
  stripe.charges.push(paid);
  // The same invoice as a current webhook endpoint sends it.
  const { subscription, subscription_details: details, payment_intent: _, ...rest } = invoice;
  const event = { id: 'evt_' + name, type: 'invoice.paid', livemode: false, created: paid.created, data: { object: { ...rest, billing_reason: 'subscription_cycle', parent: { type: 'subscription_details', subscription_details: { ...details, subscription } } } } };
  return { paid, event };
}
const money = async () => (await deskPulse({ env: {}, db: client })).money;
const sync = () => syncPayments({ db: client, config, now: NOW });

test('a sponsor invoice in Stripe’s current layout records what was paid, once', async () => {
  const { event } = week('first', await order('sponsor_slot', 500), 4);
  assert.equal(isWallEvent(event), true);
  await applyWallEvent(event, config, () => client);
  await applyWallEvent(event, config, () => client);
  assert.deepEqual([(await money()).total, (await money()).count], [500, 1]);
  const [row] = await sql('SELECT * FROM digivated_v2_payments');
  assert.deepEqual([row.source_ref, row.intent, Boolean(row.period_start)], ['invoice:in_first', 'pi_first', true]);
  const again = await sync();
  assert.deepEqual([again.repaired, again.stripe, again.recorded], [0, 500, 500]);
});

test('payments the webhook missed are recorded on the day they were paid, and only once', async () => {
  const slot = await order('sponsor_slot', 500);
  // What production held: the subscription was known, its two payments were not.
  await sql("INSERT INTO digivated_v2_payments(source_ref,checkout_id,user_id) VALUES ('stripe-event:evt_1',$1,$2)", [slot, maker(1)]);
  week('one', slot, 11); week('two', slot, 4);
  const launch = await order('boost', 100);
  stripe.charges.push(charge('boost', 100, 6), charge('plan', 300, 2), charge('declined', 900, 1, { paid: false, status: 'failed', amount_captured: 0 }));
  stripe.sessions.push({ id: 'cs_boost', payment_intent: 'pi_boost', amount_total: 100, metadata: { digivated_v2_checkout: launch } });
  const result = await sync();
  assert.deepEqual([result.stripe, result.recorded, result.count, result.repaired, result.missing], [1400, 1400, 4, 4, 0]);
  const stored = await sql('SELECT source_ref, created_at FROM digivated_v2_payments WHERE amount_cents>0 ORDER BY created_at');
  assert.deepEqual(stored.map(row => row.source_ref), ['invoice:in_one', 'checkout:cs_boost', 'invoice:in_two', 'charge:ch_plan']);
  assert.equal(Math.floor(stored[0].created_at / 1000), ago(11));
  assert.deepEqual([(await money()).total, (await money()).count], [1400, 4]);
  assert.equal((await sync()).repaired, 0);
  // Stripe redelivering the missed event later changes nothing.
  await applyWallEvent({ id: 'evt_late', type: 'checkout.session.completed', livemode: false, created: ago(1), data: { object: { id: 'cs_boost', mode: 'payment', payment_status: 'paid', currency: 'usd', amount_total: 100, payment_intent: 'pi_boost', metadata: { digivated_v2_checkout: launch } } } }, config, () => client);
  assert.equal((await money()).total, 1400);
});

test('a wrong amount is corrected, a full refund is held, and a brand new payment is left to its webhook', async () => {
  await sql("INSERT INTO digivated_v2_payments(source_ref,amount_cents,intent) VALUES ('charge:ch_low',1,'pi_low')");
  stripe.charges.push(charge('low', 300, 3), charge('back', 500, 2, { refunded: true }), charge('new', 700, 0));
  const result = await sync();
  assert.deepEqual([result.stripe, result.recorded, result.count], [800, 800, 2]);
  assert.deepEqual([(await money()).total, (await money()).held], [300, 500]);
});

test('a payment that cannot be recorded is reported, and a failed check keeps the last good one', async () => {
  const store = new Map(), redis = async ([command, key, value]) => command === 'SET' ? void store.set(key, value) : store.get(key) ?? null;
  stripe.charges.push(charge('ok', 300, 3), charge('euro', 900, 3, { currency: 'eur' }));
  await runStripeSync(redis, { db: client, config, now: NOW });
  const partly = await lastSync(redis);
  assert.deepEqual([partly.missing, partly.stripe - partly.recorded], [1, 900]);
  stripe.charges.pop();
  await runStripeSync(redis, { db: client, config, now: NOW });
  assert.deepEqual(await lastSync(redis), { at: new Date(NOW).toISOString(), stripe: 300, recorded: 300, missing: 0, failed: false, cancels: true });
  stripe.down = true;
  await assert.rejects(runStripeSync(redis, { db: client, config, now: NOW }));
  const last = await lastSync(redis);
  assert.deepEqual([last.failed, last.recorded], [true, 300]);
});

test('the owner hears when Stripe’s key can’t cancel a maker’s plan', async () => {
  const store = new Map(), redis = async ([command, key, value]) => command === 'SET' ? void store.set(key, value) : store.get(key) ?? null;
  const cancels = async () => { await runStripeSync(redis, { db: client, config, now: NOW }); return (await lastSync(redis)).cancels; };
  assert.equal((await lastSync(redis)).cancels, null);
  stripe.write = false;
  assert.equal(await cancels(), false);
  stripe.write = true;
  assert.equal(await cancels(), true);
});

test('sales another site makes through the same Stripe account are left alone', async () => {
  stripe.charges.push(charge('ours', 300, 3), charge('theirs', 500, 3, { metadata: { site: 'indiepvp', purchase: 'x' } }));
  const result = await sync();
  assert.deepEqual([result.stripe, result.recorded, result.count, result.missing], [300, 300, 1, 0]);
  assert.equal((await money()).total, 300);
  assert.equal(isWallEvent({ type: 'checkout.session.completed', data: { object: { metadata: { site: 'indiepvp', purchase: 'x' } } } }), false);
});

test('the check runs every hour', async () => {
  const { crons } = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url)));
  assert.equal(crons.find(item => item.path === '/api/cron/sync-payments').schedule, '25 * * * *');
});

test('Money shows recent failures separately from hourly reconciliation', async () => {
  const at = new Date().toISOString();
  const redis = async ([, key]) => key.endsWith(':paymentFailure') ? at : null;
  const health = await lastSync(redis);
  assert.equal(health.paymentFailure, at);
  assert.equal(health.webhookFailure, undefined);
  assert.equal(health.failed, false);
});
