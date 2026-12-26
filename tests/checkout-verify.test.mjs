import assert from 'node:assert/strict';
import test from 'node:test';
import { purchasePayload, verifyPurchaseSession } from '../server/v2-payments.mjs';

const user = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' };
const checkout = (kind, amount_cents) => ({
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', user_id: user.id, kind, amount_cents,
});
const session = (record, extra = {}) => ({
  object: 'checkout.session', livemode: true, status: 'complete', payment_status: 'paid',
  mode: ['always_on_today', 'sponsor_slot'].includes(record.kind) ? 'subscription' : 'payment',
  currency: 'usd', amount_total: record.amount_cents,
  client_reference_id: user.id,
  metadata: { digivated_v2_checkout: record.id },
  ...extra,
});

test('every offer verifies into a safe GA purchase payload', () => {
  const cases = [
    ['instant_launch', 100, 1, 'instant_launch'],
    ['instant_launch', 500, 5, 'extra_project_instant_launch'],
    ['boost', 250, 2.5, 'boost'],
    ['wallet_topup', 500, 5, 'wallet_topup'],
    ['always_on_today', 300, 3, 'always_on_today'],
    ['sponsor_slot', 500, 5, 'sponsor_slot'],
    ['streak_freeze', 50, 0.5, 'streak_freeze'],
  ];
  for (const [kind, cents, value, itemId] of cases) {
    const record = checkout(kind, cents);
    const result = verifyPurchaseSession(session(record), user, record, true);
    assert.equal(result.status, 'verified', kind);
    assert.equal(result.purchase.transaction_id, record.id);
    assert.equal(result.purchase.value, value);
    assert.equal(result.purchase.currency, 'USD');
    assert.equal(result.purchase.checkout_type, kind);
    assert.deepEqual(result.purchase.items.map(item => [item.item_id, item.price, item.quantity]),
      [[itemId, value, 1]]);
  }
});

test('unpaid or open sessions stay pending instead of counting', () => {
  const record = checkout('boost', 200);
  assert.deepEqual(verifyPurchaseSession(session(record, { payment_status: 'unpaid' }), user, record, true), { status: 'pending' });
  assert.deepEqual(verifyPurchaseSession(session(record, { status: 'open', payment_status: 'unpaid' }), user, record, true), { status: 'pending' });
});

test('wrong user, amount, currency, mode, metadata or Stripe mode are rejected', () => {
  const record = checkout('instant_launch', 100);
  const rejects = [
    session(record, { client_reference_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' }),
    session(record, { amount_total: 500 }),
    session(record, { currency: 'eur' }),
    session(record, { mode: 'subscription' }),
    session(record, { metadata: { digivated_v2_checkout: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' } }),
    session(record, { livemode: false }),
    session(record, { status: 'expired' }),
  ];
  for (const bad of rejects) {
    assert.throws(() => verifyPurchaseSession(bad, user, record, true), error => [400, 403].includes(error.status));
  }
  assert.throws(() => verifyPurchaseSession(session(record), user, { ...record, user_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' }, true),
    error => error.status === 403);
  assert.throws(() => verifyPurchaseSession(session(record), user, null, true), error => error.status === 403);
});

test('purchase payload refuses unknown kinds and bad amounts', () => {
  assert.throws(() => purchasePayload(checkout('membership', 300)));
  assert.throws(() => purchasePayload(checkout('boost', 0)));
  assert.throws(() => purchasePayload({ ...checkout('boost', 200), id: 'not-a-uuid' }));
});
