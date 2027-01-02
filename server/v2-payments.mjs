import { STRIPE_API, verifyStripeSignature } from './stripe-billing.mjs';
import { account, action, endpoint, inputBody, requestOrigin, rows, UUID, V2Error, v2db, visitorHash } from './v2-store.mjs';
import { notifyPayment } from './v2-notify.mjs';
import { redisClient } from './submissions.mjs';
import { cardGuardFields, guardCheckoutCreation, rememberCheckoutSession } from './checkout-guard.mjs';
const safeRedis = () => { try { return redisClient(); } catch { return async () => { throw new Error('no redis'); }; } };

const packs = new Map([[200, 20], [500, 55], [1000, 120]]);
const offers = {
  instant_launch: 'Instant Launch',
  boost: 'Leaderboard Boost',
  wallet_topup: 'Prepaid Point Wallet',
  always_on_today: 'Always on Today',
  sponsor_slot: 'Sponsor Slot',
  streak_freeze: '7-day Discovery Streak Freeze',
};
/** What renews, and how often. */
export const recurring = new Map([['always_on_today', 'month'], ['sponsor_slot', 'week']]);

// Fixed GA item identity per offer. The extra-project instant launch is its
// own item so $5 sales stay distinct from the $1 launch in GA reports.
const purchaseItems = {
  instant_launch: ['instant_launch', 'Instant Launch'],
  extra_project_instant_launch: ['extra_project_instant_launch', 'Digivated extra project · Instant Launch'],
  boost: ['boost', 'Leaderboard Boost'],
  wallet_topup: ['wallet_topup', 'Prepaid Point Wallet'],
  always_on_today: ['always_on_today', 'Always on Today'],
  sponsor_slot: ['sponsor_slot', 'Sponsor Slot'],
  streak_freeze: ['streak_freeze', '7-day Discovery Streak Freeze'],
};

export function purchasePayload(checkout) {
  const itemKey = checkout.kind === 'instant_launch' && checkout.amount_cents === 500
    ? 'extra_project_instant_launch' : checkout.kind;
  const [item_id, item_name] = purchaseItems[itemKey] || [];
  if (!item_id || !UUID.test(checkout.id || '') || !Number.isInteger(checkout.amount_cents) || checkout.amount_cents <= 0) {
    throw new V2Error(400, 'This checkout cannot be verified.');
  }
  const value = checkout.amount_cents / 100;
  return {
    transaction_id: checkout.id,
    value,
    currency: 'USD',
    checkout_type: checkout.kind,
    items: [{ item_id, item_name, price: value, quantity: 1 }],
  };
}

/**
 * Verify a Stripe Checkout Session against the signed-in user and the
 * server checkout record. Returns a safe GA purchase payload, or a pending
 * marker while Stripe has not finished recording the payment. The amount
 * and offer always come from the database record, never from the browser.
 * Subscription renewals never pass through here: they have no browser
 * return and no stored GA client id or consent, so they are not counted
 * in GA rather than attributed by guesswork.
 */
export function verifyPurchaseSession(session, user, checkout, live) {
  if (!session || session.object !== 'checkout.session' || session.livemode !== live) {
    throw new V2Error(400, 'This checkout cannot be verified.');
  }
  if (session.status === 'open') return { status: 'pending' };
  if (session.status !== 'complete') throw new V2Error(400, 'This checkout cannot be verified.');
  const checkoutId = session.metadata?.digivated_v2_checkout;
  if (!UUID.test(checkoutId || '') || session.client_reference_id !== user?.id ||
      !checkout || checkout.id !== checkoutId || checkout.user_id !== user.id ||
      !Object.hasOwn(offers, checkout.kind)) {
    throw new V2Error(403, 'This checkout does not belong to your account.');
  }
  const expectedMode = recurring.has(checkout.kind) ? 'subscription' : 'payment';
  if (session.mode !== expectedMode || session.currency !== 'usd' ||
      session.amount_total !== checkout.amount_cents) {
    throw new V2Error(400, 'This checkout cannot be verified.');
  }
  if (session.payment_status !== 'paid') return { status: 'pending' };
  return { status: 'verified', purchase: purchasePayload(checkout) };
}

