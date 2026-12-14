// Upload plans against a real local Redis: Free 1 project, Starter ($3) 3, Membership unlimited.
import test from 'node:test';
import assert from 'node:assert/strict';
import { testRedis } from './helpers/redis.mjs';
import { makeSubmissionHandler } from '../server/submissions.mjs';
import { saveRecord, SAVE_EDIT } from '../server/admin-store.mjs';
import { PLANS, planLimit } from '../src/lib/plans.mjs';
import { applyStripeEvent } from '../server/stripe-billing.mjs';

const live = Boolean(process.env.DIGIVATED_TEST_REDIS_PORT);
const env = {
  SUBMISSIONS_ORIGIN: 'https://digivated.com', SUBMISSIONS_REDIS_REST_TOKEN: 'test-only', APP_ORIGIN: 'https://digivated.com',
  STRIPE_ENABLED: 'true', STRIPE_SECRET_KEY: 'sk_test_' + 'a'.repeat(24), STRIPE_WEBHOOK_SECRET: 'whsec_' + 'a'.repeat(24),
  STRIPE_PRICE_STARTER: 'price_1234567890ab', STRIPE_PRICE_PRO: 'price_abcdef123456',
};
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFJkAAAAASUVORK5CYII=';
const project = (email, n) => ({ creator: 'Maker', email, name: `Project ${n}`, url: `https://example.com/${n}`, description: 'A useful independent project for plan testing.', category: 'Apps', consent: true, image });

// Stripe: `buyers` holds the IDs of accounts whose $3 Starter checkout completed. The sale is recorded
// the way the signed webhook records it, so the plan code reads real sale records.
const starterSale = id => ({ type: 'checkout.session.completed', data: { object: {
  object: 'checkout.session', id: `cs_test_${id.replace(/\W/g, '')}12345`, mode: 'payment', payment_status: 'paid', client_reference_id: id,
  metadata: { plan: 'starter', account_id: id }, currency: 'usd', amount_total: 300, payment_intent: `pi_${id.replace(/\W/g, '')}` } } });
async function send(redis, buyers, account, body) {
  if (buyers.has(account.id)) await applyStripeEvent(starterSale(account.id), redis);
  let raw = '';
  const res = { statusCode: 0, setHeader() {}, end: value => { raw = value; } };
  await makeSubmissionHandler({ env, redis, verifyAccount: async () => account })({
    method: 'POST', headers: { origin: env.SUBMISSIONS_ORIGIN, authorization: 'Bearer fixture', 'content-type': 'application/json', 'x-real-ip': '127.0.0.1' }, body,
  }, res);
  return { status: res.statusCode, data: JSON.parse(raw) };
}const flush = redis => redis(['FLUSHDB']);

test('plan limits are 1, 3 and unlimited', () => {
  assert.equal(planLimit('free'), 1); assert.equal(planLimit('starter'), 3); assert.equal(planLimit('member'), 0);
  assert.equal(planLimit('unknown'), 1); assert.equal(PLANS.starter.priceUSD, 3); assert.equal(PLANS.member.priceUSD, 5);
});

test('free accounts get one project; archiving it frees the slot', { skip: !live }, async () => {
  const redis = testRedis(12); await flush(redis);
  const account = { id: 'free-account', email: 'free@example.com' };
  const first = await send(redis, new Set(), account, project(account.email, 1));
  assert.equal(first.status, 201); assert.equal(first.data.status, 'pending'); assert.equal(first.data.plan, 'free');
  const second = await send(redis, new Set(), account, project(account.email, 2));
  assert.equal(second.status, 409); assert.match(second.data.error, /1 project/);
  const plan = await send(redis, new Set(), account, { action: 'plan' });
  assert.deepEqual([plan.data.plan, plan.data.limit, plan.data.used, plan.data.remaining], ['free', 1, 1, 0]);
  assert.equal(plan.data.offers.starter.price, 300);
  // Paid options are refused on the free plan, and nothing is saved.
  const instant = await send(redis, new Set(), account, { ...project(account.email, 3), submissionType: 'instant' });
  assert.equal(instant.status, 403);
  const record = JSON.parse(await redis(['GET', `digivated:submission:${first.data.id}`]));
  await saveRecord(redis, 'submission', { ...record, status: 'archived', revision: record.revision || 0, socialUrl: '' });
  const again = await send(redis, new Set(), account, project(account.email, 4));
  assert.equal(again.status, 201);
});

