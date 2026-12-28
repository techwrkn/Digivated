import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { badgeDue, goodNews, launchMail, launchMailUnsubscribeUrl, placeWithBadge, runLaunchMail, validLaunchMailUnsubscribe } from '../server/launch-mail.mjs';
import { pauseNearFreePlanLimit } from '../server/email-allowance.mjs';
import { notificationPreferencesKey } from '../server/notifications.mjs';
import { suppressionKey } from '../server/email-suppression.mjs';
import { makeReturnEmailHandler } from '../server/return-emails.mjs';

const DAY = 864e5, now = Date.parse('2027-01-10T14:00:00Z');
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ago = days => new Date(now - days * DAY).toISOString();
const HOUR = 36e5;
const env = { RESEND_API_KEY: 're_test', ACCOUNT_EMAIL_FROM: 'Digivated <updates@digivated.com>', SUBMISSIONS_REDIS_REST_TOKEN: 'secret', WEEKLY_EMAIL_POSTAL_ADDRESS: '1 Example Street' };

const listing = (n, user, fields = {}) => ({ id: uuid(n), user_id: uuid(user), slug: `product-${n}`, name: `Product ${n}`, url: `https://product${n}.example`, status: 'active',
  legacy_ref: null, is_paid: false, launched_at: ago(4), created_at: ago(5), free_expires_at: new Date(now + 26 * DAY).toISOString(), badge_url: null, badge_active: false, ...fields });

function fakeRedis() {
  const store = new Map(), hash = new Map();
  const redis = async ([command, key, ...args]) => {
    switch (command) {
      case 'GET': return store.get(key) ?? null;
      case 'EXISTS': return store.has(key) ? 1 : 0;
      case 'SET': if (args.includes('NX') && store.has(key)) return null; store.set(key, args[0]); return 'OK';
      case 'INCR': store.set(key, Number(store.get(key) || 0) + 1); return store.get(key);
      case 'EXPIRE': return 1;
      case 'DEL': [key, ...args].forEach(name => store.delete(name)); return 1;
      case 'HMGET': return args.map(field => hash.get(field) ?? null);
      case 'HSET': for (let i = 0; i < args.length; i += 2) hash.set(args[i], args[i + 1]); return 1;
      case 'EVAL': { const marker = args[1]; if (store.has(marker)) return 0; store.set(marker, '1'); store.set('item:' + marker, args[5]); return 1; }
      default: throw new Error('Unexpected ' + command);
    }
  };
  return { redis, store, hash };
}

// Enough of the Supabase client for the flow: filters are applied, so the queries themselves are tested.
function fakeDb(listings, points = {}, confirmed = true) {
  const board = listings.filter(row => row.status === 'active').map(row => ({ id: row.id, created_at: row.created_at, user_id: row.user_id, total_points: 0, upvotes: 0, outbound_clicks: 0, ...points[row.id] }))
    .sort((a, b) => b.total_points - a.total_points || Date.parse(a.created_at) - Date.parse(b.created_at)).map((row, index) => ({ ...row, rank: index + 1 }));
  const query = data => {
    const chain = { then: (done, fail) => Promise.resolve({ data, error: null }).then(done, fail) };
    const keep = test => query(data.filter(test));
    Object.assign(chain, { select: () => chain, order: () => chain, limit: () => chain, eq: (key, value) => keep(row => row[key] === value), is: (key, value) => keep(row => row[key] === value),
      in: (key, values) => keep(row => values.includes(row[key])), gt: (key, value) => keep(row => row[key] > value), gte: (key, value) => keep(row => row[key] >= value), lt: (key, value) => keep(row => row[key] < value) });
    return chain;
  };
  return { from: table => query(table === 'listings' ? listings : []), rpc: async (name, { page_offset: offset }) => ({ data: board.slice(offset, offset + 60), error: null }),
    auth: { admin: { getUserById: async id => ({ data: { user: { email: `${id}@maker.example`, email_confirmed_at: confirmed ? 'yes' : null } }, error: null }) } } };
}