export function checkoutOffer(body) {
  const mode = body.kind;
  if (!Object.hasOwn(offers, mode)) throw new V2Error(400, 'Choose a checkout offer.');
  const listing = body.listing || null;
  if (!UUID.test(body.requestId || '') || (listing !== null && !UUID.test(listing)) ||
      (['instant_launch', 'boost', 'always_on_today', 'sponsor_slot'].includes(mode) && !listing)) {
    throw new V2Error(400, 'Choose a listing and checkout offer.');
  }
  const dofollow = mode === 'sponsor_slot' && body.dofollow === true;
  const points = mode === 'boost' ? body.points : mode === 'wallet_topup' ? packs.get(body.amount) : mode === 'instant_launch' ? 10 : 0;
  if (mode === 'boost' && (!Number.isInteger(points) || points < 10 || points > 10000)) {
    throw new V2Error(400, 'A direct boost must be between 10 and 10,000 points.');
  }
  if (mode === 'wallet_topup' && !points) throw new V2Error(400, 'Choose a $2, $5 or $10 pack.');
  const amount = {
    instant_launch: 100, boost: points * 10, wallet_topup: body.amount,
    always_on_today: 300, sponsor_slot: dofollow ? 500 : 300, streak_freeze: 50,
  }[mode];
  return { mode, listing, requestId: body.requestId, amount, points, dofollow };
}

// Uses Digivated's existing Stripe account and webhook unless a dedicated pair
// is set. Outside production only test-mode keys are accepted, so a preview can
// never take a real payment.
export function paymentConfig(env = process.env) {
  const dedicated = env.DIGIVATED_V2_STRIPE_SECRET_KEY || env.DIGIVATED_V2_STRIPE_WEBHOOK_SECRET;
  const key = dedicated ? env.DIGIVATED_V2_STRIPE_SECRET_KEY : env.STRIPE_SECRET_KEY;
  const webhook = dedicated ? env.DIGIVATED_V2_STRIPE_WEBHOOK_SECRET : env.STRIPE_WEBHOOK_SECRET;
  if (!/^whsec_[A-Za-z0-9]+$/.test(webhook || '') || !/^(sk|rk)_(test|live)_[A-Za-z0-9]+$/.test(key || '') ||
      (env.VERCEL_ENV !== 'production' && !/^(sk|rk)_test_/.test(key))) {
    throw new V2Error(503, 'Checkout is being connected.');
  }
  return { key, webhook, live: /^(sk|rk)_live_/.test(key) };
}

// True for Stripe events that belong to a Wall purchase (points, wallet packs,
// Always on Today, sponsor slots, streak freezes) rather than a Starter/Pro plan.
// Disputes and refunds carry no checkout metadata, so they are matched by payment intent.
export const isDisputeEvent = event => ['charge.dispute.created', 'charge.dispute.closed', 'charge.refunded'].includes(event?.type);

// Stripe API versions from 2025-03-31 keep an invoice's subscription details under parent.
const invoiceCheckout = invoice => (invoice?.parent?.subscription_details || invoice?.subscription_details)?.metadata?.digivated_v2_checkout;

export function isWallEvent(event) {
  const object = event?.data?.object;
  return UUID.test(object?.metadata?.digivated_v2_checkout || '') ||
    UUID.test(invoiceCheckout(object) || '');
}

export async function stripe(config, path, { form, idempotency, method = form ? 'POST' : 'GET' } = {}) {
  const response = await fetch(STRIPE_API + path, {
    method, body: form ? new URLSearchParams(form) : undefined,
    headers: {
      Authorization: 'Bearer ' + config.key, 'Stripe-Version': '2024-06-20',
      ...(idempotency ? { 'Idempotency-Key': idempotency } : {}),
    },
    signal: AbortSignal.timeout(15000), redirect: 'error',
  });
  if (!response.ok) {
    console.warn('Digivated v2 Stripe request failed', response.status);
    throw Object.assign(new V2Error(response.status === 404 ? 404 : 503, response.status === 404 ? 'Checkout not found.' : 'Checkout is temporarily unavailable.'), { stripe: response.status });
  }
  return response.json();
}

export const handleCheckout = endpoint('POST', async req => {
  const body = await inputBody(req);
  const config = paymentConfig();
  const user = await account(req);
  const offer = checkoutOffer(body);
  if (offer.mode === 'instant_launch' && body.extraProject === true) offer.amount = 500;
  const visitor = visitorHash(req);
  // Signed-in verified account is already required by account(); this adds
  // velocity limits and the declined-attempt cooldown on top.
  await guardCheckoutCreation(safeRedis(), { accountId: user.id, email: user.email, visitor });
  const { url } = await openCheckout({ config, db: v2db(), user, offer, origin: requestOrigin(req), visitor });
  return { url };
});

