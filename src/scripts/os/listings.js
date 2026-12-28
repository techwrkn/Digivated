// Everything the owner can do to a listing, written once. Rows, windows, the bar for several at once
// and the finder all use it.
import { api, ask, data, day, load, makerName, onDay, plural, say, today } from './core.js';

export const DAILY_FREE_LAUNCHES = 10; // Matches the cap in owner_listing_change.
const free = row => row.status === 'active' && !row.is_paid && row.free_expires_at;

export const commands = {
  launch: { label: 'Launch now', verb: 'Launch', done: 'live now', fits: row => row.status === 'queued', yes: 'Launch now',
    ask: 'It goes on the board straight away. The maker gets the usual launch email with the next daily run.' },
  schedule: { label: 'Move', verb: 'Choose a day', done: 'moved', fits: row => row.status === 'queued' },
  extend: { label: 'Add 30 days', verb: 'Add', done: 'given 30 more days', fits: free },
  gift: { label: 'Give a permanent launch', verb: 'Give', done: 'permanent now', yes: 'Give it', undo: 'ungift',
    fits: row => !row.is_paid && (['active', 'queued'].includes(row.status) || (row.status === 'paused' && row.extra_project)),
    ask: 'The same as a $1 Instant Launch, without the payment: live now, no end date, a dofollow link and 10 permanent points.' },
  ungift: { label: 'Take back the permanent launch', verb: 'Take back', done: 'back on a free launch', fits: row => row.is_paid && row.last_command === 'gift', yes: 'Take it back',
    ask: 'It becomes a free launch with 30 days left, and the 10 points you gave come off.' },
  pause: { label: 'Pause', verb: 'Pause', done: 'paused', undo: 'restore', fits: row => ['active', 'queued'].includes(row.status) },
  restore: { label: 'Bring back', verb: 'Bring back', done: 'back', fits: row => (row.status === 'paused' && row.last_command === 'pause') || (row.status === 'deleted' && row.last_command === 'remove') },
  revive: { label: 'Put live again', verb: 'Put live', done: 'live again', fits: row => ['paused', 'deleted'].includes(row.status) && !commands.restore.fits(row) && (row.is_paid || !row.extra_project), yes: 'Put it live',
    ask: 'It goes back on the board. A free listing gets 30 fresh days.' },
  remove: { label: 'Remove', verb: 'Remove', done: 'removed', undo: 'restore', bad: true, fits: row => row.status !== 'deleted', yes: 'Remove',
    ask: 'It disappears from the site. Payments and points stay on record, and you can bring it back.' },
};
export const fits = (command, rows) => rows.length > 0 && rows.every(row => commands[command].fits(row));

/** Queued listings on each day, and the days that still have room. */
export function bookings() {
  const booked = new Map();
  for (const row of data.roster || []) if (row.status === 'queued' && row.queue_release_date) booked.set(row.queue_release_date, (booked.get(row.queue_release_date) || 0) + 1);
  return booked;
}
async function chooseDay(rows) {
  const booked = bookings(), options = [];
  for (let offset = 1; options.length < 45 && offset < 120; offset++) {
    const value = today(offset), room = DAILY_FREE_LAUNCHES - (booked.get(value) || 0);
    if (room >= rows.length || (rows.length === 1 && rows[0].queue_release_date === value)) options.push([value, `${day(value)}, ${plural(room, 'open spot')}`]);
  }
  const answer = await ask({
    title: rows.length === 1 ? `Move ${rows[0].name}` : `Move ${rows.length} products`,
    text: 'Launch days start at 00:00 UTC. Days without enough room are left out.', yes: 'Move',
    fields: [{ label: 'New launch day', name: 'date', options, value: options.some(([value]) => value === rows[0].queue_release_date) ? rows[0].queue_release_date : options[0]?.[0] }],
  });
  return answer?.date || null;
}

const send = async (command, rows, date) => {
  const { results } = await api('', { action: 'listing-change', command, date, items: rows.map(row => ({ id: row.id, status: row.status, date: row.queue_release_date || null })) }, 120000);
  return results;
};
/** Runs a command on one or more listings, says what happened, and offers the way back when there is one. */
export async function runCommand(command, rows, { date, quiet } = {}) {
  const what = commands[command];
  if (!what || !rows.length) return false;
  if (rows.length > 50) { say('Choose up to 50 products at a time.', { bad: true }); return false; }
  if (command === 'schedule' && !date) { date = await chooseDay(rows); if (!date) return false; }
  else if (!quiet && (what.ask || rows.length > 1)) {
    const names = rows.length === 1 ? rows[0].name : plural(rows.length, 'product');
    if (!await ask({ title: `${what.label}: ${names}?`, text: what.ask, yes: what.yes || what.label, bad: what.bad })) return false;
  }
  let results;
  try { results = await send(command, rows, date); }
  catch (error) { say(error.message, { bad: true }); await load('roster'); return false; }
  const done = results.filter(result => result.ok), failed = results.filter(result => !result.ok);
  const before = new Map(rows.map(row => [row.id, row]));
  await load('roster', 'pulse');
  const name = done.length === 1 ? before.get(done[0].id).name : plural(done.length, 'product');
  const back = done.length > 0 && (command === 'schedule'
    ? async () => { for (const [previous, group] of Map.groupBy(done, result => before.get(result.id).queue_release_date)) if (previous > today()) await send('schedule', group.map(result => ({ id: result.id, status: 'queued', queue_release_date: date })), previous); }
    : what.undo && (() => send(what.undo, done.map(result => ({ id: result.id, status: result.status, queue_release_date: result.date })))));
  if (failed.length) say(done.length ? `${name} ${what.done}. ${plural(failed.length, 'other')} didn’t change: ${failed[0].error}` : failed[0].error, { bad: true });
  else say(`${name} ${done.length === 1 ? 'is' : 'are'} ${command === 'schedule' ? 'moved to ' + onDay(date) : what.done}.`, {
    undo: back && (async () => { try { await back(); await load('roster', 'pulse'); say('Undone.'); } catch (error) { say(error.message, { bad: true }); } }),
  });
  return done.length > 0;
}
/** Words a listing can be found by. */
export const searchText = row => [row.name, row.slug, row.tagline, row.url, row.email, row.category_slug, row.id, makerName(row), row.profile?.handle].join(' ').toLowerCase();