test('Starter publishes 3 projects instantly, then asks for Membership', { skip: !live }, async () => {
  const redis = testRedis(12); await flush(redis);
  const account = { id: 'starter-account', email: 'starter@example.com' };
  const buyers = new Set([account.id]);
  for (const n of [1, 2, 3]) {
    const saved = await send(redis, buyers, account, { ...project(account.email, n), submissionType: n === 1 ? 'instant' : 'directory' });
    assert.equal(saved.status, 201); assert.equal(saved.data.status, 'approved'); assert.equal(saved.data.plan, 'starter');
    assert.ok(saved.data.pageUrl);
    assert.ok(await redis(['GET', `digivated:public:submission:${saved.data.id}`]));
  }
  const fourth = await send(redis, buyers, account, project(account.email, 4));
  assert.equal(fourth.status, 409); assert.match(fourth.data.error, /3 projects/);
  // A purchase belongs to the account that made it, even if another account shares the email.
  const other = { id: 'someone-else', email: account.email };
  const otherPlan = await send(redis, buyers, other, { action: 'plan', fresh: true });
  assert.equal(otherPlan.data.plan, 'free');
});

test('a live-project check counts the account plan when an admin publishes', { skip: !live }, async () => {
  const redis = testRedis(12); await flush(redis);
  const save = (record, revision = 0) => redis(['EVAL', SAVE_EDIT, 4, `digivated:submission:${record.id}`, 'digivated:submissions', `digivated:public:submission:${record.id}`, 'digivated:public:submissions', revision, JSON.stringify({ ...record, revision: revision + 1 }), '{"id":"x"}', Date.now(), 'submission']);
  const base = { accountId: 'admin-check', email: 'a@example.com', status: 'approved' };
  assert.equal(await save({ ...base, id: 'one' }), 1);
  assert.equal(await save({ ...base, id: 'two' }), -2); // free: 1 live
  await redis(['SET', 'digivated:account-plan:admin-check', JSON.stringify({ plan: 'starter', checkedAt: Date.now() })]);
  assert.equal(await save({ ...base, id: 'two' }), 1);
  assert.equal(await save({ ...base, id: 'three' }), 1);
  assert.equal(await save({ ...base, id: 'four' }), -2); // starter: 3 live
  assert.equal(await save({ ...base, id: 'four', plan: 'member' }), 1); // member: unlimited
});

test('a paid schedule waits for the selected Eastern date without a badge', { skip: !live }, async () => {
  const { publishQueued } = await import('../server/launch-queue.mjs');
  const redis = testRedis(12); await flush(redis);
  const account = { id: 'scheduled-account', email: 'schedule@example.com' };
  const buyers = new Set([account.id]);
  const body = { ...project(account.email, 1), submissionType: 'instant', scheduleLaunch: true };
  for (const launchAt of ['2020-07-04T13:00:00.000Z', '2032-07-04T14:00:00.000Z']) {
    assert.equal((await send(redis, buyers, account, { ...body, launchAt })).status, 400);
  }
  const launchAt = '2032-07-04T13:00:00.000Z';
  const { data } = await send(redis, buyers, account, { ...body, launchAt });
  assert.equal(data.status, 'pending');
  assert.ok(data.launch.planApprovedAt);
  assert.equal(data.launch.badgeVerifiedAt, undefined);
  const time = Date.parse(launchAt);
  assert.equal(Number(await redis(['ZSCORE', 'digivated:launch:free', data.id])), time);
  const record = JSON.parse(await redis(['GET', 'digivated:submission:' + data.id]));
  assert.equal(await publishQueued(redis, record, time - 1, { quiet: true }), null);
  assert.ok(await publishQueued(redis, record, time, { quiet: true }));
});

test('a refunded schedule needs a badge and a failed plan read stays queued', { skip: !live }, async () => {
  const { publishQueued, QUEUE } = await import('../server/launch-queue.mjs');
  const redis = testRedis(12); await flush(redis);
  const account = { id: 'refundaccount', email: 'refund@example.com' };
  const launchAt = '2032-07-04T13:00:00.000Z';
  const { data } = await send(redis, new Set([account.id]), account, {
    ...project(account.email, 1), submissionType: 'instant', scheduleLaunch: true, launchAt,
  });
  const key = 'digivated:submission:' + data.id;
  const record = JSON.parse(await redis(['GET', key]));
  const time = Date.parse(launchAt);
  const unavailable = command => command[0] === 'SMEMBERS' ? Promise.reject(Error('Unavailable')) : redis(command);
  await assert.rejects(publishQueued(unavailable, record, time), /Unavailable/);
  assert.equal(Number(await redis(['ZSCORE', QUEUE, data.id])), time);
  await applyStripeEvent({ type: 'charge.refunded', data: { object: {
    payment_intent: 'pi_refundaccount', refunded: true, amount_refunded: 300,
  } } }, redis);
  assert.equal(await publishQueued(redis, record, time, { quiet: true }), null);
  const pending = JSON.parse(await redis(['GET', key]));
  assert.equal(pending.status, 'pending');
  assert.equal(pending.plan, 'free');
  assert.equal(pending.launch.planApprovedAt, undefined);
  assert.equal(pending.launch.scheduledAt, launchAt);
  assert.equal(await redis(['ZSCORE', QUEUE, data.id]), null);
  assert.equal(await redis(['GET', 'digivated:public:submission:' + data.id]), null);
});