/** Opens a Stripe payment page for an offer. Nothing is charged until the maker pays on it. */
export async function openCheckout({ config, db, user, offer, origin, visitor = null, request = stripe, redis = null }) {
  // The database checks ownership, status and the exact price under its submission lock.
  const checkout = await action(db, 'checkout', user.id, { ...offer, visitor });
  const additional = offer.mode === 'instant_launch' && checkout.amount_cents === 500;
  const interval = recurring.get(offer.mode);
  const successPath = offer.mode === 'instant_launch' ? '/submit' : '/';
  const kind = additional ? 'extra_project_instant_launch' : offer.mode;
  const name = additional ? 'Digivated extra project · Instant Launch' : 'Digivated · ' + offers[offer.mode];
  const detail = {
    instant_launch: 'Permanent listing with 10 launch points. One-time payment.',
    boost: offer.points + ' leaderboard points. One-time payment.',
    wallet_topup: offer.points + ' prepaid points. One-time payment.',
    always_on_today: 'One point every day. Renews monthly until canceled.',
    sponsor_slot: 'Weekly sponsorship' + (offer.dofollow ? ' with a dofollow link' : '') + '. Renews until canceled.',
    streak_freeze: 'Protect your discovery streak for 7 days. One-time payment.',
  }[offer.mode];
  const target = interval ? 'subscription_data' : 'payment_intent_data';
  // Preserve the return URL across retries even when the user opens the
  // branch alias and its immutable deployment URL in different tabs.
  const session = await request(config, '/checkout/sessions', {
    idempotency: 'digivated-v2:' + checkout.id,
    form: {
      mode: interval ? 'subscription' : 'payment',
      client_reference_id: user.id,
      customer_email: user.email,
      ...cardGuardFields(detail),
      'payment_method_types[0]': 'card',
      'payment_method_types[1]': 'link',
      ...(!interval && checkout.amount_cents >= 100 ? { 'payment_method_types[2]': 'cashapp' } : {}),
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(checkout.amount_cents),
      'line_items[0][price_data][product_data][name]': name,
      'line_items[0][price_data][product_data][description]': detail,
      'metadata[digivated_v2_checkout]': checkout.id,
      'metadata[site]': 'digivated',
      'metadata[kind]': kind,
      [target + '[metadata][site]']: 'digivated',
      [target + '[metadata][kind]']: kind,
      [target + '[metadata][digivated_v2_checkout]']: checkout.id,
      [target + '[description]']: name + ' · ' + detail,
      ...(interval ? {
        'line_items[0][price_data][recurring][interval]': interval,
      } : {}),
      expires_at: String(Math.floor(Date.parse(checkout.expires_at) / 1000)),
      success_url: origin + successPath + '?payment=success&session_id={CHECKOUT_SESSION_ID}' + (offer.mode === 'instant_launch' ? '&launchId=' + offer.listing : ''),
      cancel_url: origin + successPath + '?payment=canceled' + (offer.mode === 'instant_launch' ? '&launchId=' + offer.listing : ''),
    },
  });
  if (session.status !== 'open' || new URL(session.url || 'https://invalid.example').origin !== 'https://checkout.stripe.com') {
    throw new V2Error(409, 'This checkout has already finished. Refresh before trying again.');
  }
  await rememberCheckoutSession(redis || safeRedis(), checkout.id,
    { accountId: user.id, email: user.email, visitor, sessionId: session.id });
  return { url: session.url, cents: checkout.amount_cents, interval: interval || null, expiresAt: checkout.expires_at };
}

// Authenticated verification for the GA purchase event on the success
// return. The browser supplies only the Stripe session id; Stripe and the
// checkout record decide whether a purchase happened and for how much.
export const handleCheckoutVerify = endpoint('POST', async req => {
  const body = await inputBody(req);
  const config = paymentConfig();
  const user = await account(req);
  if (!/^cs_(?:test|live)_[A-Za-z0-9]+$/.test(body.sessionId || '')) {
    throw new V2Error(400, 'This checkout cannot be verified.');
  }
  const session = await stripe(config, '/checkout/sessions/' + encodeURIComponent(body.sessionId));
  const checkoutId = session.metadata?.digivated_v2_checkout;
  const checkout = UUID.test(checkoutId || '')
    ? await rows(v2db().from('digivated_v2_checkout')
        .select('id,user_id,kind,amount_cents').eq('id', checkoutId).maybeSingle())
    : null;
  return verifyPurchaseSession(session, user, checkout, config.live);
});

