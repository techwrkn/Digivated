// HTTP entry points for Stripe: the checkout starter and the signed webhook.
import { redisClient } from './submissions.mjs';
import { verifiedAccount } from './project-account.mjs';
import { resolvePlan } from './plans.mjs';
import { planRank } from '../src/lib/plans.mjs';
import { BillingError, PAID_PLANS, applyStripeEvent, createCheckoutSession, stripeConfig, verifyStripeSignature } from './stripe-billing.mjs';
import { applyWallEvent, isDisputeEvent, isWallEvent, paymentConfig, stripe } from './v2-payments.mjs';
import { checkoutCooledDown, recordPaymentFailure } from './checkout-guard.mjs';
import { V2Error } from './v2-store.mjs';
import { applyDirectoryListingEvent, isDirectoryListingEvent } from './directory-listings.mjs';

const MAX_WEBHOOK_BYTES = 512 * 1024;

function jsonResponse(res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return (status, data) => { res.statusCode = status; res.end(JSON.stringify(data)); };
}

// POST /api/stripe-checkout { plan } with the signed-in account's bearer token.
// Answers { url } for the hosted Checkout page.
export function makeStripeCheckoutHandler(deps = {}) {
  return async (req, res) => {
    const send = jsonResponse(res);
    try {
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); throw new BillingError(405, 'Use the plan buttons to check out.'); }
      const env = deps.env || process.env;
      const cfg = stripeConfig(env);
      const origin = env.SUBMISSIONS_ORIGIN || 'https://digivated.com';
      if (req.headers.origin !== origin || req.headers['sec-fetch-site'] === 'cross-site') throw new BillingError(403, 'Open Digivated and try again.');
      if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new BillingError(415, 'Use the plan buttons to check out.');
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
      if (Buffer.isBuffer(body)) { try { body = JSON.parse(body.toString('utf8')); } catch { body = null; } }
      if (!body || typeof body !== 'object' || !PAID_PLANS.includes(body.plan)) throw new BillingError(400, 'Choose Starter or Pro.');
      if (!cfg.enabled) throw new BillingError(503, 'Checkout is temporarily unavailable. Please try again shortly.');
      const account = await (deps.verifyAccount || verifiedAccount)(req, env, deps.fetcher || fetch);
      if (!account) throw new BillingError(401, 'Sign in to your Digivated account, then choose a plan.');
      const redis = deps.redis || redisClient(env);
      if (await checkoutCooledDown(redis, account.id)) throw new BillingError(429, 'Checkout is paused for this account after repeated declined attempts. Try again tomorrow or contact support@digivated.com.');
      const key = `digivated:stripe:checkout:${account.id}`;
      const attempts = Number(await redis(['INCR', key]));
      if (attempts === 1) await redis(['EXPIRE', key, 3600]);
      if (!Number.isFinite(attempts) || attempts > 20) throw new BillingError(429, 'Too many checkout attempts. Try again in an hour.');
      const current = await resolvePlan({ env, account, redis, fresh: true });
      if (planRank(current.plan) >= planRank(body.plan)) throw new BillingError(409, current.plan === body.plan ? 'You already have this plan.' : 'You already have a higher plan.');
      return send(200, await createCheckoutSession({ cfg, account, plan: body.plan, fetcher: deps.stripeFetcher || deps.fetcher || fetch }));
    } catch (error) {
      if (error instanceof BillingError) return send(error.status, { error: error.message });
      return send(503, { error: 'Checkout is temporarily unavailable. Please try again shortly.' });
    }
  };
}

