import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { applyStripeEvent, createCheckoutSession, expectedAmountCents, stripeConfig, stripeOffers, stripePlanFor, verifyStripeSignature, accountSalesKey, intentKey } from '../server/stripe-billing.mjs';
import { resolvePlan, accountPlanKey } from '../server/plans.mjs';
import { makeStripeCheckoutHandler, makeStripeWebhookHandler } from '../server/stripe-handlers.mjs';

const whsec = 'whsec_' + 'b'.repeat(32);
const env = {
  STRIPE_ENABLED: 'true',
  STRIPE_SECRET_KEY: 'sk_test_' + 'a'.repeat(32),
  STRIPE_WEBHOOK_SECRET: whsec,
  STRIPE_PRICE_STARTER: 'price_starter1234',
  STRIPE_PRICE_PRO: 'price_pro1234567',
  APP_ORIGIN: 'https://digivated.com',
  SUBMISSIONS_ORIGIN: 'https://digivated.com',
};

// Just enough Redis for these flows.
function memoryRedis() {
  const kv = new Map();
  const sets = new Map();
  const redis = async command => {
    const [op, ...args] = command;
    if (op === 'GET') return kv.has(args[0]) ? kv.get(args[0]) : null;
    if (op === 'SET') {
      if (args.includes('NX') && kv.has(args[0])) return null;
      kv.set(args[0], String(args[1]));
      return 'OK';
    }
    if (op === 'DEL') { let n = 0; for (const key of args) { n += kv.delete(key) ? 1 : 0; sets.delete(key); } return n; }
    if (op === 'SADD') { if (!sets.has(args[0])) sets.set(args[0], new Set()); sets.get(args[0]).add(args[1]); return 1; }
    if (op === 'SMEMBERS') return [...(sets.get(args[0]) || [])];
    if (op === 'MGET') return args.map(key => (kv.has(key) ? kv.get(key) : null));
    if (op === 'INCR') { const n = Number(kv.get(args[0]) || 0) + 1; kv.set(args[0], String(n)); return n; }
    if (op === 'EXPIRE') return 1;
    throw new Error(`unsupported ${op}`);
  };
  return { redis, kv };
}

