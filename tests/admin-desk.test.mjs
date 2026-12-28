import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { changeFounder, changeListings, changePoints, changeReview, changeSponsor, changeWallet, deskLog, deskPeople, deskPulse, deskRoster, listingRecord, NOTE_LIMIT, personRecord, readNote, saveNote } from '../server/admin-desk.mjs';
import { maker, ownerDatabase } from './helpers/workspace.mjs';

const profiles = { [maker(1)]: { name: 'Ada', handle: 'ada', bio: 'Builds', website: 'https://ada.example', secret: 'not sent' } };
const redis = async ([command, ...keys]) => {
  assert.equal(command, 'MGET');
  return keys.map(key => { const found = profiles[key.split(':').at(-1)]; return found ? JSON.stringify(found) : null; });
};

let context, sql, close;
const act = async (operation, actor, input) => (await sql('SELECT digivated_v2_action($1,$2,$3) AS result', [operation, actor, JSON.stringify(input)]))[0].result;
const listing = async id => (await sql('SELECT * FROM listings WHERE id=$1', [id]))[0];
const submit = (n, name) => act('submit', maker(n), { name, slug: name.toLowerCase(), tagline: 'Made for makers', url: 'https://example.com', category: 'ai' });
const day = value => value instanceof Date ? value.toISOString().slice(0, 10) : value;
const item = async id => { const row = await listing(id); return { id, status: row.status, date: row.queue_release_date ? day(row.queue_release_date) : null }; };
const change = async (command, id, date) => (await changeListings(context, { command, date, items: [await item(id)] })).results[0];

before(async () => {
  const database = await ownerDatabase();
  ({ sql, close } = database);
  for (let n = 1; n <= 5; n++) await sql('INSERT INTO auth.users(id,email,email_confirmed_at,raw_app_meta_data) VALUES ($1,$2,now(),$3)', [maker(n), `maker${n}@example.com`, { providers: ['google'] }]);
  context = { env: {}, db: database.client, redis };
});
after(() => close());

