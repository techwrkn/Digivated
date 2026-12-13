import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePlan, accountPlanKey } from '../server/plans.mjs';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const otherId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const setting = 'DIGIVATED_COMPLIMENTARY_PRO_ACCOUNT_ID';
const env = { [setting]: id };

test('complimentary Pro is restricted to the configured verified account ID and never writes billing', async () => {
  const redis = async () => { assert.fail('Complimentary access must not change billing data'); };
  for (const fresh of [true, false]) {
    assert.deepEqual(await resolvePlan({ account: { id }, env, redis, fresh }), { plan: 'member', checkFailed: false });
  }
});

test('other account IDs and removed or malformed settings fall back to ordinary billing', async () => {
  const calls = [];
  const redis = async args => {
    calls.push(args);
    return args[0] === 'GET' ? JSON.stringify({ plan: 'free', checkedAt: Date.now() }) : null;
  };
  for (const [config, accountId] of [[env, otherId], [{}, id], [{ [setting]: 'not-an-id' }, id]]) {
    const account = { id: accountId, email: 'same@example.test' };
    assert.deepEqual(await resolvePlan({ account, env: config, redis }), { plan: 'free', checkFailed: false });
    assert.deepEqual(calls.pop(), ['GET', accountPlanKey(accountId)]);
  }
});