function world(listings, { points, confirmed, found = () => false, answer = () => ({ ok: true, status: 200 }) } = {}) {
  const mail = [], state = fakeRedis(), checked = [];
  const run = (at = now, extra = {}) => runLaunchMail(fakeDb(listings, points, confirmed), { env, now: at, redis: state.redis,
    findBadge: async (url, slug) => { checked.push(slug); return found(slug); },
    fetcher: async (url, init) => { const result = answer(mail.length); if (result.ok) mail.push({ ...JSON.parse(init.body), key: init.headers['Idempotency-Key'] }); return result; }, ...extra });
  // Keys with a lifetime lapse between runs.
  const rest = () => { for (const key of state.store.keys()) if (/launch-mail:(quiet|badge|day):/.test(key)) state.store.delete(key); };
  return { run, rest, mail, checked, ...state };
}

test('a live product without its badge gets one honest reminder, then one last one, then silence', async () => {
  const w = world([listing(1, 1), listing(2, 2, { badge_active: true, created_at: ago(9) })], { points: { [uuid(1)]: { total_points: 4 }, [uuid(2)]: { total_points: 9 } } });
  // Both are in the top 10 of a tiny board, so mark that as already told.
  for (const n of [1, 2]) w.hash.set(uuid(n), JSON.stringify({ rank: 1 }));
  assert.deepEqual(await w.run(), { expiring: 0, first: 1 });
  const [first] = w.mail;
  assert.deepEqual(first.to, [`${uuid(1)}@maker.example`]);
  assert.equal(first.subject, '30 free points for Product 1');
  assert.match(first.text, /couldn’t find its Digivated badge on product1\.example yet/);
  assert.match(first.text, /Now: 4 points, #2 all-time\nWith your badge: 34 points, #1 all-time/);
  assert.match(first.text, /stay for as long as the badge does/);
  assert.match(first.html, /https:\/\/digivated\.com\/p\/product-1#badge/);
  assert.match(first.text, /1 Example Street/);
  assert.equal(first.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.ok(first.text.includes(first.headers['List-Unsubscribe'].slice(1, -1)));

  await w.run();
  assert.equal(w.mail.length, 1, 'a second run on the same day sends nothing');
  w.rest(); await w.run(now + 5 * DAY);
  assert.equal(w.mail.length, 1, 'nor does one five days later');
  w.rest(); await w.run(now + 10 * DAY);
  assert.equal(w.mail[1].subject, 'Product 1 still has 30 free points waiting');
  assert.match(w.mail[1].text, /last reminder we’ll send about this badge/);
  w.rest(); await w.run(now + 15 * DAY);
  assert.equal(w.mail.length, 2);
});

test('several products share one email, and the newest wait their three days', async () => {
  const w = world([listing(1, 1), listing(2, 1), listing(3, 1, { launched_at: ago(1) })]);
  await w.run();
  assert.equal(w.mail.length, 1);
  assert.equal(w.mail[0].subject, '30 free points for each of your 2 products');
  assert.match(w.mail[0].html, /p\/product-1#badge[\s\S]*p\/product-2#badge/);
  assert.doesNotMatch(w.mail[0].html, /product-3/);
});

test('a badge that is already up is never asked for, only its last click', async () => {
  const w = world([listing(1, 1), listing(2, 1)], { found: slug => slug === 'product-2' });
  assert.equal((await w.run()).found, 1);
  assert.equal(w.mail[0].subject, 'We found Product 2’s badge. Verify it for 30 points');
  assert.doesNotMatch(w.mail[0].text, /Product 1/);
});

test('good news is sent once per milestone and comes before a badge reminder', async () => {
  const others = Array.from({ length: 12 }, (_, i) => listing(20 + i, 50, { badge_active: true, launched_at: ago(1) }));
  const points = { [uuid(1)]: { total_points: 12, upvotes: 6, outbound_clicks: 27 }, ...Object.fromEntries(others.slice(0, 5).map(row => [row.id, { total_points: 50 }])) };
  const w = world([listing(1, 1), ...others], { points });
  w.store.set(notificationPreferencesKey(uuid(50)), JSON.stringify({ enabled: true, tips: false }));
  assert.deepEqual(await w.run(), { expiring: 0, good: 1 });
  assert.equal(w.mail[0].subject, 'Product 1 is in the top 10 on The Floor');
  assert.match(w.mail[0].text, /now #6 all-time out of 13 products/);
  assert.match(w.mail[0].text, /Place: #6\nPoints: 12\nUpvotes: 6\nClicks: 27/);
  w.rest(); await w.run(now + 2 * DAY);
  assert.equal(w.mail[1].subject, '30 free points for Product 1', 'the clicks and upvotes in the first email are not news again');
});

test('slipping and climbing back is not news twice', async () => {
  const mine = listing(1, 1, { badge_active: true }), points = { [mine.id]: { total_points: 90, outbound_clicks: 3 } };
  const w = world([mine, ...[2, 3].map(n => listing(n, n, { launched_at: ago(0) }))], { points });
  for (const n of [2, 3]) w.hash.set(uuid(n), JSON.stringify({ rank: 1 }));
  await w.run();
  assert.equal(w.mail[0].subject, 'Product 1 is #1 on The Floor');
  points[uuid(2)] = { total_points: 200 }; points[mine.id].outbound_clicks = 12;
  w.rest(); await w.run();
  assert.equal(w.mail[1].subject, 'Product 1 passed 10 clicks from Digivated');
  delete points[uuid(2)];
  w.rest(); await w.run();
  assert.equal(w.mail.length, 2);
});

test('expiry notices go out even when the board cannot be read', async () => {
  const ending = listing(1, 1, { launched_at: ago(24), free_expires_at: new Date(now + 6.4 * DAY).toISOString() });
  const { redis } = fakeRedis(), sent = [];
  const db = { ...fakeDb([ending]), rpc: async () => ({ data: null, error: new Error('down') }) };
  assert.deepEqual(await runLaunchMail(db, { env, now, redis, fetcher: async (url, init) => { sent.push(JSON.parse(init.body).subject); return { ok: true, status: 200 }; } }), { expiring: 1, reason: 'board unavailable' });
  assert.deepEqual(sent, ['One week left for Product 1 on The Floor']);
});

test('a maker who said no, bounced, or never confirmed an address hears nothing', async () => {
  const w = world([listing(1, 1), listing(2, 2), listing(3, 3)]);
  w.store.set(notificationPreferencesKey(uuid(1)), JSON.stringify({ enabled: true, tips: false }));
  w.store.set(notificationPreferencesKey(uuid(2)), JSON.stringify({ enabled: false }));
  w.store.set(suppressionKey(`${uuid(3)}@maker.example`, 'secret'), 'bounced');
  assert.deepEqual(await w.run(), { expiring: 0, off: 2, unreachable: 1 });
  const unconfirmed = world([listing(1, 1)], { confirmed: false });
  assert.equal((await unconfirmed.run()).unreachable, 1);
  assert.equal(w.mail.length + unconfirmed.mail.length, 0);
});

test('a refused send is forgotten and tried again, an uncertain one is not', async () => {
  let refuse = true;
  const w = world([listing(1, 1)], { answer: () => refuse ? { ok: false, status: 429 } : { ok: true, status: 200 } });
  w.hash.set(uuid(1), JSON.stringify({ rank: 1 }));
  assert.equal((await w.run()).failed, 1);
  refuse = false;
  assert.equal((await w.run(now + HOUR)).resting, 1, 'not again the same day');
  w.rest();
  assert.equal((await w.run(now + DAY)).first, 1);
  const lost = world([listing(1, 1)], { answer: () => { throw new Error('timeout'); } });
  assert.equal((await lost.run()).error, 1);
  assert.deepEqual(await lost.run(now + DAY), { expiring: 0, nothing: 1 });
});

test('an address that can never work is tried once and does not hold up anyone else', async () => {
  const answers = [{ ok: false, status: 422, json: async () => ({ name: 'validation_error', message: 'Invalid `to` field.' }) }];
  const w = world([listing(1, 1), listing(2, 2)], { answer: () => answers.shift() || { ok: true, status: 200 } });
  for (const n of [1, 2]) w.hash.set(uuid(n), JSON.stringify({ rank: 1 }));
  assert.equal((await w.run()).refused, 1);
  assert.equal((await w.run(now + HOUR)).first, 1);
  assert.deepEqual(w.mail[0].to, [`${uuid(2)}@maker.example`]);
  w.rest();
  assert.equal((await w.run(now + DAY)).refused, undefined);
});

test('optional emails leave one an hour, ten a day at most, and everyone gets a turn before anyone gets a second', async () => {
  const w = world(Array.from({ length: 24 }, (_, i) => listing(i + 1, i + 1)));
  const day = async start => { for (let hour = 0; hour < 12; hour++) { const before = w.mail.length; await w.run(start + hour * 0.8 * HOUR); assert.ok(w.mail.length <= before + 1); } };
  await day(now);
  assert.equal(w.mail.length, 10);
  assert.deepEqual(await w.run(now + 9.9 * HOUR), { expiring: 0, reason: 'enough for today' });
  for (const days of [1, 2]) { w.rest(); await day(now + days * DAY); }
  assert.equal(new Set(w.mail.slice(0, 24).flatMap(message => message.to)).size, 24);
});

test('near the free plan’s limits optional emails stop for the day, and expiry notices do not', async () => {
  const used = (day, month) => ({ ok: true, status: 200, headers: new Headers({ ...(day ? { 'x-resend-daily-quota': String(day) } : {}), 'x-resend-monthly-quota': String(month) }) });
  const ending = listing(9, 9, { launched_at: ago(24), free_expires_at: new Date(now + 6.4 * DAY).toISOString() });
  for (const [day, month, expected] of [[59, 400, 3], [60, 400, 1], [12, 2500, 1], [0, 9000, 3]]) {
    const w = world([listing(1, 1), listing(2, 2), ending], { answer: () => used(day, month) });
    await w.run(); await w.run(now + HOUR);
    assert.equal(w.mail.length, expected, `${day} today, ${month} this month`);
    assert.match(w.mail[0].subject, /One week left for Product 9/);
  }
});

test('when the weekly email has used up the day, optional launch emails wait for the next one', async () => {
  const w = world([listing(1, 1)]);
  await pauseNearFreePlanLimit(w.redis, { headers: new Headers({ 'x-resend-daily-quota': '60' }) }, now);
  assert.deepEqual(await w.run(), { expiring: 0, reason: 'enough for today' });
  assert.equal((await w.run(now + DAY)).first, 1);
});

test('expiry notices are spread over the day too, the most urgent first, and none is missed or repeated', async () => {
  const ends = (n, days) => listing(n, n, { launched_at: ago(24), free_expires_at: new Date(now + days * DAY).toISOString() });
  const w = world([...[1, 2, 3, 4, 5].map(n => ends(n, 6.05)), ...[6, 7, 8, 9, 10].map(n => ends(n, 1.05))]);
  const counts = [];
  for (let hour = 0; hour < 10; hour++) { await w.run(now + hour * HOUR); counts.push(w.mail.length); }
  assert.deepEqual(counts.slice(0, 4), [4, 8, 10, 10]);
  assert.equal(counts.at(-1), 10, 'and those makers get nothing optional that day');
  assert.ok(w.mail.slice(0, 5).every(message => /last day/.test(message.subject)));
  assert.equal(new Set(w.mail.map(message => message.subject)).size, 10);
});

test('without a postal address only the expiry notices go out, a week before and the day before', async () => {
  const ends = days => ({ launched_at: ago(24), free_expires_at: new Date(now + days * DAY).toISOString() });
  const w = world([listing(1, 1, ends(6.4)), listing(2, 2, ends(1.4)), listing(3, 3, ends(3)), listing(4, 4, { ...ends(1.4), is_paid: true })], { points: { [uuid(1)]: { total_points: 34 } } });
  assert.deepEqual(await w.run(now, { env: { ...env, WEEKLY_EMAIL_POSTAL_ADDRESS: '' } }), { expiring: 2, reason: 'not configured' });
  assert.deepEqual(w.mail.map(message => message.subject), ['Tomorrow is Product 2’s last day on The Floor', 'One week left for Product 1 on The Floor']);
  assert.match(w.mail[1].text, /comes off The Floor on Saturday, January 16 \(UTC\)/);
  assert.match(w.mail[1].text, /Place: #1\nPoints: 34/);
  assert.doesNotMatch(w.mail[0].text, /Points:/, 'nothing to show, so no row of zeros');
  // The same makers get nothing optional that day, and the notice itself never repeats.
  await w.run();
  assert.equal(w.mail.filter(message => /Product [12]\b/.test(message.subject)).length, 2);
});

test('the numbers hold up: ties go to the older listing, and only new milestones count', () => {
  const board = [{ id: 'a', total_points: 40, created_at: ago(1) }, { id: 'b', total_points: 31, created_at: ago(9) }, { id: 'c', total_points: 31, created_at: ago(2) }, { id: 'd', total_points: 1, created_at: ago(5) }];
  assert.equal(placeWithBadge(board, board[3]), 3);
  const score = { rank: 2, total_points: 60, outbound_clicks: 11, upvotes: 0 };
  assert.deepEqual(goodNews(score), { kind: 'rank', step: 3 });
  assert.deepEqual(goodNews(score, { rank: 1 }), { kind: 'clicks', step: 10 });
  assert.equal(goodNews(score, { rank: 3, clicks: 10 }), null);
  assert.equal(goodNews({ rank: 4, total_points: 0, outbound_clicks: 0, upvotes: 0 }), null, 'a place without points is not news');
  const ending = listing(1, 1, { free_expires_at: new Date(now + 7 * DAY).toISOString() });
  assert.equal(badgeDue([ending], new Map([[ending.id, {}]]), now), null);
});

test('unsubscribing needs the signed link, asks first, and can be undone in settings', async () => {
  const { redis, store } = fakeRedis(), id = uuid(1), link = new URL(launchMailUnsubscribeUrl(id, 'secret'));
  assert.ok(validLaunchMailUnsubscribe(link.searchParams, 'secret'));
  assert.equal(validLaunchMailUnsubscribe(link.searchParams, 'other'), false);
  const handler = makeReturnEmailHandler({ env, redis });
  const call = async (method, url) => { const res = { headers: {}, setHeader(key, value) { this.headers[key] = value; }, end(body) { this.body = body; } }; await handler({ method, url, headers: {} }, res); return res; };
  const path = link.pathname + link.search;
  assert.match((await call('GET', path)).body, /Stop launch tips\?/);
  assert.equal(store.size, 0, 'opening the link changes nothing');
  assert.match((await call('POST', path)).body, /You’re unsubscribed/);
  const saved = JSON.parse(store.get(notificationPreferencesKey(id)));
  assert.equal(saved.tips, false);
  assert.equal(saved.enabled, true);
  assert.equal((await call('POST', path.replace(id, uuid(2)))).statusCode, 400);
});

test('names are escaped, long ones are shortened in subjects, and the job runs hourly through the day', async () => {
  const long = { ...listing(1, 1), name: '<b>Countdown</b>: a live clock to the new year, everywhere', score: { total_points: 1, rank: 3 }, withBadge: 1 };
  const message = launchMail('first', { items: [long], unsubscribe: 'https://digivated.com/x', address: 'Here' });
  assert.ok(message.subject.length <= 61, message.subject);
  assert.doesNotMatch(message.html, /<b>Countdown/);
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.equal(config.crons.find(item => item.path === '/api/cron/launch-mail').schedule, '40 14-23 * * *');
});
