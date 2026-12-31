// Home: what needs the owner now, what launches next, how the week is going, and their own notes.
import { accountName, act, ago, api, ask, busy, data, date, day, daysUntil, el, empty, face, figure, head, icon, load, missing, missingText, money, num, onDay, panel, plural, refill, say, today, waiting, watch } from '../core.js';
import { spark } from '../charts.js';
import { bookings, DAILY_FREE_LAUNCHES, runCommand } from '../listings.js';
import { openPerson } from '../person.js';
import { openProduct, productMark } from '../product.js';

let all = false;
const hello = () => { const hour = new Date().getHours(); return hour >= 5 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 18 ? 'Good afternoon' : 'Good evening'; };
export async function moderate(item, status, done) {
  if (status === 'rejected' && !await ask({ title: `Decline ${item.name}’s comment?`, text: 'It won’t show on the site. This can’t be undone.', yes: 'Decline', bad: true })) return;
  await api('', { action: 'moderate-comment', id: item.id, status });
  say(status === 'approved' ? 'Comment is up.' : 'Comment is hidden.');
  await done();
}

/** Everything waiting on the owner, most pressing first. */
export function needs(go) {
  const { roster, pulse } = data, list = [], tomorrow = today(1);
  const add = (key, mark, title, text, ...acts) => list.push(el('article', { class: 'need', data: { key } }, mark, el('div', null, el('b', null, title), text && el('p', null, text)), el('div', { class: 'need-ends' }, acts)));
  const open = pulse.disputes.filter(item => item.outcome === 'open');
  if (open.length) add('disputes', icon('flag', 22), plural(open.length, 'payment dispute') + ' open', 'Stripe needs an answer from you before its deadline.', act('Open Money', () => go('money')));
  for (const item of pulse.comments || []) add('comment-' + item.id, icon('comment', 22), `${item.name} left a comment`, item.body,
    item.purpose === 'packet-feedback' && !item.quoteConsent ? null : act('Approve', event => busy(event.currentTarget, () => moderate(item, 'approved', () => load('pulse')))),
    act('Decline', event => busy(event.currentTarget, () => moderate(item, 'rejected', () => load('pulse')))));
  if (pulse.commentsWaiting > 5) add('comments', icon('comment', 22), `${num(pulse.commentsWaiting - 5)} more comments waiting`, '', act('See them all', () => go('talk')));
  for (const row of roster.filter(item => item.status === 'queued' && item.queue_release_date && item.queue_release_date <= tomorrow && missing(item).length)) {
    add('queue-' + row.id, productMark(row, 40), `${row.name} launches ${onDay(row.queue_release_date)}`, missingText(row), act('Fix it', () => openProduct(row.id, 'words')), act('Move', event => busy(event.currentTarget, () => runCommand('schedule', [row]))));
  }
  if (pulse.news?.review) add('news', icon('news', 22), plural(pulse.news.review, 'news story', 'news stories') + ' to check', 'They need a source confirmed before they can go up.', act('Open News', () => go('news')));
  if (pulse.news?.paused) add('news-off', icon('news', 22), 'News checks are paused', 'No new stories go up until you turn them back on.', act('Turn on', event => busy(event.currentTarget, async () => { await api('', { action: 'news-pause', paused: false }); await load('pulse'); say('News checks are on.'); })));
  for (const slot of pulse.sponsors.filter(item => item.active && !item.paid && daysUntil(item.ends_at) <= 5)) add('slot-' + slot.id, face(slot.name, slot.logo, 40), `${slot.name} leaves slot ${slot.slot} soon`, `Ends ${date(slot.ends_at)}.`, act('Open Money', () => go('money')));
  const ending = roster.filter(row => row.status === 'active' && !row.is_paid && row.free_expires_at && daysUntil(row.free_expires_at) <= 3);
  if (ending.length) add('ending', ending.length === 1 ? productMark(ending[0], 40) : icon('calendar', 22), ending.length === 1 ? `${ending[0].name} comes down ${daysUntil(ending[0].free_expires_at) <= 1 ? 'within a day' : `in ${daysUntil(ending[0].free_expires_at)} days`}` : `${ending.length} free listings come down within 3 days`,
    ending.length === 1 ? 'Its free 30 days are up then.' : ending.slice(0, 4).map(row => row.name).join(', ') + (ending.length > 4 ? ` and ${ending.length - 4} more` : ''), act('Add 30 days', event => busy(event.currentTarget, () => runCommand('extend', ending.slice(0, 50)))), ending.length === 1 ? act('Open', () => openProduct(ending[0].id)) : act('See them', () => go('launches', { view: 'active', sort: 'ending' })));
  const left = pulse.checkouts.filter(item => item.cents > 0 && Date.parse(item.at) > Date.now() - 2 * 86400e3 && Date.parse(item.expires_at) < Date.now());
  if (left.length) add('checkouts', icon('wallet', 22), plural(left.length, 'checkout') + ' left unfinished', left.slice(0, 3).map(item => `${item.email || 'Someone'}, ${money(item.cents)}`).join(' and '), act('Open Money', () => go('money')));
  if (!roster.some(row => row.status === 'queued' && row.queue_release_date === tomorrow)) add('quiet', icon('rocket', 22), 'Nothing launches tomorrow', 'You can move something up from later in the queue.', act('Open the queue', () => go('launches', { view: 'queued' })));
  return list;
}

