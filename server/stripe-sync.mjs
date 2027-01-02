// Keeps the money the owner sees equal to what Stripe took. Webhooks record a payment within seconds;
// this reads Stripe's own list of charges every hour and records anything they missed.
import { UUID, action, rows, v2db } from './v2-store.mjs';
import { paymentConfig, stripe, syncSubscription } from './v2-payments.mjs';
import { mayCancel } from './v2-plans.mjs';

const KEY = 'digivated:admin:stripe';
const DAYS = 90;
const GRACE = 10 * 60e3; // A payment this new still belongs to its webhook.
const table = db => db.from('digivated_v2_payments');
const FIELDS = 'source_ref,checkout_id,intent,amount_cents,held';

// IndiePvP takes payments through the same Stripe account and marks each one as its own.
const elsewhere = charge => charge.metadata?.site === 'indiepvp' ||
  charge.invoice?.subscription_details?.metadata?.site === 'indiepvp' ||
  charge.invoice?.parent?.subscription_details?.metadata?.site === 'indiepvp';

async function paidCharges(config, now) {
  const found = [], since = Math.floor(now / 1000) - DAYS * 86400;
  for (let page = 0, after = ''; page < 100; page++) {
    const { data, has_more: more } = await stripe(config, `/charges?limit=100&created[gte]=${since}&expand[]=data.invoice${after && '&starting_after=' + after}`);
    found.push(...data.filter(charge => charge.paid && charge.status === 'succeeded' && charge.amount_captured > 0 && !elsewhere(charge)));
    if (!more) return found;
    after = data.at(-1).id;
  }
  throw new Error('Too many charges to check at once.');
}

async function byIntent(db, intents) {
  const found = new Map();
  for (let start = 0; start < intents.length; start += 100) {
    for (const row of await rows(table(db).select(FIELDS).in('intent', intents.slice(start, start + 100)))) found.set(row.intent, row);
  }
  return found;
}

/** Records one charge the webhooks missed, delivering what was bought when it is a board purchase. */
async function recover(db, config, charge, intent) {
  const invoice = charge.invoice?.id ? charge.invoice : null;
  const at = new Date(charge.created * 1000).toISOString();
  let source, buyer = null;
  if (invoice?.subscription) {
    const result = await syncSubscription(db, config, { created: charge.created }, invoice.subscription, { ...invoice, payment_intent: intent });
    if (result && !result.ignored) source = 'invoice:' + invoice.id;
  } else {
    const session = (await stripe(config, `/checkout/sessions?limit=1&payment_intent=${encodeURIComponent(intent)}`)).data[0];
    const checkout = session?.metadata?.digivated_v2_checkout;
    if (UUID.test(session?.client_reference_id || '')) buyer = session.client_reference_id;
    if (UUID.test(checkout || '')) {
      const result = await action(db, 'payment', null, { checkout, source: 'checkout:' + session.id, intent, amount: session.amount_total });
      if (!result.ignored) source = 'checkout:' + session.id;
    }
  }
  // The day it was paid, not the day it was found.
  if (source) await rows(table(db).update({ created_at: at, intent }).eq('source_ref', source));
  // Anything else Stripe took, such as a plan, still counts as money in.
  else await rows(table(db).insert({ source_ref: 'charge:' + charge.id, user_id: buyer, amount_cents: charge.amount_captured, intent, created_at: at }));
  const row = (await byIntent(db, [intent])).get(intent);
  if (!row) throw new Error('The payment was not recorded.');
  return row;
}

/** Compares Stripe's paid charges with the recorded payments and repairs every difference it can. */
export async function syncPayments({ db = v2db(), config = paymentConfig(), now = Date.now() } = {}) {
  const result = { at: new Date(now).toISOString(), stripe: 0, recorded: 0, count: 0, repaired: 0, missing: 0 };
  const charges = await paidCharges(config, now), key = charge => charge.payment_intent || charge.id;
  const known = await byIntent(db, charges.map(key));
  for (const charge of charges) {
    const intent = key(charge);
    let row = known.get(intent);
    if (!row && now - charge.created * 1000 < GRACE) continue;
    result.count++;
    result.stripe += charge.amount_captured;
    try {
      if (charge.currency !== 'usd') throw new Error('Unexpected currency.');
      if (!row) { row = await recover(db, config, charge, intent); result.repaired++; }
      if (row.amount_cents !== charge.amount_captured) {
        await rows(table(db).update({ amount_cents: charge.amount_captured }).eq('source_ref', row.source_ref));
        row.amount_cents = charge.amount_captured;
        result.repaired++;
      }
      if (charge.refunded && !row.held) {
        await action(db, 'dispute', null, { intent, dispute: 'refund:' + charge.id, outcome: 'lost' });
        if (!row.checkout_id) await rows(table(db).update({ held: true }).eq('source_ref', row.source_ref));
      }
      result.recorded += row.amount_cents;
    } catch (error) {
      result.missing++;
      console.error(JSON.stringify({ event: 'stripe_sync', outcome: 'unrecorded', reason: error.message }));
    }
  }
  return result;
}

const saved = async redis => { try { return JSON.parse(await redis(['GET', KEY])) || {}; } catch { return {}; } };

/** The last check, for the Money screen. */
export async function lastSync(redis) {
  const { at, stripe: taken, recorded, missing, failedAt, cancels } = await saved(redis);
  const alerts = {};
  for (const kind of ['paymentFailure', 'webhookFailure']) {
    try {
      const time = await redis(['GET', KEY + ':' + kind]);
      if (time && Number.isFinite(Date.parse(time))) alerts[kind] = time;
    } catch { /* Keep the reconciliation summary available. */ }
  }
  return { ...alerts, at: at || null, stripe: taken || 0, recorded: recorded || 0, missing: missing || 0, failed: Boolean(failedAt), cancels: cancels ?? null };
}

export async function runStripeSync(redis, options = {}) {
  try {
    const config = options.config || paymentConfig();
    const result = await syncPayments({ ...options, config });
    // Makers can cancel their own plans only while the key may change subscriptions.
    result.cancels = await mayCancel(redis, config).catch(() => null);
    await redis(['SET', KEY, JSON.stringify(result)]);
    console.log(JSON.stringify({ event: 'stripe_sync', outcome: 'ok', count: result.count, repaired: result.repaired, missing: result.missing, cancels: result.cancels }));
    return result;
  } catch (error) {
    await redis(['SET', KEY, JSON.stringify({ ...await saved(redis), failedAt: new Date().toISOString() })]).catch(() => {});
    throw error;
  }
}
