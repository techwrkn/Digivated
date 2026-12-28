import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notifyWallEvent, WALL_MESSAGES } from '../server/v2-notify.mjs';

const owner = '6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const listing = { id: '0b8e6f1a-2c3d-4e5f-8a9b-0c1d2e3f4a5b', user_id: owner, slug: 'pocketlog', name: 'Pocketlog', is_paid: false, status: 'queued', queue_release_date: '2026-12-19', free_expires_at: '2027-01-15T00:02:00Z' };

// A Redis stand-in for the notification feed's EVAL write: the first call per marker writes.
function fakeRedis() {
  const markers = new Set(), items = [];
  const redis = async ([command, , , marker, , , , item]) => {
    assert.equal(command, 'EVAL');
    if (markers.has(marker)) return 0;
    markers.add(marker); items.push(JSON.parse(item));
    return 1;
  };
  return { redis, items };
}
const db = (email = 'maker@example.com', confirmed = true) => ({ auth: { admin: { getUserById: async id => {
  assert.equal(id, owner);
  return { data: { user: { email, email_confirmed_at: confirmed ? '2026-01-01T00:00:00Z' : null } }, error: null };
} } } });
const env = { RESEND_API_KEY: 're_test', ACCOUNT_EMAIL_FROM: 'Digivated <hello@digivated.com>' };

test('every Wall event has a signed email and an in-app line that links inside the site', () => {
  const checkout = id => kind => ({ id, user_id: owner, kind, points: kind === 'wallet_topup' ? 55 : kind === 'boost' ? 25 : 10, amount_cents: 500, listing_id: listing.id });
  const cases = [
    ['queued', { listing }], ['live', { listing: { ...listing, status: 'active' } }], ['expiring', { listing }], ['expiring', { listing, last: true }],
    ...['instant_launch', 'boost', 'wallet_topup', 'always_on_today', 'sponsor_slot', 'streak_freeze']
      .map(kind => ['payment', { listing, checkout: checkout('9d2f7c1e-3b4a-4c5d-8e6f-7a8b9c0d1e2f')(kind) }]),
  ];
  for (const [event, context] of cases) {
    const message = WALL_MESSAGES[event](context);
    assert.ok(message.subject && message.title && message.paragraphs.length, event);
    if (event === 'live') {
      assert.equal(message.href, '/p/pocketlog#share');
      assert.equal(message.cta.href, 'https://digivated.com/p/pocketlog#share');
    } else assert.match(message.href, /^\/(p\/pocketlog|submit|dashboard)$/);
    assert.match(message.key, /^[a-z_]+:[0-9a-f-]{36}$/);
  }
  // Two notices must not share a key, or the second would never go out.
  assert.notEqual(WALL_MESSAGES.expiring({ listing }).key, WALL_MESSAGES.expiring({ listing, last: true }).key);
  assert.match(WALL_MESSAGES.live({ listing }).list[0].label, /30 free points/);
  assert.equal(WALL_MESSAGES.live({ listing: { ...listing, is_paid: true, badge_active: true } }).list.length, 0);
  assert.match(WALL_MESSAGES.queued({ listing }).verb, /queued for Saturday, December 19/);
  assert.match(WALL_MESSAGES.payment({ listing, checkout: checkout('9d2f7c1e-3b4a-4c5d-8e6f-7a8b9c0d1e2f')('wallet_topup') }).subject, /\$5\.00/);
  assert.equal(WALL_MESSAGES.payment({ listing, checkout: { kind: 'unknown' } }), null);
});

test('a Wall event notifies and emails the confirmed owner exactly once', async () => {
  const { redis, items } = fakeRedis();
  const sent = [];
  const fetcher = async (url, init) => { sent.push({ url, body: JSON.parse(init.body), key: init.headers['Idempotency-Key'] }); return { ok: true, status: 200 }; };
  const first = await notifyWallEvent(db(), 'live', { listing: { ...listing, status: 'active' } }, { redis, env, fetcher });
  assert.deepEqual(first, { notified: true, emailed: true });
  assert.deepEqual(await notifyWallEvent(db(), 'live', { listing: { ...listing, status: 'active' } }, { redis, env, fetcher }), { notified: false, emailed: false });
  assert.equal(items.length, 1);
  assert.deepEqual([items[0].type, items[0].href, items[0].actor, items[0].verb], ['wall', '/p/pocketlog#share', 'Pocketlog', 'is live on The Floor']);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://api.resend.com/emails');
  assert.deepEqual(sent[0].body.to, ['maker@example.com']);
  assert.equal(sent[0].body.subject, 'Pocketlog is live on The Floor');
  assert.equal(sent[0].key, `digivated-wall-live-${listing.id}`);
  // The founder signature ends every email, in HTML and plain text.
  assert.match(sent[0].body.html, /techwrk-avatar\.png/);
  assert.match(sent[0].body.html, /Independent Builder &amp; Founder/);
  assert.match(sent[0].body.text, /techwrk\nIndependent Builder & Founder\ntechwrk@outlook\.com\ndigivated\.com indiepvp\.com/);
});

test('Wall delivery never throws and skips unconfirmed addresses', async () => {
  const { redis } = fakeRedis();
  const sent = [];
  const fetcher = async () => { sent.push(1); return { ok: true }; };
  assert.deepEqual(await notifyWallEvent(db('x@example.com', false), 'queued', { listing }, { redis, env, fetcher }), { notified: true, emailed: false });
  assert.equal(sent.length, 0);
  // With Redis down the email still goes out, guarded by Resend's idempotency key.
  const down = async () => { throw new Error('offline'); };
  assert.deepEqual(await notifyWallEvent(db(), 'expiring', { listing }, { redis: down, env, fetcher }), { notified: false, emailed: true });
  const failing = async () => { throw new Error('network'); };
  assert.deepEqual(await notifyWallEvent(db(), 'queued', { listing: { ...listing, id: '1b8e6f1a-2c3d-4e5f-8a9b-0c1d2e3f4a5b' } }, { redis, env, fetcher: failing }), { notified: true, emailed: false });
  assert.deepEqual(await notifyWallEvent(db(), 'queued', { listing: { ...listing, user_id: null } }, { redis, env, fetcher }), { notified: false, emailed: false });
});