export function open(root, { go }) {
  const stage = el('div', { class: 'stage' });
  root.append(head(hello(), new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }), act('Directories', () => go('directories'))), stage);
  const todo = el('div', { class: 'needs' }), next = el('div'), week = el('div', { class: 'week' }), feed = el('div', { class: 'feed' });
  const notes = notesPanel();
  const parts = el('div', { class: 'home' }, week,
    el('div', { class: 'work' }, panel('Needs you', todo), panel('Latest activity', feed)),
    el('div', { class: 'schedule' }, panel('Next launches', next),
      el('details', { class: 'panel notebook' }, el('summary', null, 'Notes'), notes.node)));

  function draw() {
    const wait = waiting('roster', 'pulse');
    if (wait) { stage.replaceChildren(wait); return; }
    if (!stage.contains(parts)) stage.replaceChildren(parts);
    const list = needs(go), shown = all ? list : list.slice(0, 6);
    refill(todo, list.length ? shown : empty('All clear', 'Nothing is waiting on you.'), list.length > 6 && act(all ? 'Show fewer' : `Show all ${list.length}`, () => { all = !all; draw(); }));

    const days = data.pulse.days, sum = (key, from, to) => days.slice(from, to).reduce((total, item) => total + Number(item[key]), 0);
    const tile = (key, label, format = num) => {
      const now = sum(key, -7), before = sum(key, -14, -7);
      return el('button', { type: 'button', class: 'figure', data: { key }, onclick: () => key === 'cents' ? go('money') : go('numbers', { series: key }) }, el('span', null, label), el('b', null, format(now)),
        el('small', null, days.length < 14 ? 'No prior week' : now === before ? 'Unchanged' : `${now > before ? '+' : '−'}${format(Math.abs(now - before))} vs last week`), spark(days.slice(-7).map(item => Number(item[key]))));
    };
    refill(week, !days.length ? empty('No recent activity') : el('section', { class: 'panel' }, el('h2', null, days.length >= 7 ? 'Last 7 days' : 'Recent activity'), el('div', { class: 'tiles' }, tile('joined', 'People joined'), tile('submitted', 'Products sent in'), tile('clicks', 'Clicks to makers'), tile('cents', 'Money in', money))));

    const booked = bookings(), dates = [...booked.keys()].sort().slice(0, 3);
    refill(next, dates.length ? dates.map(value => el('div', { class: 'next-day' }, el('p', null, el('b', null, day(value)), el('span', null, `${booked.get(value)} of ${DAILY_FREE_LAUNCHES}`)),
      el('div', { class: 'mini' }, data.roster.filter(row => row.status === 'queued' && row.queue_release_date === value).slice(0, 4).map(row => el('button', { type: 'button', data: { key: row.id }, onclick: () => openProduct(row.id) }, productMark(row, 32), el('span', null, el('b', null, row.name))))),
      booked.get(value) > 4 && el('small', null, `and ${booked.get(value) - 4} more`))) : el('p', { class: 'quiet' }, 'The queue is empty.'), act('Open the queue', () => go('launches', { view: 'queued' })));

    const tell = item => {
      const who = data.people?.find(person => person.id === item.user_id), name = who ? accountName(who) : item.email || 'Someone';
      return { submitted: [item.listing, `sent in by ${name}`], launched: [item.listing, 'went live'], joined: [name, 'joined'], paid: [name, `paid ${money(item.amount)}${item.listing ? ` for ${item.listing}` : ''}`], reviewed: [item.listing, `got a review, ${item.amount} out of 5`] }[item.kind];
    };
    refill(feed, !data.pulse.feed.length ? el('p', { class: 'quiet' }, 'No activity yet.') : data.pulse.feed.slice(0, 14).map((item, index) => {
      const [name, text] = tell(item);
      return el('button', { type: 'button', data: { key: index + item.kind }, onclick: () => item.listing_id && data.roster.some(row => row.id === item.listing_id) ? openProduct(item.listing_id) : item.user_id && openPerson(item.user_id) },
        el('span', null, el('b', null, name), ' ' + text), el('time', null, ago(item.at)));
    }));
  }
  draw();
  const stop = watch(draw);
  return () => { stop(); notes.stop(); };
}

function notesPanel() {
  const state = el('small', { 'aria-live': 'polite' });
  const box = el('textarea', { rows: 6, maxlength: 8000, 'aria-label': 'Your notes', placeholder: 'Anything you want to remember. Only you can see this.', disabled: true });
  let at = null, wait, dirty = false, sending = false;
  const save = async () => {
    clearTimeout(wait);
    if (!dirty || sending) return;
    sending = true; dirty = false;
    state.textContent = 'Saving';
    try { ({ at } = await api('', { action: 'note-save', text: box.value, at })); state.textContent = 'Saved'; }
    catch (error) { dirty = true; state.textContent = error.message; }
    sending = false;
  };
  box.addEventListener('input', () => { dirty = true; state.textContent = ''; clearTimeout(wait); wait = setTimeout(save, 900); });
  box.addEventListener('blur', save);
  api('note').then(note => { box.value = note.text; at = note.at; box.disabled = false; }, error => { state.textContent = error.message; });
  return { node: el('section', { class: 'panel notes' }, box, state), stop: save };
}
