// What a maker pays for again and again: Always on Today every month, a sponsor slot every week.
// Stripe runs these plans. This lists a maker's own, and cancels or keeps one when they say so.
import { account, endpoint, inputBody, rows, V2Error, v2db, v2dbConfig } from './v2-store.mjs';
import { paymentConfig, recurring, stripe } from './v2-payments.mjs';
import { redisClient } from './submissions.mjs';

const ALLOWED = 'digivated:stripe:may-cancel';
const GONE = new Set(['canceled', 'incomplete_expired']), PAID = new Set(['active', 'trialing']);
const path = id => '/subscriptions/' + encodeURIComponent(id);
const renewing = (config, id, renew) => stripe(config, path(id), { form: { cancel_at_period_end: String(!renew) } });
const ending = (config, id) => stripe(config, path(id), { method: 'DELETE' });

/** Every plan this account has started, newest first. The payment that starts one writes its Stripe id. */
const ordersOf = (db, user) => rows(db.from('digivated_v2_checkout').select('id,kind,listing_id,amount_cents,provider_sub_id')
  .eq('user_id', user).in('kind', [...recurring.keys()]).not('provider_sub_id', 'is', null).order('created_at', { ascending: false }));

/** The plan as Stripe has it now, or null once it is over. */
async function running(config, order) {
  try {
    const plan = await stripe(config, path(order.provider_sub_id));
    return GONE.has(plan.status) ? null : plan;
  } catch (error) {
    if (error.stripe === 404) return null;
    throw error;
  }
}

/**
 * What the maker sees. A plan that is `late` had a payment refused, and Stripe may try the card again.
 * One that `ends` is paid for until that day. Only an end that came from canceling can be taken back.
 */
function shown(order, plan) {
  const ends = plan.cancel_at_period_end || (plan.cancel_at && plan.cancel_at <= plan.current_period_end);
  const state = GONE.has(plan.status) ? 'ended' : !PAID.has(plan.status) ? 'late' : ends ? 'ends' : 'renews';
  return {
    id: order.id, kind: order.kind, cents: order.amount_cents, every: recurring.get(order.kind),
    state, until: new Date((ends && plan.cancel_at || plan.current_period_end) * 1000).toISOString(), can_keep: state === 'ends' && plan.cancel_at_period_end === true,
  };
}

/**
 * Whether Stripe lets the site's key change a plan, or null when it doesn't say.
 * It asks about a plan that doesn't exist, so nothing can change. A yes is remembered for a month.
 */
export async function mayCancel(redis, config) {
  if (await redis(['GET', ALLOWED])) return true;
  const answer = await renewing(config, 'sub_DigivatedKeyCheck', true).then(() => null, error => error.stripe);
  if (answer === 404) await redis(['SET', ALLOWED, '1', 'EX', 30 * 86400]);
  return { 403: false, 404: true }[answer] ?? null;
}

export async function listPlans({ db, redis, user, config = paymentConfig }) {
  const orders = await ordersOf(db, user.id);
  if (!orders.length) return { plans: [], can_change: true };
  const settings = config();
  const [found, allowed, listings] = await Promise.all([
    Promise.all(orders.map(order => running(settings, order))),
    mayCancel(redis, settings).catch(() => null),
    rows(db.from('listings').select('id,name,logo_url').in('id', orders.map(order => order.listing_id))),
  ]);
  const plans = orders.flatMap((order, index) => {
    if (!found[index]) return [];
    const { name, logo_url } = listings.find(item => item.id === order.listing_id) || {};
    return { ...shown(order, found[index]), listing: { name, logo_url } };
  });
  return { plans, can_change: allowed !== false };
}

const failed = error => console.error(JSON.stringify({ event: 'plan_change', outcome: 'failed', stripe: error.stripe || null }));
/** One request to Stripe, with an answer the maker can act on when it fails. */
async function asking(redis, request) {
  try { return await request; }
  catch (error) {
    failed(error);
    if (error.stripe !== 403) throw new V2Error(503, 'Stripe didn’t answer. Please try again.');
    // The key may no longer change plans. Forgetting its yes makes the page offer an email instead.
    await redis(['DEL', ALLOWED]).catch(() => {});
    throw new V2Error(503, 'This can’t be changed here right now. Email us and we’ll do it for you.');
  }
}

/** Cancels a plan or keeps it going. Asking for what is already so changes nothing. */
export async function changePlan({ db, redis, user, config = paymentConfig, id, renew }) {
  if (typeof renew !== 'boolean') throw new V2Error(400, 'Choose whether to cancel or keep this subscription.');
  const order = (await ordersOf(db, user.id)).find(item => item.id === id);
  if (!order) throw new V2Error(404, 'That subscription isn’t on your account. Refresh the page to see yours.');
  const settings = config(), before = await asking(redis, running(settings, order));
  if (!before) throw new V2Error(409, 'That subscription has already ended.');
  const now = shown(order, before);
  if (renew && (now.state === 'late' || (now.state === 'ends' && !now.can_keep))) throw new V2Error(409, 'This subscription can’t be renewed here. Email us and we’ll help.');
  if (now.state === (renew ? 'renews' : 'ends')) return { plan: now };
  // One that was paid for runs to its last day. One that wasn't ends now, so the card isn't tried again.
  const plan = shown(order, await asking(redis, now.state === 'late' ? ending(settings, order.provider_sub_id) : renewing(settings, order.provider_sub_id, renew)));
  console.log(JSON.stringify({ event: 'plan_change', outcome: plan.state, kind: plan.kind }));
  return { plan };
}

/**
 * Ends every plan at once, before an account is deleted: nothing may keep charging a card
 * whose owner can no longer sign in to stop it.
 */
export async function endPlans(user, { env = process.env, db = v2dbConfig(env) && v2db(env), config = () => paymentConfig(env) } = {}) {
  const orders = db ? await ordersOf(db, user.id) : [];
  if (!orders.length) return 0;
  try {
    const settings = config(), found = await Promise.all(orders.map(order => running(settings, order)));
    const open = orders.filter((order, index) => found[index]);
    for (const order of open) await ending(settings, order.provider_sub_id);
    return open.length;
  } catch (error) {
    failed(error);
    throw new V2Error(503, 'Your account could not be deleted yet, because we couldn’t cancel its subscription. Try again, or email us and we’ll cancel it.');
  }
}

// GET /api/checkout?action=plans lists the signed-in maker's plans. POST { id, renew } cancels or keeps one.
export const handlePlans = endpoint('GET POST', async req => {
  const body = req.method === 'POST' ? await inputBody(req) : null;
  const user = await account(req), context = { db: v2db(), redis: redisClient(process.env), user };
  return body ? changePlan({ ...context, id: body.id, renew: body.renew }) : listPlans(context);
});
