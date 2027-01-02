// Card-testing guard for every Digivated Stripe Checkout flow.
//
// Jan 1 2027 a verified account ran 16 wallet top-up attempts with 16
// different cards in 92 seconds inside one hosted Checkout session.
// Stripe Radar blocked 13 as highest risk and issuers declined 3, but a
// hosted session lets a buyer retry card after card, so the session
// itself has to die after a few failures and the account has to cool
// down before it can open another one. Forcing 3D Secure where the
// issuer supports it and requiring a billing address give Radar real
// signals instead of a bare card number.
import { createHash } from 'node:crypto';
export class CheckoutGuardError extends Error { constructor(status, message) { super(message); this.status = status; } }
const V2Error = CheckoutGuardError;

export const DECLINE_HELP = 'If your card is declined, please try a different card or contact support@digivated.com. Repeated declined attempts pause checkout for your account.';

// Form fields merged into every Checkout Session creation.
export function cardGuardFields(detail) {
  return {
    'payment_method_options[card][request_three_d_secure]': 'any',
    billing_address_collection: 'required',
    'custom_text[submit][message]': detail ? `${detail} ${DECLINE_HELP}` : DECLINE_HELP,
  };
}

const emailKey = email => createHash('sha256').update(String(email || '').trim().toLowerCase()).digest('hex').slice(0, 32);
const cooldownKey = subject => `digivated:checkout:cooldown:${subject}`;
const sessionKey = checkout => `digivated:checkout:session:${checkout}`;

const INCR_WINDOW = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n";

async function bump(redis, key, windowSeconds) {
  return Number(await redis(['EVAL', INCR_WINDOW, '1', key, String(windowSeconds)]));
}

/**
 * Velocity and cooldown gate run before a Checkout Session is created.
 * Subjects are the account, the buyer email and the network visitor
 * hash, so rotating one of them does not reset the limit. Redis is an
 * existing production dependency; if it is unreachable checkout stays
 * open (3D Secure and Radar still apply) rather than taking sales down.
 */
export async function guardCheckoutCreation(redis, { accountId = null, email = null, visitor = null } = {}) {
  const subjects = [
    accountId && [`account:${accountId}`, 6],
    email && [`email:${emailKey(email)}`, 6],
    visitor && [`visitor:${visitor}`, 12],
  ].filter(Boolean);
  try {
    for (const [subject] of subjects) {
      if (await redis(['GET', cooldownKey(subject)])) {
        throw new V2Error(429, 'Checkout is paused for this account after repeated declined attempts. Try again tomorrow or contact support@digivated.com.');
      }
    }
    for (const [subject, limit] of subjects) {
      const attempts = await bump(redis, `digivated:checkout:create:${subject}`, 3600);
      if (Number.isFinite(attempts) && attempts > limit) {
        throw new V2Error(429, 'Too many checkout attempts. Try again in an hour.');
      }
    }
  } catch (error) {
    if (error instanceof V2Error) throw error;
    console.warn('Checkout guard unavailable', error?.message);
  }
}

/** Remember which session and buyer a checkout belongs to, for the failure webhook. */
export async function rememberCheckoutSession(redis, checkout, { accountId = null, email = null, visitor = null, sessionId }) {
  try {
    await redis(['SET', sessionKey(checkout), JSON.stringify({ accountId, email, visitor, sessionId }), 'EX', 86400]);
  } catch (error) {
    console.warn('Checkout session record unavailable', error?.message);
  }
}

/**
 * One failed payment attempt. After three failures in an hour the open
 * session is expired so no more cards can be tried in it, and the
 * account, email and network cool down for a day. Returns what happened
 * for tests and logs. Never stores card data.
 */
export async function recordPaymentFailure(redis, event, expireSession) {
  const object = event?.data?.object;
  const metadata = object?.metadata || {};
  const checkout = metadata.digivated_v2_checkout || metadata.directory_listing_id || metadata.account_id || null;
  if (!checkout || metadata.site !== 'digivated') return { handled: false };
  let record = null;
  try {
    const raw = await redis(['GET', sessionKey(checkout)]);
    record = raw ? JSON.parse(raw) : null;
  } catch { /* fall through with the checkout id as the only subject */ }
  const subjects = [
    (record?.accountId || metadata.account_id) && `account:${record?.accountId || metadata.account_id}`,
    record?.email && `email:${emailKey(record.email)}`,
    record?.visitor && `visitor:${record.visitor}`,
    `checkout:${checkout}`,
  ].filter(Boolean);
  let failures = 0;
  for (const subject of subjects) {
    failures = Math.max(failures, await bump(redis, `digivated:checkout:fail:${subject}`, 3600));
  }
  let expired = false;
  if (failures >= 3) {
    for (const subject of subjects) await redis(['SET', cooldownKey(subject), '1', 'EX', 86400]);
    if (record?.sessionId && expireSession) {
      try { await expireSession(record.sessionId); expired = true; }
      catch (error) { console.warn('Checkout session expire failed', error?.message); }
    }
  }
  return { handled: true, failures, expired, cooledDown: failures >= 3 };
}

/** True when this account is in declined-attempt cooldown. */
export async function checkoutCooledDown(redis, accountId) {
  try { return Boolean(await redis(['GET', cooldownKey(`account:${accountId}`)])); }
  catch { return false; }
}
