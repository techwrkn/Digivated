// Stripe billing for the one-time Starter ($3) and Pro ($5) plans.
//
// Money never touches this site: buyers pay on Stripe-hosted Checkout, and a
// signed webhook records the sale against the Digivated account that started
// it. The plan is then read from that record, so there is nothing to verify by
// hand and no license key or receipt email to type in.
//
// Only the secret key, webhook secret and price IDs live in the environment.
// Card numbers never reach this code. Redis keeps the sale record (plan, account,
// amount, status) and no email address; Stripe is the system of record.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { PLANS, planOf, planRank } from '../src/lib/plans.mjs';
import { DECLINE_HELP } from './checkout-guard.mjs';

export const STRIPE_API = 'https://api.stripe.com/v1';
export const PAID_PLANS = Object.freeze(['starter', 'member']);
// Tolerated clock skew between Stripe and this server when checking signatures.
const SIGNATURE_TOLERANCE_SECONDS = 300;
const PRICE_ID = /^price_[A-Za-z0-9]{8,80}$/;

export const saleKey = sessionId => `digivated:stripe:sale:${sessionId}`;
export const accountSalesKey = accountId => `digivated:stripe:account:${accountId}`;
export const intentKey = intentId => `digivated:stripe:intent:${intentId}`;
export const planCacheKey = accountId => `digivated:account-plan:${accountId}`;
const PLAN_CACHE_SECONDS = 7 * 24 * 60 * 60;

export class BillingError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const expectedAmountCents = plan => (planOf(plan).priceUSD || 0) * 100;

// Checkout is open only when every value is present and well formed, so a
// half-configured deployment can never take a payment it cannot honor.
export function stripeConfig(env = process.env) {
  const secretKey = env.STRIPE_SECRET_KEY || '';
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET || '';
  const prices = { starter: env.STRIPE_PRICE_STARTER || '', member: env.STRIPE_PRICE_PRO || '' };
  let origin;
  try { origin = new URL(env.APP_ORIGIN || 'https://digivated.com'); } catch { return { enabled: false }; }
  const keyOk = /^(sk|rk)_(live|test)_[A-Za-z0-9]{16,400}$/.test(secretKey);
  const hookOk = /^whsec_[A-Za-z0-9]{16,200}$/.test(webhookSecret);
  const pricesOk = PRICE_ID.test(prices.starter) && PRICE_ID.test(prices.member);
  if (env.STRIPE_ENABLED !== 'true' || !keyOk || !hookOk || !pricesOk || origin.protocol !== 'https:') return { enabled: false };
  return { enabled: true, secretKey, webhookSecret, prices, origin: origin.origin };
}

// What the site shows when it asks whether a plan can be bought right now.
export function stripeOffers(env = process.env) {
  const cfg = stripeConfig(env);
  if (!cfg.enabled) return { starter: null, member: null };
  return {
    starter: { price: expectedAmountCents('starter'), limit: PLANS.starter.limit },
    member: { price: expectedAmountCents('member') },
  };
}

function form(fields) {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) body.append(key, String(value));
  return body;
}

