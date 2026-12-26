import assert from 'node:assert/strict';
import test from 'node:test';
import { referralCounted, referralMarkerCookie } from '../server/v2-api.mjs';

test('referral marker is set only for a newly counted unique visitor', () => {
  assert.equal(referralCounted(null, { id: 'visit' }), true);
  assert.equal(referralCounted({ id: 'visit' }, { id: 'visit' }), false);
  assert.equal(referralCounted(null, null), false);
  assert.equal(referralMarkerCookie(true),
    'digivated_referral_counted=1; Path=/; Max-Age=1800; SameSite=Lax; Secure');
  assert.equal(referralMarkerCookie(false), null);
});
