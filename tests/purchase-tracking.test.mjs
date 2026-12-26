import assert from 'node:assert/strict';
import test from 'node:test';
import { checkoutTypeForKind, trackPurchaseReturn } from '../src/scripts/purchase-tracking.js';

const purchase = id => ({
  transaction_id: id, value: 1, currency: 'USD', checkout_type: 'instant_launch',
  items: [{ item_id: 'instant_launch', item_name: 'Instant Launch', price: 1, quantity: 1 }],
});
const storageOf = () => {
  const map = new Map();
  return { map, getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k) };
};
const noSleep = async () => {};

test('checkout_started type mapping covers every offer kind', () => {
  for (const kind of ['instant_launch', 'boost', 'wallet_topup', 'always_on_today', 'sponsor_slot', 'streak_freeze']) {
    assert.equal(checkoutTypeForKind(kind), kind);
  }
  assert.equal(checkoutTypeForKind('membership'), 'other');
  assert.equal(checkoutTypeForKind(undefined), 'other');
});

test('purchase fires once per transaction and distinct transactions each count', async () => {
  const storage = storageOf();
  const sent = [];
  const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
  let next = 0;
  const run = () => trackPurchaseReturn({
    search: '?payment=success&session_id=cs_live_abc123&launchId=keep-me',
    verify: async () => ({ status: 'verified', purchase: purchase(ids[Math.min(next, 1)]) }),
    getTrack: () => (name, details) => sent.push([name, details]),
    storage, sleep: noSleep,
    replaceUrl: query => { assert.equal(query.get('session_id'), null); assert.equal(query.get('payment'), null); assert.equal(query.get('launchId'), 'keep-me'); },
  });
  assert.equal(await run(), 'tracked');
  assert.equal(await run(), 'duplicate');
  next = 1;
  assert.equal(await run(), 'tracked');
  assert.deepEqual(sent.map(([name, details]) => [name, details.transaction_id, details.value]),
    [['purchase', ids[0], 1], ['purchase', ids[1], 1]]);
});

test('pending verification retries briefly, then tracks', async () => {
  let calls = 0;
  const sent = [];
  const result = await trackPurchaseReturn({
    search: '?payment=success&session_id=cs_test_abc123',
    verify: async () => (++calls < 3 ? { status: 'pending' }
      : { status: 'verified', purchase: purchase('33333333-3333-4333-8333-333333333333') }),
    getTrack: () => (name, details) => sent.push([name, details]),
    storage: storageOf(), sleep: noSleep,
  });
  assert.equal(result, 'tracked');
  assert.equal(calls, 3);
  assert.equal(sent.length, 1);
});

test('rejected or malformed returns send nothing', async () => {
  const sent = [];
  const base = { getTrack: () => (...args) => sent.push(args), storage: storageOf(), sleep: noSleep };
  assert.equal(await trackPurchaseReturn({ ...base, search: '?payment=canceled&session_id=cs_live_abc', verify: async () => ({ status: 'verified', purchase: purchase('44444444-4444-4444-8444-444444444444') }) }), 'ignored');
  assert.equal(await trackPurchaseReturn({ ...base, search: '?payment=success&session_id=not-a-session', verify: async () => ({ status: 'verified', purchase: purchase('44444444-4444-4444-8444-444444444444') }) }), 'ignored');
  assert.equal(await trackPurchaseReturn({
    ...base, search: '?payment=success&session_id=cs_live_abc',
    verify: async () => { throw Object.assign(new Error('no'), { status: 403 }); },
  }), 'rejected');
  assert.equal(sent.length, 0);
});

test('no analytics consent means no purchase event and no guard mark', async () => {
  const storage = storageOf();
  const result = await trackPurchaseReturn({
    search: '?payment=success&session_id=cs_live_abc123',
    verify: async () => ({ status: 'verified', purchase: purchase('55555555-5555-4555-8555-555555555555') }),
    getTrack: () => null, storage, sleep: noSleep, trackWaitAttempts: 2,
  });
  assert.equal(result, 'no-consent');
  assert.equal(storage.map.size, 0);
});

test('verified purchase callback runs for paid boost wiring once per return', async () => {
  const seen = [];
  const boost = {
    transaction_id: '66666666-6666-4666-8666-666666666666', value: 2, currency: 'USD',
    checkout_type: 'boost',
    items: [{ item_id: 'boost', item_name: 'Leaderboard Boost', price: 2, quantity: 1 }],
  };
  const storage = storageOf();
  const run = () => trackPurchaseReturn({
    search: '?payment=success&session_id=cs_live_boost123',
    verify: async () => ({ status: 'verified', purchase: boost }),
    getTrack: () => () => {},
    storage, sleep: noSleep,
    onPurchase: purchase => seen.push([purchase.checkout_type, purchase.transaction_id]),
  });
  assert.equal(await run(), 'tracked');
  assert.equal(await run(), 'duplicate');
  assert.deepEqual(seen, [
    ['boost', boost.transaction_id],
    ['boost', boost.transaction_id],
  ]);
});
