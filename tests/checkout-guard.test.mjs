import assert from 'node:assert/strict';
import test from 'node:test';
import { cardGuardFields, checkoutCooledDown, guardCheckoutCreation, recordPaymentFailure, rememberCheckoutSession } from '../server/checkout-guard.mjs';

function fakeRedis() {
  const store = new Map();
  return async ([cmd, key, ...rest]) => {
    if (cmd === 'GET') return store.get(key) ?? null;
    if (cmd === 'SET') { store.set(key, rest[0]); return 'OK'; }
    if (cmd === 'EVAL') { const n = Number(store.get(rest[1]) || 0) + 1; store.set(rest[1], String(n)); return n; }
    throw new Error('unknown ' + cmd);
  };
}

test('guard fields force 3DS and billing address', () => {
  const fields = cardGuardFields('Detail.');
  assert.equal(fields['payment_method_options[card][request_three_d_secure]'], 'any');
  assert.equal(fields.billing_address_collection, 'required');
  assert.match(fields['custom_text[submit][message]'], /try a different card/);
});

test('checkout creation is velocity limited per account', async () => {
  const redis = fakeRedis();
  for (let i = 0; i < 6; i++) await guardCheckoutCreation(redis, { accountId: 'a1', email: 'a@b.co' });
  await assert.rejects(guardCheckoutCreation(redis, { accountId: 'a1', email: 'a@b.co' }), /Too many checkout attempts/);
});

test('three failures expire the session and cool the account down', async () => {
  const redis = fakeRedis();
  await rememberCheckoutSession(redis, 'chk-1', { accountId: 'a1', email: 'a@b.co', sessionId: 'cs_test_1' });
  const event = { type: 'payment_intent.payment_failed', data: { object: { metadata: { site: 'digivated', kind: 'wallet_topup', digivated_v2_checkout: 'chk-1' } } } };
  let expired = null;
  const expire = async id => { expired = id; };
  assert.equal((await recordPaymentFailure(redis, event, expire)).cooledDown, false);
  assert.equal((await recordPaymentFailure(redis, event, expire)).cooledDown, false);
  const third = await recordPaymentFailure(redis, event, expire);
  assert.equal(third.cooledDown, true);
  assert.equal(third.expired, true);
  assert.equal(expired, 'cs_test_1');
  assert.equal(await checkoutCooledDown(redis, 'a1'), true);
  await assert.rejects(guardCheckoutCreation(redis, { accountId: 'a1' }), /paused/);
});

test('unrelated failures are ignored', async () => {
  const redis = fakeRedis();
  const event = { type: 'payment_intent.payment_failed', data: { object: { metadata: { site: 'indiepvp' } } } };
  assert.equal((await recordPaymentFailure(redis, event, async () => {})).handled, false);
});