test('browser keys cannot call an owner function or read the owner log', async () => {
  const open = await sql(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND starts_with(p.proname,'owner_')
    AND (has_function_privilege('anon',p.oid,'execute') OR has_function_privilege('authenticated',p.oid,'execute') OR NOT has_function_privilege('service_role',p.oid,'execute'))`);
  assert.deepEqual(open, []);
  assert.equal((await sql("SELECT has_table_privilege('anon','public.owner_actions','select') AS yes"))[0].yes, false);
});

test('a queued listing can go live now, gain time, become permanent and go back', async () => {
  const { id } = await submit(1, 'Orbit');
  assert.equal((await change('launch', id)).status, 'active');
  let row = await listing(id);
  assert.ok(row.launched_at && !row.queue_release_date && !row.is_paid);
  const first = row.free_expires_at.getTime();
  assert.ok(Math.abs(first - Date.now() - 30 * 86400e3) < 60e3);

  assert.equal((await change('extend', id)).ok, true);
  assert.equal((await listing(id)).free_expires_at.getTime() - first, 30 * 86400e3);

  assert.equal((await change('gift', id)).ok, true);
  row = await listing(id);
  assert.deepEqual([row.is_paid, row.is_dofollow, row.free_expires_at, row.total_points], [true, true, null, 10]);
  assert.equal((await listingRecord(context, id)).gifted, true);
  assert.equal((await change('extend', id)).ok, false);

  assert.equal((await change('ungift', id)).ok, true);
  row = await listing(id);
  assert.deepEqual([row.is_paid, row.is_dofollow, row.total_points], [false, false, 0]);
  assert.ok(row.free_expires_at);
  // The ledger keeps the row, marked as revoked.
  assert.equal((await sql('SELECT count(*)::int AS n FROM point_ledger WHERE listing_id=$1 AND is_revoked', [id]))[0].n, 1);
  assert.equal((await change('gift', id)).ok, true);
  assert.equal((await listing(id)).total_points, 10);
});

test('a launch someone paid for cannot be taken back as a gift', async () => {
  const { id } = await submit(2, 'Paid');
  await sql("UPDATE listings SET status='active', is_paid=true WHERE id=$1", [id]);
  await sql("SELECT digivated_v2_points($1,'base',10,100,'checkout:real')", [id]);
  assert.match((await change('ungift', id)).error, /you gave/);
  assert.equal((await listing(id)).is_paid, true);
});

test('bulk changes report each listing, and refuse one that changed since it was seen', async () => {
  const a = await submit(3, 'Alpha'), b = await submit(3, 'Beta');
  const seen = [await item(a.id), { ...await item(b.id), status: 'active' }];
  const { results } = await changeListings(context, { command: 'pause', items: seen });
  assert.deepEqual(results.map(result => result.ok), [true, false]);
  assert.match(results[1].error, /changed/);
  assert.equal((await change('restore', a.id)).status, 'queued');
  await assert.rejects(changeListings(context, { command: 'drop', items: seen }), /up to 50/);
  await assert.rejects(changeListings(context, { command: 'schedule', items: seen }), /launch day/);
});

test('an expired listing can come back, within the maker’s three free spots', async () => {
  const { id } = await submit(4, 'Gone');
  await sql("UPDATE listings SET status='deleted', queue_release_date=NULL, launched_at=now()-interval '31 days', free_expires_at=now()-interval '1 day' WHERE id=$1", [id]);
  assert.match((await change('restore', id)).error, /Only owner/);
  assert.equal((await change('revive', id)).status, 'active');
  assert.ok((await listing(id)).free_expires_at > new Date(Date.now() + 29 * 86400e3));
  await change('remove', id);
  for (const name of ['One', 'Two', 'Three']) await submit(4, name);
  assert.match((await change('revive', id)).error, /permanent launch instead/);
});

test('points can be taken off and put back, but only once and only by the owner', async () => {
  const { id } = await submit(5, 'Scored');
  await change('launch', id);
  await sql("SELECT digivated_v2_points($1,'referral_visit',1,0,'visit:a',now()+interval '30 days')", [id]);
  await sql("SELECT digivated_v2_points($1,'bought',20,200,'checkout:b')", [id]);
  const { points } = await listingRecord(context, id);
  const visit = points.find(point => point.bucket === 'referral_visit');
  assert.equal((await changePoints(context, { id, entries: [visit.id], take: true, note: 'Bot traffic' })).total_points, 20);
  await assert.rejects(changePoints(context, { id, entries: [visit.id], take: true }), /changed/);
  assert.equal((await listingRecord(context, id)).points.find(point => point.id === visit.id).taken, true);
  assert.equal((await changePoints(context, { id, entries: [visit.id], take: false })).total_points, 21);
  await assert.rejects(changePoints(context, { id, entries: [visit.id], take: false }), /changed/);
  // Revoked by something else, so it isn't the owner's to return.
  await sql('UPDATE point_ledger SET is_revoked=true WHERE id=$1', [visit.id]);
  await assert.rejects(changePoints(context, { id, entries: [visit.id], take: false }), /changed/);
});

test('wallet gifts count once per request, and bought points can never be taken', async () => {
  const id = maker(1), requestId = crypto.randomUUID();
  assert.deepEqual(await changeWallet(context, { id, points: 50, note: 'Thank you', requestId }), { wallet: 50, gift_left: 50 });
  assert.equal((await changeWallet(context, { id, points: 50, requestId })).wallet, 50);
  const checkout = crypto.randomUUID();
  await sql("INSERT INTO digivated_v2_checkout(id,user_id,kind,amount_cents,points,request_id) VALUES ($1,$2,'wallet_topup',500,55,$3)", [checkout, id, crypto.randomUUID()]);
  await act('payment', null, { checkout, amount: 500, source: 'checkout:topup', intent: 'pi_test' });
  assert.deepEqual([(await personRecord(context, id)).wallet, (await personRecord(context, id)).gift_left], [105, 50]);
  await assert.rejects(changeWallet(context, { id, points: -51, requestId: crypto.randomUUID() }), /That’s 50 right now/);
  assert.equal((await changeWallet(context, { id, points: -50, requestId: crypto.randomUUID() })).wallet, 55);
  await assert.rejects(changeWallet(context, { id, points: 1.5, requestId: crypto.randomUUID() }), /whole number/);
  await assert.rejects(changeWallet(context, { id: crypto.randomUUID(), points: 5, requestId: crypto.randomUUID() }), /not found/);
});

test('hiding a review takes its rating and its points with it, and showing it brings both back', async () => {
  const [{ id: target }] = await sql("SELECT id FROM listings WHERE name='Orbit'");
  const [{ id: home }] = await sql("SELECT id FROM listings WHERE name='Scored'");
  const [{ id: review }] = await sql('INSERT INTO feedback_reviews(reviewer_user_id,reviewer_listing_id,target_listing_id,rating,body) VALUES ($1,$2,$3,4,$4) RETURNING id', [maker(5), home, target, 'Useful '.repeat(12)]);
  await sql("SELECT digivated_v2_points($1,'feedback',2,0,$2,now()+interval '30 days')", [home, 'review:' + review]);
  const before = (await listing(home)).total_points;
  await changeReview(context, { id: review, shown: false });
  assert.deepEqual([(await listing(home)).total_points, (await listing(target)).rating_count], [before - 2, 0]);
  await assert.rejects(changeReview(context, { id: review, shown: false }), /changed/);
  await changeReview(context, { id: review, shown: true });
  assert.deepEqual([(await listing(home)).total_points, (await listing(target)).rating_count, Number((await listing(target)).rating_avg)], [before, 1, 4]);
});

test('the owner can fill, correct, extend and stop a slot, and a paid one stays with Stripe', async () => {
  const details = { name: 'House ad', tagline: 'From the owner', url: 'https://example.com', weeks: 2, slot: 3 };
  const placed = await changeSponsor(context, { command: 'place', ...details });
  assert.deepEqual([placed.slot_position, placed.paid, 'provider_sub_id' in placed], [3, false, false]);
  await assert.rejects(changeSponsor(context, { command: 'place', ...details }), /taken/);
  assert.equal((await changeSponsor(context, { command: 'edit', id: placed.id, ...details, name: 'Better' })).advertiser_name, 'Better');
  const extended = await changeSponsor(context, { command: 'extend', id: placed.id, weeks: 1 });
  assert.equal(Date.parse(extended.ends_at) - Date.parse(placed.ends_at), 7 * 86400e3);
  await sql("UPDATE sponsor_slots SET provider_sub_id='sub_test' WHERE id=$1", [placed.id]);
  await assert.rejects(changeSponsor(context, { command: 'stop', id: placed.id }), /Stripe/);
  await sql('UPDATE sponsor_slots SET provider_sub_id=NULL WHERE id=$1', [placed.id]);
  assert.equal((await changeSponsor(context, { command: 'stop', id: placed.id })).is_active, false);
  await assert.rejects(changeSponsor(context, { command: 'place', ...details, url: 'javascript:alert(1)' }), /website/);
});

test('the workspace reads one document per part, with only the public part of a profile', async () => {
  await changeFounder(context, { id: maker(2), founder: true });
  const roster = (await deskRoster(context)).items, orbit = roster.find(row => row.name === 'Orbit');
  assert.deepEqual(orbit.profile, { name: 'Ada', handle: 'ada', bio: 'Builds', website: 'https://ada.example' });
  assert.equal(orbit.last_command, 'gift');
  const people = (await deskPeople(context)).items;
  assert.equal(people.length, 5);
  assert.equal(people.find(person => person.id === maker(2)).founder, true);
  const pulse = await deskPulse(context);
  assert.equal(pulse.days.length, 30);
  assert.equal(pulse.money.total, 500);
  assert.equal(pulse.payments[0].email, 'maker1@example.com');
  assert.doesNotMatch(JSON.stringify(pulse), /checkout:topup|pi_test|sub_test/);
  assert.ok(pulse.feed.some(row => row.kind === 'reviewed') && pulse.feed.some(row => row.kind === 'joined'));
  assert.equal(pulse.sponsors[0].name, 'Better');
  const log = (await deskLog(context)).items;
  assert.ok(log.some(row => row.command === 'wallet_given' && row.email === 'maker1@example.com' && row.detail.note === 'Thank you'));
  assert.ok(log.some(row => row.command === 'gift' && row.listing === 'Orbit'));
  await assert.rejects(personRecord(context, crypto.randomUUID()), /no longer exists/);
});

test('a missing database update is explained, and any other database error stays private', async () => {
  const failing = code => ({ ...context, db: { rpc: async () => ({ data: null, error: { code, message: 'relation secret does not exist' } }) } });
  await assert.rejects(deskPulse(failing('PGRST202')), /latest database update/);
  await assert.rejects(deskPulse(failing('42P01')), error => error.status === 503 && !/secret/.test(error.message));
});

test('notes are shared between devices and never overwrite a newer copy', async () => {
  let saved = null;
  const box = async ([command, , value]) => { if (command === 'SET') saved = value; return saved; };
  assert.deepEqual(await readNote(box), { text: '', at: null });
  const first = await saveNote(box, { text: 'Call the printer', at: null });
  assert.equal((await readNote(box)).text, 'Call the printer');
  await assert.rejects(saveNote(box, { text: 'Older', at: null }), /another device/);
  assert.ok(await saveNote(box, { text: 'Next', at: first.at }));
  await assert.rejects(saveNote(box, { text: 'x'.repeat(NOTE_LIMIT + 1), at: first.at }), /8,000/);
});

test('a verified badge makes a free listing dofollow, and losing it takes the link back unless it is paid', async () => {
  const follows = async id => (await listing(id)).is_dofollow;
  const { id } = await submit(4, 'Badgeworthy');
  await sql("UPDATE listings SET status='active', launched_at=now(), queue_release_date=NULL WHERE id=$1", [id]);
  assert.equal(await follows(id), false);
  const badge = on => sql('UPDATE listings SET badge_active=$2 WHERE id=$1', [id, on]);
  await badge(true);
  assert.equal(await follows(id), true);
  // Paid links being recalculated must not undo it.
  await sql('UPDATE listings SET is_dofollow = is_paid WHERE id=$1', [id]);
  assert.equal(await follows(id), true);
  await badge(false);
  assert.equal(await follows(id), false);
  await badge(true);
  await change('gift', id);
  await badge(false);
  assert.equal(await follows(id), true, 'a paid listing keeps its link without the badge');
  await badge(true);
  await change('ungift', id);
  assert.equal(await follows(id), true, 'and a badge keeps it without the payment');
});