async function rawBody(req) {
  let raw = req.body;
  if (raw === undefined) {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
      bytes += Buffer.byteLength(chunk);
      if (bytes > 512_000) throw new V2Error(413, 'Payload too large.');
      chunks.push(Buffer.from(chunk));
    }
    raw = Buffer.concat(chunks);
  }
  if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 512_000) throw new V2Error(400, 'Expected the raw Stripe payload.');
  return raw;
}

export async function syncSubscription(db, config, event, provider, invoice = null) {
  if (!/^sub_[A-Za-z0-9]+$/.test(provider || '')) return null;
  const subscription = await stripe(config, '/subscriptions/' + provider);
  const checkout = subscription.metadata?.digivated_v2_checkout;
  if (!UUID.test(checkout || '') || !subscription.current_period_end) return null;
  if (invoice && (invoice.currency !== 'usd' || !Number.isInteger(invoice.amount_paid) || invoice.status !== 'paid')) {
    throw new V2Error(400, 'Invalid subscription invoice.');
  }
  const period = invoice?.lines?.data?.find(line => line.type === 'subscription')?.period;
  return action(db, 'payment', null, {
    checkout, subscription: provider, status: subscription.status, renewal: true,
    version: event.created * 10 + (event.type === 'customer.subscription.deleted' ? 3 : invoice ? 2 : 1),
    intent: invoice?.payment_intent || null,
    periodStart: period?.start ? new Date(period.start * 1000).toISOString() : null,
    grantPeriodEnd: period?.end ? new Date(period.end * 1000).toISOString() : null,
    periodEnd: new Date(subscription.current_period_end * 1000).toISOString(),
    source: invoice ? 'invoice:' + invoice.id : 'stripe-event:' + event.id, amount: invoice?.amount_paid || 0,
  });
}

export const handlePayment = endpoint('POST', async req => {
  const config = paymentConfig();
  const raw = await rawBody(req);
  if (!verifyStripeSignature(raw, req.headers['stripe-signature'], config.webhook)) throw new V2Error(400, 'Invalid signature.');
  let event;
  try { event = JSON.parse(raw); } catch { throw new V2Error(400, 'Invalid Stripe payload.'); }
  return applyWallEvent(event, config);
});

// Records a verified Stripe event against the Floor. Every write is keyed by a
// unique source_ref in the database, so Stripe retries are harmless.
export async function applyWallEvent(event, config = paymentConfig(), open = v2db) {
  if (event.livemode !== config.live) throw new V2Error(400, 'Wrong Stripe mode.');
  const object = event.data?.object;
  if (!object?.id) throw new V2Error(400, 'Invalid Stripe object.');
  if (event.type === 'charge.refunded') {
    // A full refund is final, so it is held like a lost dispute. A partial refund keeps the purchase.
    if (object.refunded === true && object.payment_intent) {
      await action(open(), 'dispute', null, { intent: object.payment_intent, dispute: 'refund:' + object.id, outcome: 'lost' });
    }
  } else if (isDisputeEvent(event)) {
    if (!object.payment_intent) throw new V2Error(400, 'Missing disputed payment intent.');
    const outcome = event.type === 'charge.dispute.created' ? 'open' : object.status === 'won' ? 'won' : 'lost';
    await action(open(), 'dispute', null, { intent: object.payment_intent, dispute: object.id, outcome });
  } else if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type) && object.mode === 'payment') {
    const checkout = object.metadata?.digivated_v2_checkout;
    if (UUID.test(checkout || '') && object.payment_status === 'paid' && object.currency === 'usd') {
      const db = open();
      const result = await action(db, 'payment', null, { checkout, source: 'checkout:' + object.id, intent: object.payment_intent, amount: object.amount_total });
      // Only the first delivery of a payment is announced; Stripe retries come back as duplicates.
      if (result?.ok) await notifyPayment(db, checkout);
    }
  } else if (event.type === 'invoice.paid') {
    const checkout = invoiceCheckout(object);
    if (UUID.test(checkout || '')) {
      const db = open();
      // The event arrives in the endpoint's API version, which may leave out the payment intent and
      // the subscription. Reading the invoice back returns the version this code is written for.
      const invoice = await stripe(config, '/invoices/' + encodeURIComponent(object.id));
      const result = await syncSubscription(db, config, event, invoice.subscription, invoice);
      if (result?.ok && object.billing_reason === 'subscription_create') await notifyPayment(db, checkout);
    }
  } else if (['customer.subscription.updated', 'customer.subscription.deleted'].includes(event.type)) {
    if (UUID.test(object.metadata?.digivated_v2_checkout || '')) {
      await syncSubscription(open(), config, event, object.id);
    }
  }
  return { received: true };
}
