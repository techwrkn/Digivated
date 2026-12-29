import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import checkout from '../api/checkout.js';
import { deleteAccount } from '../server/account-deletion.mjs';
import { changePlan, endPlans, listPlans, mayCancel } from '../server/v2-plans.mjs';
import { maker, ownerDatabase } from './helpers/workspace.mjs';

const config = () => ({ key: 'sk_test_fixture', live: false });
const DAY = 86400, END = Math.floor(Date.now() / 1000) + 16 * DAY;
const realFetch = globalThis.fetch;
let db, sql, client, stripe, store, listing;

const redis = async ([command, key, value]) => command === 'SET' ? void store.set(key, value) : command === 'DEL' ? void store.delete(key) : store.get(key) ?? null;
/** Stripe as far as these plans need it: read one, change one, end one. */
function answer(method, id, form) {
  if (stripe.down) return [500, {}];
  if (method !== 'GET' && !stripe.write) return [403, { error: { message: 'The provided key does not have the required permissions.' } }];
  const plan = stripe.plans[id];
  if (!plan) return [404, { error: { message: 'No such subscription.' } }];
  if (method === 'POST') { plan.cancel_at_period_end = form.get('cancel_at_period_end') === 'true'; plan.cancel_at = plan.cancel_at_period_end ? plan.current_period_end : null; }
  if (method === 'DELETE') plan.status = 'canceled';
  return [200, plan];
}
before(async () => {
  db = await ownerDatabase();
  ({ sql, client } = db);
  for (const n of [1, 2]) {
    await sql('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ($1,$2,now())', [maker(n), `maker${n}@example.com`]);
    await sql('INSERT INTO digivated_v2_users(id) VALUES ($1) ON CONFLICT DO NOTHING', [maker(n)]);
  }
  [{ id: listing }] = await sql("INSERT INTO listings(user_id,slug,name,tagline,url,logo_url,status,launched_at) VALUES ($1,'orbit','Orbit','Made for makers','https://example.com','https://example.com/logo.png','active',now()) RETURNING id", [maker(1)]);
  globalThis.fetch = async (address, { method, body }) => {
    const url = new URL(address);
    if (url.origin !== 'https://api.stripe.com' || !url.pathname.startsWith('/v1/subscriptions/')) throw new Error('No network in tests.');
    const id = url.pathname.split('/')[3];
    if (id !== 'sub_DigivatedKeyCheck') stripe.asked.push(`${method} ${id}${body ? ' ' + body : ''}`);
    const [status, data] = answer(method, id, body);
    return new Response(JSON.stringify(data), { status });
  };
});
after(async () => { globalThis.fetch = realFetch; await db.close(); });
beforeEach(async () => {
  store = new Map(); stripe = { plans: {}, asked: [], write: true, down: false };
  await sql('DELETE FROM digivated_v2_checkout');
});

/** A plan someone paid for. `days` ago decides the order. */
async function plan(id, { user = maker(1), kind = 'always_on_today', cents = 300, days = 1, ...stripeSide } = {}) {
  const [{ id: order }] = await sql(`INSERT INTO digivated_v2_checkout(user_id,kind,listing_id,amount_cents,points,provider_sub_id,request_id,created_at)
    VALUES ($1,$2,$3,$4,0,$5,gen_random_uuid(),now()-make_interval(days=>$6)) RETURNING id`, [user, kind, listing, cents, id, days]);
  stripe.plans[id] = { id, status: 'active', cancel_at_period_end: false, cancel_at: null, current_period_end: END, ...stripeSide };
  return order;
}
const user = { id: maker(1), email: 'maker1@example.com' };
const list = (who = user) => listPlans({ db: client, redis, user: who, config });
const change = (id, renew, who = user) => changePlan({ db: client, redis, user: who, config, id, renew });
const until = new Date(END * 1000).toISOString();

test('a maker sees their own running plans, newest first, and nobody else’s', async () => {
  const sponsor = await plan('sub_sponsor', { kind: 'sponsor_slot', cents: 500, days: 2 }), daily = await plan('sub_daily');
  await plan('sub_over', { days: 3, status: 'canceled' });
  await plan('sub_theirs', { user: maker(2) });
  await sql("INSERT INTO digivated_v2_checkout(user_id,kind,listing_id,amount_cents,points,request_id) VALUES ($1,'always_on_today',$2,300,0,gen_random_uuid())", [maker(1), listing]);
  const product = { name: 'Orbit', logo_url: 'https://example.com/logo.png' };
  assert.deepEqual(await list(), { can_change: true, plans: [
    { id: daily, kind: 'always_on_today', cents: 300, every: 'month', state: 'renews', until, can_keep: false, listing: product },
    { id: sponsor, kind: 'sponsor_slot', cents: 500, every: 'week', state: 'renews', until, can_keep: false, listing: product },
  ] });
  assert.ok(!stripe.asked.some(item => item.includes('sub_theirs') || !item.startsWith('GET')));
});

test('someone without a plan costs Stripe nothing', async () => {
  assert.deepEqual(await list(), { plans: [], can_change: true });
  assert.deepEqual([stripe.asked, store.size], [[], 0]);
});