async function rawBody(req) {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += Buffer.byteLength(chunk);
    if (size > MAX_WEBHOOK_BYTES) throw new BillingError(413, 'Too large.');
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

// POST /api/stripe-webhook. The body must stay raw: the signature covers its exact bytes.
export function makeStripeWebhookHandler(deps = {}) {
  return async (req, res) => {
    const send = jsonResponse(res);
    try {
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(405, { error: 'Method not allowed.' }); }
      const env = deps.env || process.env;
      const cfg = stripeConfig(env);
      // The Floor's purchases arrive on this same endpoint, so the signature is
      // checked whenever the webhook secret exists, even with plan sales off.
      const secret = cfg.enabled ? cfg.webhookSecret
        : /^whsec_[A-Za-z0-9]{16,200}$/.test(env.STRIPE_WEBHOOK_SECRET || '') ? env.STRIPE_WEBHOOK_SECRET : '';
      if (!secret) return send(503, { error: 'Not configured.' });
      const body = await rawBody(req);
      if (!verifyStripeSignature(body, req.headers['stripe-signature'], secret, deps.now)) return send(400, { error: 'Invalid signature.' });
      let event;
      try { event = JSON.parse(body); } catch { return send(400, { error: 'Invalid payload.' }); }
      // Only signed Digivated failures are shown in Money. Never persist buyer details.
      const report = async kind => {
        try {
          await (deps.redis || redisClient(env))(['SET', 'digivated:admin:stripe:' + kind, new Date().toISOString(), 'EX', 86400]);
        } catch { console.warn('Stripe health indicator unavailable'); }
      };
      if (['invoice.payment_failed', 'payment_intent.payment_failed', 'checkout.session.async_payment_failed'].includes(event?.type)) {
        const metadata = event.data?.object?.metadata;
        if (metadata?.site !== 'indiepvp' && (metadata?.site === 'digivated' || isWallEvent(event))) {
          console.warn(JSON.stringify({ event: 'stripe_payment_failed', type: event.type }));
          await report('paymentFailure');
          // Card-testing guard: count the failure, and after three in an
          // hour expire the open session and cool the buyer down for a day.
          if (event.type === 'payment_intent.payment_failed') {
            try {
              const result = await recordPaymentFailure(deps.redis || redisClient(env), event,
                sessionId => stripe(paymentConfig(env), `/checkout/sessions/${encodeURIComponent(sessionId)}/expire`, { form: {} }));
              if (result.cooledDown) console.warn(JSON.stringify({ event: 'checkout_cooldown', failures: result.failures, expired: result.expired }));
            } catch (error) { console.warn('Checkout guard failure handling unavailable', error?.message); }
          }
        }
        return send(200, { received: true });
      }
      // Directory owner listings: separate metadata, same signed endpoint.
      if (isDirectoryListingEvent(event) || ['charge.refunded','charge.dispute.created','charge.dispute.closed'].includes(event?.type)) {
        const directoryResult = await (deps.applyDirectoryListingEvent || applyDirectoryListingEvent)(event, deps.redis || redisClient(env));
        if (directoryResult.handled) return send(200, { received: true });
        if (isDirectoryListingEvent(event)) return send(200, { received: true });
      }
      // IndiePvP sells through the same Stripe account and looks after its own payments.
      if (event?.data?.object?.metadata?.site === 'indiepvp') return send(200, { received: true });
      const sharedDispute = isDisputeEvent(event) && (!env.DIGIVATED_V2_STRIPE_WEBHOOK_SECRET || env.DIGIVATED_V2_STRIPE_WEBHOOK_SECRET === secret);
      if (isWallEvent(event) || sharedDispute) {
        try {
          await (deps.applyWallEvent || applyWallEvent)(event, paymentConfig(env));
        } catch (error) {
          // 4xx means the event can never apply; anything else is retried by Stripe.
          const status = error instanceof V2Error && error.status < 500 ? error.status : 500;
          await report('webhookFailure');
          console.warn(JSON.stringify({ event: 'stripe_webhook', wall: true, outcome: 'error', status }));
          return send(status, { error: status < 500 ? error.message : 'Temporary failure.' });
        }
        console.info(JSON.stringify({ event: 'stripe_webhook', wall: true, type: String(event.type || '').slice(0, 80) }));
        if (!sharedDispute || !cfg.enabled) return send(200, { received: true });
      }
      if (!cfg.enabled) return send(503, { error: 'Not configured.' });
      const redis = deps.redis || redisClient(env);
      const result = await applyStripeEvent(event, redis);
      console.info(JSON.stringify({ event: 'stripe_webhook', type: String(event?.type || '').slice(0, 80), handled: result.handled }));
      // Unhandled event types still get 200 so Stripe does not keep retrying them.
      return send(200, { received: true });
    } catch (error) {
      if (error instanceof BillingError) return send(error.status, { error: error.message });
      // A storage failure must return an error so Stripe retries the event.
      console.warn(JSON.stringify({ event: 'stripe_webhook', outcome: 'error' }));
      return send(500, { error: 'Temporary failure.' });
    }
  };
}