const account = { id: 'acct-1', email: 'buyer@example.com' };
const session = (patch = {}) => ({
  object: 'checkout.session', id: 'cs_live_a1b2c3d4e5', mode: 'payment', payment_status: 'paid',
  client_reference_id: account.id, metadata: { plan: 'member', account_id: account.id },
  currency: 'usd', amount_total: 500, total_details: { amount_discount: 0 }, payment_intent: 'pi_123', ...patch,
});
const completed = (patch, type = 'checkout.session.completed') => ({ id: 'evt_1', type, data: { object: session(patch) } });
const charge = (type, object) => ({ id: 'evt_x', type, data: { object } });
const sign = (body, secret = whsec, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;

test('checkout opens only when every Stripe setting is present and well formed', () => {
  assert.equal(stripeConfig(env).enabled, true);
  assert.equal(stripeConfig({ ...env, STRIPE_ENABLED: 'false' }).enabled, false);
  assert.equal(stripeConfig({ ...env, STRIPE_SECRET_KEY: '' }).enabled, false);
  assert.equal(stripeConfig({ ...env, STRIPE_SECRET_KEY: 'pk_live_' + 'a'.repeat(32) }).enabled, false);
  assert.equal(stripeConfig({ ...env, STRIPE_WEBHOOK_SECRET: 'nope' }).enabled, false);
  assert.equal(stripeConfig({ ...env, STRIPE_PRICE_PRO: 'prod_123' }).enabled, false);
  assert.equal(stripeConfig({ ...env, APP_ORIGIN: 'http://digivated.com' }).enabled, false);
  assert.deepEqual(stripeOffers({}), { starter: null, member: null });
  assert.deepEqual(stripeOffers(env), { starter: { price: 300, limit: 3 }, member: { price: 500 } });
});

test('webhook signatures: valid, tampered, wrong secret, stale and malformed', () => {
  const body = JSON.stringify({ id: 'evt_1' });
  assert.equal(verifyStripeSignature(body, sign(body), whsec), true);
  assert.equal(verifyStripeSignature(body + ' ', sign(body), whsec), false);
  assert.equal(verifyStripeSignature(body, sign(body, 'whsec_' + 'c'.repeat(32)), whsec), false);
  assert.equal(verifyStripeSignature(body, sign(body, whsec, Math.floor(Date.now() / 1000) - 3600), whsec), false);
  assert.equal(verifyStripeSignature(body, 'garbage', whsec), false);
  assert.equal(verifyStripeSignature(body, 't=1,v1=zz', whsec), false);
  assert.equal(verifyStripeSignature(body, undefined, whsec), false);
});

test('a paid Checkout grants the plan to the account that started it, once', async () => {
  const { redis } = memoryRedis();
  assert.equal(await stripePlanFor(redis, account.id), 'free');
  assert.deepEqual(await applyStripeEvent(completed(), redis), { handled: true, granted: true });
  assert.equal(await stripePlanFor(redis, account.id), 'member');
  // Replays change nothing; the plan cache is refreshed for admin publishing.
  await applyStripeEvent(completed(), redis);
  assert.equal((await redis(['SMEMBERS', `digivated:stripe:account:${account.id}`])).length, 1);
  assert.equal(JSON.parse(await redis(['GET', accountPlanKey(account.id)])).plan, 'member');
  assert.equal(await stripePlanFor(redis, 'someone-else'), 'free');
});

for (const failedKey of [intentKey('pi_123'), accountSalesKey(account.id), accountPlanKey(account.id)]) {
  test(`a Stripe retry repairs a failed write to ${failedKey}`, async () => {
    const { redis } = memoryRedis();
    let fail = true;
    const flakyRedis = async command => {
      if (fail && ['SET', 'SADD'].includes(command[0]) && command[1] === failedKey) {
        fail = false;
        throw new Error('Storage unavailable');
      }
      return redis(command);
    };
    await assert.rejects(applyStripeEvent(completed(), flakyRedis), /Storage unavailable/);
    await applyStripeEvent(completed(), flakyRedis);
    assert.equal(await stripePlanFor(redis, account.id), 'member');
    assert.equal(JSON.parse(await redis(['GET', accountPlanKey(account.id)])).plan, 'member');
    assert.equal(await redis(['GET', intentKey('pi_123')]), session().id);
    assert.deepEqual(await redis(['SMEMBERS', accountSalesKey(account.id)]), [session().id]);
    await applyStripeEvent(charge('charge.refunded', { payment_intent: 'pi_123', refunded: true }), redis);
    await applyStripeEvent(completed(), flakyRedis);
    assert.equal(await stripePlanFor(redis, account.id), 'free');
  });
}

test('Starter and Pro together resolve to the higher plan', async () => {
  const { redis } = memoryRedis();
  await applyStripeEvent(completed({ id: 'cs_live_starterAAA', metadata: { plan: 'starter', account_id: account.id }, amount_total: 300, payment_intent: 'pi_s' }), redis);
  assert.equal(await stripePlanFor(redis, account.id), 'starter');
  await applyStripeEvent(completed(), redis);
  assert.equal(await stripePlanFor(redis, account.id), 'member');
});

test('sessions that are unpaid, mismatched, mispriced or foreign are ignored', async () => {
  const { redis } = memoryRedis();
  for (const patch of [
    { payment_status: 'unpaid' },
    { mode: 'subscription' },
    { client_reference_id: 'another-account' },
    { metadata: { plan: 'admin', account_id: account.id } },
    { metadata: { plan: 'member' } },
    { amount_total: 100 },
    { amount_total: 900 },
    { currency: 'eur' },
    { id: 'not-a-session' },
  ]) {
    assert.equal((await applyStripeEvent(completed(patch), redis)).handled, false, JSON.stringify(patch));
  }
  assert.equal(await stripePlanFor(redis, account.id), 'free');
  assert.equal((await applyStripeEvent({ type: 'customer.created', data: { object: {} } }, redis)).handled, false);
});

test('a promotion code that lowers the price still grants the plan', async () => {
  const { redis } = memoryRedis();
  await applyStripeEvent(completed({ amount_total: 250, total_details: { amount_discount: 250 } }), redis);
  assert.equal(await stripePlanFor(redis, account.id), 'member');
});

test('delayed payment methods grant only when the payment succeeds', async () => {
  const { redis } = memoryRedis();
  await applyStripeEvent(completed({ payment_status: 'unpaid' }), redis);
  assert.equal(await stripePlanFor(redis, account.id), 'free');
  await applyStripeEvent(completed({}, 'checkout.session.async_payment_succeeded'), redis);
  assert.equal(await stripePlanFor(redis, account.id), 'member');
});

test('refunds and lost disputes remove the plan; a won dispute restores it', async () => {
  const { redis } = memoryRedis();
  await applyStripeEvent(completed(), redis);
  await applyStripeEvent(charge('charge.refunded', { payment_intent: 'pi_123', refunded: true, amount_refunded: 500 }), redis);
  assert.equal(await stripePlanFor(redis, account.id), 'free');
  assert.equal(JSON.parse(await redis(['GET', accountPlanKey(account.id)])).plan, 'free');
  // Out-of-order or repeated deliveries stay consistent.
  await applyStripeEvent(completed(), redis);
  assert.equal(await stripePlanFor(redis, account.id), 'free');

  const other = memoryRedis().redis;
  await applyStripeEvent(completed(), other);
  await applyStripeEvent(charge('charge.dispute.created', { payment_intent: 'pi_123' }), other);
  assert.equal(await stripePlanFor(other, account.id), 'free');
  await applyStripeEvent(charge('charge.dispute.closed', { payment_intent: 'pi_123', status: 'won' }), other);
  assert.equal(await stripePlanFor(other, account.id), 'member');
  await applyStripeEvent(charge('charge.dispute.created', { payment_intent: 'pi_123' }), other);
  await applyStripeEvent(charge('charge.dispute.closed', { payment_intent: 'pi_123', status: 'lost' }), other);
  assert.equal(await stripePlanFor(other, account.id), 'free');
  // An unknown payment is not an error.
  assert.equal((await applyStripeEvent(charge('charge.refunded', { payment_intent: 'pi_unknown', refunded: true }), other)).handled, false);
});

test('plans resolve from sale records and follow the cache', async () => {
  const { redis } = memoryRedis();
  assert.deepEqual(await resolvePlan({ account, redis }), { plan: 'free', checkFailed: false });
  await applyStripeEvent(completed(), redis);
  assert.deepEqual(await resolvePlan({ account, redis }), { plan: 'member', checkFailed: false });
  const broken = async () => { throw new Error('down'); };
  assert.deepEqual(await resolvePlan({ account: { id: 'x' }, redis: broken }), { plan: 'free', checkFailed: true });
  assert.equal(expectedAmountCents('starter'), 300);
});

test('creating a Checkout Session sends the server-chosen price and ties the sale to the account', async () => {
  let call;
  const fetcher = async (url, options) => { call = { url, options, body: new URLSearchParams(String(options.body)) }; return Response.json({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }); };
  const cfg = stripeConfig(env);
  const result = await createCheckoutSession({ cfg, account, plan: 'starter', fetcher });
  assert.equal(result.url, 'https://checkout.stripe.com/c/pay/cs_test_1');
  assert.equal(call.url, 'https://api.stripe.com/v1/checkout/sessions');
  assert.equal(call.options.headers.Authorization, `Bearer ${env.STRIPE_SECRET_KEY}`);
  const body = call.body;
  assert.equal(body.get('mode'), 'payment');
  assert.equal(body.get('line_items[0][price]'), env.STRIPE_PRICE_STARTER);
  assert.equal(body.get('customer_email'), account.email);
  assert.equal(body.get('client_reference_id'), account.id);
  assert.equal(body.get('metadata[plan]'), 'starter');
  assert.equal(body.get('metadata[account_id]'), account.id);
  assert.equal(body.get('success_url'), 'https://digivated.com/checkout/success?plan=starter');
  assert.equal(body.get('cancel_url'), 'https://digivated.com/checkout/canceled');
  assert.equal(body.get('invoice_creation[enabled]'), 'true');
  await createCheckoutSession({ cfg, account, plan: 'member', fetcher });
  assert.equal(call.body.get('line_items[0][price]'), env.STRIPE_PRICE_PRO);
  for (const key of ['custom_text[submit][message]', 'invoice_creation[invoice_data][description]', 'payment_intent_data[description]']) {
    assert.match(body.get(key), /promotional post on X/);
    assert.doesNotMatch(body.get(key), /instant|feedback/i);
    assert.match(call.body.get(key), /1on1 Verified Direct Product Feedback/);
    assert.doesNotMatch(call.body.get(key), /instant/i);
  }
  await assert.rejects(createCheckoutSession({ cfg, account, plan: 'free', fetcher }), /Starter or Pro/);
  await assert.rejects(createCheckoutSession({ cfg: { enabled: false }, account, plan: 'member', fetcher }), /unavailable/);
  // Never send a buyer anywhere but Stripe.
  const evil = async () => Response.json({ url: 'https://evil.example/pay' });
  await assert.rejects(createCheckoutSession({ cfg, account, plan: 'member', fetcher: evil }), /unavailable/);
  const failing = async () => new Response('{}', { status: 500 });
  await assert.rejects(createCheckoutSession({ cfg, account, plan: 'member', fetcher: failing }), /unavailable/);
});

async function invoke(handler, request) {
  const headers = {};
  let raw = '';
  const res = { statusCode: 0, setHeader: (key, value) => { headers[key.toLowerCase()] = value; }, end: value => { raw = value; } };
  await handler({ method: 'POST', url: '/api/x', headers: {}, ...request }, res);
  return { status: res.statusCode, headers, json: raw ? JSON.parse(raw) : null };
}

test('the webhook endpoint verifies the signature on the raw body before doing anything', async () => {
  const { redis } = memoryRedis();
  const handler = makeStripeWebhookHandler({ env, redis });
  const body = JSON.stringify(completed());
  const bad = await invoke(handler, { headers: { 'stripe-signature': sign(body, 'whsec_' + 'z'.repeat(32)) }, body });
  assert.equal(bad.status, 400);
  assert.equal(await stripePlanFor(redis, account.id), 'free');
  const missing = await invoke(handler, { headers: {}, body });
  assert.equal(missing.status, 400);
  const good = await invoke(handler, { headers: { 'stripe-signature': sign(body) }, body });
  assert.equal(good.status, 200);
  assert.equal(await stripePlanFor(redis, account.id), 'member');
  // Buffers work too, since Vercel can hand over bytes.
  const buffered = await invoke(handler, { headers: { 'stripe-signature': sign(body) }, body: Buffer.from(body) });
  assert.equal(buffered.status, 200);
  const other = JSON.stringify({ id: 'evt_9', type: 'customer.created', data: { object: {} } });
  assert.equal((await invoke(handler, { headers: { 'stripe-signature': sign(other) }, body: other })).status, 200);
  assert.equal((await invoke(handler, { method: 'GET' })).status, 405);
  assert.equal((await invoke(makeStripeWebhookHandler({ env: {}, redis }), { headers: { 'stripe-signature': sign(body) }, body })).status, 503);
  // Storage trouble answers 500 so Stripe retries the event.
  const down = makeStripeWebhookHandler({ env, redis: async () => { throw new Error('down'); } });
  assert.equal((await invoke(down, { headers: { 'stripe-signature': sign(body) }, body })).status, 500);
});

test('the checkout endpoint needs a signed-in account, the site origin and a real plan', async () => {
  const { redis } = memoryRedis();
  const stripeFetcher = async () => Response.json({ url: 'https://checkout.stripe.com/c/pay/cs_test_2' });
  const make = (extra = {}) => makeStripeCheckoutHandler({ env, redis, stripeFetcher, verifyAccount: async () => account, ...extra });
  const request = (body, headers = {}) => ({ headers: { origin: 'https://digivated.com', 'content-type': 'application/json', authorization: 'Bearer fixture-token', ...headers }, body });
  const ok = await invoke(make(), request({ plan: 'member' }));
  assert.equal(ok.status, 200);
  assert.equal(ok.json.url, 'https://checkout.stripe.com/c/pay/cs_test_2');
  assert.match(ok.headers['cache-control'], /no-store/);
  assert.equal((await invoke(make(), request({ plan: 'free' }))).status, 400);
  assert.equal((await invoke(make(), request({ plan: 'member', price: 1 }))).status, 200); // extra fields are ignored; price is server-side
  assert.equal((await invoke(make(), request({ plan: 'member' }, { origin: 'https://evil.example' }))).status, 403);
  assert.equal((await invoke(make(), request({ plan: 'member' }, { 'sec-fetch-site': 'cross-site' }))).status, 403);
  assert.equal((await invoke(make(), request({ plan: 'member' }, { 'content-type': 'text/plain' }))).status, 415);
  assert.equal((await invoke(make({ verifyAccount: async () => null }), request({ plan: 'member' }))).status, 401);
  assert.equal((await invoke(make({ env: {} }), request({ plan: 'member' }))).status, 503);
  assert.equal((await invoke(make(), { method: 'GET' })).status, 405);
  // Buying a plan you already own, or a lower one, is refused before Stripe is called.
  await applyStripeEvent(completed(), redis);
  let called = 0;
  const counting = make({ stripeFetcher: async () => { called += 1; return Response.json({ url: 'https://checkout.stripe.com/c/pay/x' }); } });
  assert.equal((await invoke(counting, request({ plan: 'member' }))).status, 409);
  assert.equal((await invoke(counting, request({ plan: 'starter' }))).status, 409);
  assert.equal(called, 0);
});

test('checkout attempts are rate limited per account', async () => {
  const { redis } = memoryRedis();
  const handler = makeStripeCheckoutHandler({ env, redis, stripeFetcher: async () => Response.json({ url: 'https://checkout.stripe.com/c/pay/y' }), verifyAccount: async () => ({ id: 'busy', email: 'busy@example.com' }) });
  const request = { headers: { origin: 'https://digivated.com', 'content-type': 'application/json', authorization: 'Bearer fixture-token' }, body: { plan: 'starter' } };
  let last;
  for (let n = 0; n < 21; n++) last = await invoke(handler, request);
  assert.equal(last.status, 429);
});

test('Wall purchases share the existing Stripe webhook without touching plan sales', async () => {
  const { redis } = memoryRedis();
  const applied = [];
  const applyWallEvent = async (event, config) => { applied.push({ id: event.id, live: config.live }); };
  const checkout = '0a000000-0000-4000-8000-00000000000a';
  const wall = JSON.stringify({ id: 'evt_wall', type: 'checkout.session.completed', livemode: false,
    data: { object: { id: 'cs_wall', mode: 'payment', payment_status: 'paid', currency: 'usd', amount_total: 500, metadata: { digivated_v2_checkout: checkout } } } });
  const handler = makeStripeWebhookHandler({ env, redis, applyWallEvent });
  assert.equal((await invoke(handler, { headers: { 'stripe-signature': sign(wall) }, body: wall })).status, 200);
  assert.deepEqual(applied, [{ id: 'evt_wall', live: false }]);
  assert.equal((await invoke(handler, { headers: { 'stripe-signature': sign(wall, 'whsec_' + 'z'.repeat(32)) }, body: wall })).status, 400);
  assert.equal(applied.length, 1);
  // A refund of an IndiePvP purchase arrives here too, and changes nothing.
  const theirs = JSON.stringify({ id: 'evt_pvp', type: 'charge.refunded', livemode: false, data: { object: { id: 'ch_pvp', refunded: true, payment_intent: 'pi_pvp', metadata: { site: 'indiepvp' } } } });
  assert.equal((await invoke(handler, { headers: { 'stripe-signature': sign(theirs) }, body: theirs })).status, 200);
  assert.equal(applied.length, 1);
  // Plan sales can be switched off while Wall purchases keep flowing.
  const wallOnly = { STRIPE_SECRET_KEY: env.STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: whsec };
  const quiet = makeStripeWebhookHandler({ env: wallOnly, redis, applyWallEvent });
  assert.equal((await invoke(quiet, { headers: { 'stripe-signature': sign(wall) }, body: wall })).status, 200);
  const plan = JSON.stringify(completed());
  assert.equal((await invoke(quiet, { headers: { 'stripe-signature': sign(plan) }, body: plan })).status, 503);
  // A database outage asks Stripe to retry; a permanent rejection does not loop.
  const down = makeStripeWebhookHandler({ env, redis, applyWallEvent: async () => { throw new Error('down'); } });
  assert.equal((await invoke(down, { headers: { 'stripe-signature': sign(wall) }, body: wall })).status, 500);
  const { V2Error } = await import('../server/v2-store.mjs');
  const wrong = makeStripeWebhookHandler({ env, redis, applyWallEvent: async () => { throw new V2Error(400, 'Wrong Stripe mode.'); } });
  assert.equal((await invoke(wrong, { headers: { 'stripe-signature': sign(wall) }, body: wall })).status, 400);
});

test('the Floor reuses the existing Stripe keys and Supabase project unless dedicated ones are set', async () => {
  const { paymentConfig } = await import('../server/v2-payments.mjs');
  const { v2dbConfig } = await import('../server/v2-store.mjs');
  assert.equal(paymentConfig({ ...env, VERCEL_ENV: 'preview' }).webhook, whsec);
  const live = { ...env, STRIPE_SECRET_KEY: 'sk_live_' + 'a'.repeat(32) };
  assert.throws(() => paymentConfig({ ...live, VERCEL_ENV: 'preview' }), /being connected/);
  assert.equal(paymentConfig({ ...live, VERCEL_ENV: 'production' }).live, true);
  const own = { ...env, DIGIVATED_V2_STRIPE_SECRET_KEY: 'sk_test_' + 'c'.repeat(32), DIGIVATED_V2_STRIPE_WEBHOOK_SECRET: 'whsec_' + 'c'.repeat(32) };
  assert.equal(paymentConfig(own).key, own.DIGIVATED_V2_STRIPE_SECRET_KEY);
  assert.deepEqual(v2dbConfig({ COMMUNITY_SUPABASE_URL: 'https://abc.supabase.co/', COMMUNITY_SUPABASE_SECRET_KEY: 'sb_secret_x' }),
    { url: 'https://abc.supabase.co', key: 'sb_secret_x' });
  assert.equal(v2dbConfig({ COMMUNITY_SUPABASE_URL: 'https://abc.supabase.co' }), null);
  assert.equal(v2dbConfig({ COMMUNITY_SUPABASE_URL: 'https://evil.example', COMMUNITY_SUPABASE_SECRET_KEY: 'x' }), null);
  assert.deepEqual(v2dbConfig({ COMMUNITY_SUPABASE_URL: 'https://abc.supabase.co', COMMUNITY_SUPABASE_SECRET_KEY: 'a',
    DIGIVATED_V2_SUPABASE_URL: 'https://own.supabase.co', DIGIVATED_V2_SUPABASE_SECRET_KEY: 'b' }), { url: 'https://own.supabase.co', key: 'b' });
});

test('signed payment alerts stay separate from fulfillment and IndiePvP', async () => {
  const writes = [];
  const handler = makeStripeWebhookHandler({ env, redis: async command => writes.push(command) });
  for (const site of ['indiepvp', 'digivated']) {
    const body = JSON.stringify({ type: 'payment_intent.payment_failed', data: { object: { metadata: { site } } } });
    assert.equal((await invoke(handler, { headers: { 'stripe-signature': sign(body) }, body })).status, 200);
  }
  assert.equal(writes.length, 1);
  assert.equal(writes[0][1], 'digivated:admin:stripe:paymentFailure');
  assert.deepEqual(writes[0].slice(3), ['EX', 86400]);
});

test('Digivated checkout labels payments and subscriptions without changing amounts', async () => {
  const { openCheckout, checkoutOffer } = await import('../server/v2-payments.mjs');
  const id = '0a000000-0000-4000-8000-00000000000a';
  for (const [kind, amount, interval] of [['instant_launch',100],['instant_launch',500],['wallet_topup',200],['boost',100],['streak_freeze',50],['sponsor_slot',300,'week'],['always_on_today',300,'month']]) {
    const offer = checkoutOffer({ kind, amount, points: 10, requestId: id, listing: id });
    const db = { rpc: async () => ({ data: { id, amount_cents: amount, expires_at: new Date(Date.now()+3600000).toISOString() } }) };
    const request = async (_, path, { form }) => {
      const target = interval ? 'subscription_data' : 'payment_intent_data';
      assert.equal(path, '/checkout/sessions');
      assert.equal(form[target + '[metadata][site]'], 'digivated');
      assert.equal(form[target + '[metadata][digivated_v2_checkout]'], id);
      assert.equal(form['line_items[0][price_data][unit_amount]'], String(amount));
      assert.equal(form['line_items[0][price_data][recurring][interval]'], interval);
      assert.equal(form['payment_method_types[0]'], 'card');
      assert.equal(form['payment_method_types[1]'], 'link');
      assert.equal(form['payment_method_types[2]'], interval || amount < 100 ? undefined : 'cashapp');
      if (kind === 'instant_launch') assert.equal(new URL(form.cancel_url).searchParams.get('launchId'), id);
      return { status: 'open', url: 'https://checkout.stripe.com/c/pay/test' };
    };
    await openCheckout({ db, user: { id }, offer, origin: 'https://digivated.com', request });
  }
});