test('canceling lets the plan run to the day it’s paid until, and keeping it undoes that', async () => {
  const id = await plan('sub_daily');
  const canceled = (await change(id, false)).plan;
  assert.deepEqual([canceled.state, canceled.until, canceled.can_keep], ['ends', until, true]);
  assert.equal(stripe.plans.sub_daily.status, 'active');
  assert.equal((await change(id, false)).plan.state, 'ends');
  const kept = (await change(id, true)).plan;
  assert.deepEqual([kept.state, kept.until, kept.can_keep], ['renews', until, false]);
  assert.equal((await change(id, true)).plan.state, 'renews');
  assert.deepEqual(stripe.asked.filter(item => !item.startsWith('GET')), ['POST sub_daily cancel_at_period_end=true', 'POST sub_daily cancel_at_period_end=false'], 'asking twice changes nothing twice');
});

test('a plan whose payment was refused ends at once, so the card isn’t tried again', async () => {
  const id = await plan('sub_late', { status: 'past_due' });
  assert.equal((await list()).plans[0].state, 'late');
  await assert.rejects(change(id, true), { status: 409 });
  assert.equal((await change(id, false)).plan.state, 'ended');
  assert.deepEqual(stripe.asked.at(-1), 'DELETE sub_late');
  assert.deepEqual((await list()).plans, []);
  await assert.rejects(change(id, false), { status: 409, message: 'That subscription has already ended.' });
});

test('nobody can change a plan that isn’t theirs, or send anything but a clear choice', async () => {
  const theirs = await plan('sub_theirs', { user: maker(2) });
  for (const id of [theirs, maker(9), undefined, { any: true }]) await assert.rejects(change(id, false), { status: 404 });
  for (const renew of [undefined, 'false', 0]) await assert.rejects(change(theirs, renew, { id: maker(2) }), { status: 400 });
  assert.deepEqual(stripe.asked, []);
});

test('an end date set in Stripe is shown, and isn’t the maker’s to take back', async () => {
  const id = await plan('sub_set', { cancel_at: END - 2 * DAY }), later = await plan('sub_later', { cancel_at: END + 60 * DAY, days: 2 });
  const [set, runs] = (await list()).plans;
  assert.deepEqual([set.state, set.until, set.can_keep], ['ends', new Date((END - 2 * DAY) * 1000).toISOString(), false]);
  await assert.rejects(change(id, true), { status: 409 });
  assert.deepEqual([runs.id, runs.state, runs.until], [later, 'renews', until], 'it’s charged again before a later end');
});

test('while the key can’t change plans, the page offers an email, and it notices when that changes', async () => {
  const id = await plan('sub_daily');
  assert.equal((await list()).can_change, true);
  stripe.write = false;
  assert.equal(await mayCancel(redis, config()), true, 'a yes is remembered');
  await assert.rejects(change(id, false), { status: 503, message: 'This can’t be changed here right now. Email us and we’ll do it for you.' });
  assert.equal((await list()).can_change, false);
  stripe.write = true;
  assert.equal((await list()).can_change, true);
  stripe.down = true; store.clear();
  assert.equal(await mayCancel(redis, config()), null, 'no answer isn’t a no');
  await assert.rejects(change(id, false), { status: 503, message: 'Stripe didn’t answer. Please try again.' });
});

test('deleting an account ends its plans first, and waits when that isn’t possible', async () => {
  await plan('sub_daily'); await plan('sub_late', { status: 'past_due' }); await plan('sub_over', { status: 'canceled' }); await plan('sub_theirs', { user: maker(2) });
  const steps = [];
  const remove = () => deleteAccount({ redis: async command => { steps.push(command[0]); return command[0] === 'SCAN' ? ['0', []] : null; }, account: user, secret: 'test-only', deleteUser: async () => ({}), endPlans: who => endPlans(who, { db: client, config }) });
  stripe.write = false;
  await assert.rejects(remove(), { status: 503, message: 'Your account could not be deleted yet, because we couldn’t cancel its subscription. Try again, or email us and we’ll cancel it.' });
  assert.deepEqual([steps, stripe.plans.sub_daily.status], [[], 'active'], 'nothing is removed while a plan could go on charging');
  stripe.write = true;
  assert.equal(await endPlans(user, { db: client, config }), 2);
  assert.deepEqual(Object.values(stripe.plans).map(item => item.status), ['canceled', 'canceled', 'canceled', 'active']);
  assert.equal(await endPlans(user, { db: client, config }), 0);
  assert.equal(await endPlans(user, { env: {} }), 0, 'a site without the board has no plans');
});

test('only the signed-in maker’s own browser can reach their plans', async () => {
  const send = async (method, headers = {}, body) => {
    const res = { headers: {}, statusCode: 0, setHeader(name, value) { this.headers[name.toLowerCase()] = value; }, end(text) { this.body = text; } };
    await checkout({ method, url: '/api/checkout?action=plans', headers: { host: 'digivated.com', ...headers }, body }, res);
    return res;
  };
  const read = await send('GET');
  assert.equal(read.statusCode, 401);
  assert.match(read.headers['cache-control'], /no-store/);
  assert.equal((await send('POST', { origin: 'https://evil.example', 'content-type': 'application/json' }, '{"id":"x","renew":false}')).statusCode, 403);
  assert.equal((await send('DELETE')).statusCode, 405);
  assert.deepEqual(stripe.asked, []);
});