// Creates a hosted Checkout Session for one plan and returns its URL.
export async function createCheckoutSession({ cfg, account, plan, fetcher = fetch }) {
  if (!cfg?.enabled) throw new BillingError(503, 'Checkout is temporarily unavailable. Please try again shortly.');
  if (!PAID_PLANS.includes(plan)) throw new BillingError(400, 'Choose Starter or Pro.');
  const name = planOf(plan).name;
  const benefits = plan === 'starter'
    ? 'Up to 3 projects and a promotional post on X.'
    : 'Unlimited projects, a promotional post on X and 1on1 Verified Direct Product Feedback for one project.';
  const body = form({
    mode: 'payment',
    'line_items[0][price]': cfg.prices[plan],
    'line_items[0][quantity]': 1,
    // Locks the email to the signed-in account and ties the sale to it.
    customer_email: account.email,
    'payment_method_options[card][request_three_d_secure]': 'any',
    billing_address_collection: 'required',
    client_reference_id: account.id,
    'metadata[site]': 'digivated',
    'metadata[plan]': plan,
    'metadata[account_id]': account.id,
    'payment_intent_data[metadata][site]': 'digivated',
    'payment_intent_data[metadata][plan]': plan,
    'payment_intent_data[metadata][account_id]': account.id,
    'payment_intent_data[description]': `Digivated ${name} plan (one-time). ${benefits}`,
    customer_creation: 'always',
    'invoice_creation[enabled]': 'true',
    'invoice_creation[invoice_data][description]': `Digivated ${name} plan (one-time purchase). ${benefits}`,
    'invoice_creation[invoice_data][metadata][plan]': plan,
    'custom_text[submit][message]': `${benefits} No badge required. One-time purchase. No subscription and no recurring charges. ${DECLINE_HELP}`,
    allow_promotion_codes: 'true',
    success_url: `${cfg.origin}/checkout/success?plan=${plan}`,
    cancel_url: `${cfg.origin}/checkout/canceled`,
  });
  let response;
  try {
    response = await fetcher(`${STRIPE_API}/checkout/sessions`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${cfg.secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
  } catch { throw new BillingError(503, 'Checkout is temporarily unavailable. Please try again shortly.'); }
  let data;
  try { data = await response.json(); } catch { data = null; }
  const url = data?.url;
  if (!response.ok || typeof url !== 'string' || new URL(url).origin !== 'https://checkout.stripe.com') {
    throw new BillingError(503, 'Checkout is temporarily unavailable. Please try again shortly.');
  }
  return { url };
}

// Stripe signs `${timestamp}.${rawBody}` with the endpoint secret (HMAC-SHA256).
export function verifyStripeSignature(rawBody, header, secret, now = Date.now()) {
  if (typeof rawBody !== 'string' || typeof header !== 'string' || !secret) return false;
  const parts = header.split(',').map(part => part.trim().split('='));
  const timestamp = Number(parts.find(([key]) => key === 't')?.[1]);
  const signatures = parts.filter(([key]) => key === 'v1').map(([, value]) => value);
  if (!Number.isInteger(timestamp) || !signatures.length) return false;
  if (Math.abs(now / 1000 - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest();
  return signatures.some(signature => {
    if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
    return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
  });
}

const parse = raw => { try { return typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return null; } };

// The best active plan this account has bought, or 'free'.
export async function stripePlanFor(redis, accountId) {
  const ids = await redis(['SMEMBERS', accountSalesKey(accountId)]);
  if (!Array.isArray(ids) || !ids.length) return 'free';
  const rows = await redis(['MGET', ...ids.map(saleKey)]);
  let best = 'free';
  for (const raw of Array.isArray(rows) ? rows : []) {
    const sale = parse(raw);
    if (sale?.status === 'active' && PAID_PLANS.includes(sale.plan) && planRank(sale.plan) > planRank(best)) best = sale.plan;
  }
  return best;
}

// Keep the cached plan in step with the sale records. Admin publishing reads this cache.
async function refreshPlanCache(redis, accountId) {
  const plan = await stripePlanFor(redis, accountId);
  await redis(['SET', planCacheKey(accountId), JSON.stringify({ plan, checkedAt: Date.now() }), 'EX', PLAN_CACHE_SECONDS]);
  return plan;
}

// Only a paid Checkout for exactly our price, started by a Digivated account, counts.
function acceptableSession(session) {
  if (!session || session.object !== 'checkout.session' || session.mode !== 'payment') return null;
  if (session.payment_status !== 'paid') return null;
  const plan = session.metadata?.plan;
  const accountId = session.metadata?.account_id;
  if (!PAID_PLANS.includes(plan) || typeof accountId !== 'string' || !accountId) return null;
  if (session.client_reference_id !== accountId) return null;
  // Exactly the list price in USD, or less only when a promotion code explains it.
  const expected = expectedAmountCents(plan);
  const discounted = Number.isInteger(session.amount_total) && session.amount_total < expected && session.total_details?.amount_discount > 0;
  if (String(session.currency).toLowerCase() !== 'usd' || !(session.amount_total === expected || discounted)) return null;
  if (typeof session.id !== 'string' || !/^cs_[A-Za-z0-9_]{8,200}$/.test(session.id)) return null;
  return { plan, accountId, sessionId: session.id, intentId: typeof session.payment_intent === 'string' ? session.payment_intent : '', amount: session.amount_total };
}

async function setStatus(redis, intentId, status) {
  if (!intentId) return null;
  const sessionId = await redis(['GET', intentKey(intentId)]);
  if (typeof sessionId !== 'string' || !sessionId) return null;
  const sale = parse(await redis(['GET', saleKey(sessionId)]));
  if (!sale) return null;
  if (sale.status !== status) {
    await redis(['SET', saleKey(sessionId), JSON.stringify({ ...sale, status, updatedAt: new Date().toISOString() })]);
  }
  return refreshPlanCache(redis, sale.accountId);
}

// Applies one verified Stripe event. Retries repair the indexes without resetting the sale status.
export async function applyStripeEvent(event, redis) {
  const object = event?.data?.object;
  switch (event?.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const sale = acceptableSession(object);
      if (!sale) return { handled: false };
      const record = { plan: sale.plan, accountId: sale.accountId, intentId: sale.intentId, amount: sale.amount, status: 'active', at: new Date().toISOString() };
      const created = await redis(['SET', saleKey(sale.sessionId), JSON.stringify(record), 'NX']);
      const saved = created === 'OK' ? record : parse(await redis(['GET', saleKey(sale.sessionId)]));
      if (!saved || saved.accountId !== sale.accountId || saved.plan !== sale.plan || saved.intentId !== sale.intentId) {
        throw new Error('Checkout sale record does not match the verified session.');
      }
      if (saved.intentId) await redis(['SET', intentKey(saved.intentId), sale.sessionId]);
      await redis(['SADD', accountSalesKey(saved.accountId), sale.sessionId]);
      await refreshPlanCache(redis, saved.accountId);
      return { handled: true, granted: true };
    }
    case 'charge.refunded': {
      if (!object?.refunded && !(object?.amount_refunded > 0)) return { handled: false };
      return { handled: Boolean(await setStatus(redis, object.payment_intent, 'refunded')) };
    }
    case 'charge.dispute.created':
      return { handled: Boolean(await setStatus(redis, object?.payment_intent, 'disputed')) };
    case 'charge.dispute.closed':
      // A won dispute restores the plan; a lost one stays revoked.
      return { handled: Boolean(await setStatus(redis, object?.payment_intent, object?.status === 'won' ? 'active' : 'chargeback')) };
    default:
      return { handled: false };
  }
}
