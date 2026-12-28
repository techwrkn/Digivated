// The owner's workspace at /admin: what it reads in one go, and every control that changes a listing,
// an account, a review or a sponsor. The handler has already checked the owner's session, origin and CSRF.
import { AdminError } from './admin-auth.mjs';
import { UUID, urlField, v2db } from './v2-store.mjs';

const COMMANDS = ['launch', 'schedule', 'pause', 'restore', 'revive', 'extend', 'gift', 'ungift', 'remove'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const NOTE_KEY = 'digivated:admin:note';
export const NOTE_LIMIT = 8000;

const id = value => {
  if (typeof value !== 'string' || !UUID.test(value)) throw new AdminError(400, 'Choose a valid item and try again.');
  return value;
};
const words = (value, label, limit, required = true) => {
  const text = typeof value === 'string' ? value.trim() : '';
  if ((required && !text) || text.length > limit) throw new AdminError(400, `Check the ${label}. It can be up to ${limit} characters.`);
  return text;
};

/** Calls one owner function. Its own messages are written for the owner; anything else stays private. */
async function call(client, name, args) {
  const { data, error } = await client.rpc(name, args);
  if (!error) return data;
  if (error.code === 'P0001') throw new AdminError(409, error.message);
  // PGRST202: the function isn't in the database yet.
  if (error.code === 'PGRST202') throw new AdminError(503, 'This control needs the latest database update.');
  throw new AdminError(503, 'The database didn’t answer. Refresh to check before trying again.');
}
const store = ({ env, db }) => db || v2db(env);

/** Public names and handles by account. Accounts without a profile are left out. */
export async function profilesFor(redis, ids) {
  const found = new Map();
  try {
    for (let start = 0; start < ids.length; start += 500) {
      const batch = ids.slice(start, start + 500);
      const raws = await redis(['MGET', ...batch.map(value => 'digivated:creator:profile:' + value)]);
      raws.forEach((raw, index) => {
        try {
          const { name, handle, bio, website } = JSON.parse(raw);
          found.set(batch[index], { name, handle, bio, website });
        } catch { /* No public profile. */ }
      });
    }
  } catch { /* Account details still show without them. */ }
  return found;
}

export async function deskRoster({ env, db, redis }) {
  const data = await call(store({ env, db }), 'owner_listing_roster');
  const profiles = await profilesFor(redis, [...new Set(data.map(row => row.user_id))]);
  return { items: data.map(row => ({ ...row, profile: profiles.get(row.user_id) })) };
}

export async function deskPeople({ env, db, redis }) {
  const data = await call(store({ env, db }), 'owner_people');
  const profiles = await profilesFor(redis, data.map(row => row.id));
  return { items: data.map(row => ({ ...row, profile: profiles.get(row.id) })) };
}

export const deskPulse = context => call(store(context), 'owner_pulse');
export const deskLog = async context => ({ items: await call(store(context), 'owner_log') });
export const listingRecord = (context, target) => call(store(context), 'owner_listing_record', { target: id(target) });

export async function personRecord({ env, db, redis }, target) {
  const person = await call(store({ env, db }), 'owner_person_record', { target: id(target) });
  if (!person) throw new AdminError(404, 'That account no longer exists. Refresh the list.');
  return { ...person, profile: (await profilesFor(redis, [target])).get(target) };
}

/** One command on up to 50 listings. Each is refused on its own if it changed since the owner looked. */
export async function changeListings(context, body) {
  const { command, items, date } = body;
  if (!COMMANDS.includes(command) || !Array.isArray(items) || !items.length || items.length > 50) throw new AdminError(400, 'Choose up to 50 listings.');
  if (command === 'schedule' && !DAY.test(date || '')) throw new AdminError(400, 'Choose a launch day.');
  const client = store(context);
  const results = [];
  for (const item of items) {
    const target = id(item?.id);
    try {
      const expected = { status: words(item.status, 'listing', 20), queue_release_date: item.date ? words(item.date, 'date', 10) : null };
      const done = await call(client, 'owner_listing_change', { target, expected, command_name: command, desired: command === 'schedule' ? date : null });
      results.push({ id: target, ok: true, ...done });
    } catch (error) {
      if (!(error instanceof AdminError)) throw error;
      results.push({ id: target, ok: false, error: error.message });
    }
  }
  return { results };
}

export async function changePoints(context, body) {
  if (!Array.isArray(body.entries) || !body.entries.length || body.entries.length > 1000 || typeof body.take !== 'boolean') throw new AdminError(400, 'Choose points on this product.');
  return call(store(context), 'owner_points_change', { target: id(body.id), entries: body.entries.map(id), take: body.take, note: words(body.note, 'note', 300, false) });
}

export async function changeWallet(context, body) {
  if (!Number.isSafeInteger(body.points)) throw new AdminError(400, 'Choose a whole number of points.');
  return call(store(context), 'owner_wallet_change', { target: id(body.id), delta: body.points, note: words(body.note, 'note', 300, false), reference: id(body.requestId) });
}

export async function changeFounder(context, body) {
  if (typeof body.founder !== 'boolean') throw new AdminError(400, 'Choose on or off.');
  return call(store(context), 'owner_founder_change', { target: id(body.id), founder: body.founder });
}

export async function changeReview(context, body) {
  if (typeof body.shown !== 'boolean') throw new AdminError(400, 'Choose show or hide.');
  return call(store(context), 'owner_review_change', { review: id(body.id), shown: body.shown });
}

export async function changeSponsor(context, body) {
  if (!['place', 'edit', 'extend', 'stop'].includes(body.command)) throw new AdminError(400, 'Choose a sponsor change.');
  const input = {};
  if (['place', 'edit'].includes(body.command)) {
    input.name = words(body.name, 'name', 70);
    input.tagline = words(body.tagline, 'tagline', 130);
    try {
      input.url = urlField(words(body.url, 'address', 1024));
      input.logo = body.logo ? urlField(words(body.logo, 'logo address', 1024), { https: true }) : '';
    } catch (error) {
      if (error instanceof AdminError) throw error;
      throw new AdminError(400, 'Check the website and HTTPS logo addresses.');
    }
    input.dofollow = body.dofollow === true;
  }
  if (['place', 'extend'].includes(body.command)) input.weeks = Number(body.weeks);
  if (input.weeks !== undefined && !Number.isInteger(input.weeks)) throw new AdminError(400, 'Choose a number of weeks.');
  return call(store(context), 'owner_sponsor_change', {
    slot: body.command === 'place' ? Number(body.slot) : null,
    sponsor: body.command === 'place' ? null : id(body.id),
    command_name: body.command, input,
  });
}

/** The owner's own notes, kept with the admin records so every device shows the same ones. */
export async function readNote(redis) {
  try { return JSON.parse(await redis(['GET', NOTE_KEY])) || { text: '', at: null }; }
  catch { return { text: '', at: null }; }
}
export async function saveNote(redis, body) {
  const text = typeof body.text === 'string' ? body.text : null;
  if (text === null || text.length > NOTE_LIMIT) throw new AdminError(400, 'Notes can be up to 8,000 characters.');
  const current = await readNote(redis);
  if ((body.at || null) !== (current.at || null)) throw new AdminError(409, 'Your notes changed on another device. Copy yours, then refresh.');
  const note = { text, at: new Date().toISOString() };
  await redis(['SET', NOTE_KEY, JSON.stringify(note)]);
  return note;
}
