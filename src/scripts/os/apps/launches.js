// Launches: the queue by day, and every product in each state. Rows move between days by dragging, or with Move.
import { act, busy, data, day, el, empty, head, menu, num, plural, refill, search, today, waiting, watch, words } from '../core.js';
import { bookings, commands, DAILY_FREE_LAUNCHES, fits, runCommand, searchText } from '../listings.js';
import { dropPlace, productRow } from '../rows.js';

const state = { view: 'queued', find: '', sort: 'points', shown: 60 };
const chosen = new Set();
const sorts = {
  points: ['Most points', (a, b) => b.total_points - a.total_points], today: ['Most points today', (a, b) => b.today_points - a.today_points], clicks: ['Most clicks', (a, b) => b.clicks - a.clicks],
  newest: ['Newest', (a, b) => Date.parse(b.launched_at || b.created_at) - Date.parse(a.launched_at || a.created_at)], name: ['Name', (a, b) => a.name.localeCompare(b.name)],
  ending: ['Ending soonest', (a, b) => (Date.parse(a.free_expires_at) || Infinity) - (Date.parse(b.free_expires_at) || Infinity)],
};
const views = [['queued', 'Queue'], ['active', 'Live'], ['paused', 'Paused'], ['deleted', 'Removed'], ['all', 'Everything']];

export function open(root, { params = {}, go }) {
  if (params.view) Object.assign(state, { find: '', shown: 60 }, params);
  chosen.clear();
  let held = null, last = null, visible = [];
  const counted = () => views.map(([value, label]) => [value, label, data.roster ? value === 'all' ? data.roster.length : data.roster.filter(row => row.status === value).length : undefined]);
  const tabs = words('Which products', counted(), state.view, value => { state.view = value; state.shown = 60; chosen.clear(); draw(); });
  const field = search('Find a product or maker', state.find, value => { state.find = value; state.shown = 60; draw(); });
  const sort = el('select', { 'aria-label': 'Order', value: state.sort, onchange: event => { state.sort = event.target.value; draw(); } }, Object.entries(sorts).map(([value, [label]]) => el('option', { value }, label)));
  const list = el('div', { class: 'list' }), bar = el('div', { class: 'bulk', role: 'region', 'aria-label': 'Chosen products' });
  root.append(head('Launches', matchMedia('(pointer: coarse)').matches ? 'Tick several to change them together.' : 'Drag a product to another day, or tick several to change them together.', act('Directories', () => go('directories'))), el('div', { class: 'tools' }, tabs, el('div', { class: 'tools-ends' }, field, sort)), list, bar);

  const choose = (id, on, range) => {
    if (range && last) {
      const [from, to] = [visible.indexOf(last), visible.indexOf(id)].sort((a, b) => a - b);
      if (from >= 0) for (const each of visible.slice(from, to + 1)) on ? chosen.add(each) : chosen.delete(each);
    }
    on ? chosen.add(id) : chosen.delete(id);
    last = id;
    draw();
  };
  const drag = { start: row => { held = chosen.has(row.id) ? data.roster.filter(item => chosen.has(item.id) && item.status === 'queued') : [row]; root.classList.add('is-dragging'); }, end: () => { held = null; root.classList.remove('is-dragging'); } };
  const drop = value => () => {
    const rows = held?.filter(row => row.queue_release_date !== value);
    if (rows?.length) runCommand('schedule', rows, { date: value });
  };

  function queue(rows) {
    const booked = bookings(), groups = Object.groupBy(rows, row => row.queue_release_date || '');
    const strip = el('div', { class: 'days', role: 'group', 'aria-label': 'Next two weeks' }, Array.from({ length: 14 }, (_, index) => {
      const value = today(index + 1), count = booked.get(value) || 0, fill = el('i');
      fill.style.height = Math.min(100, count / DAILY_FREE_LAUNCHES * 100) + '%';
      const at = new Date(value + 'T12:00:00Z');
      const node = el('button', { type: 'button', class: count >= DAILY_FREE_LAUNCHES ? 'is-full' : null, 'aria-label': `${day(value)}, ${count} of ${DAILY_FREE_LAUNCHES} spots taken`, onclick: () => list.querySelector(`[data-day="${value}"]`)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) },
        el('small', null, at.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })), el('b', null, String(at.getUTCDate())), el('span', { class: 'days-fill', 'aria-hidden': 'true' }, fill), el('small', null, count ? num(count) : 'Open'));
      return dropPlace(node, () => held, drop(value));
    }));
    const keys = Object.keys(groups).sort((a, b) => (a || '9').localeCompare(b || '9'));
    return [!state.find && strip, ...keys.map(value => {
      const items = groups[value], section = el('section', { class: 'day', data: { day: value } }, el('h2', null, value ? day(value) : 'No day yet', value && el('small', null, `${booked.get(value)} of ${DAILY_FREE_LAUNCHES} spots`)),
        items.map(row => productRow(row, { chosen, choose, drag })));
      return value > today() ? dropPlace(section, () => held, drop(value)) : section;
    })];
  }

  function bulk() {
    const rows = data.roster.filter(row => chosen.has(row.id));
    bar.classList.toggle('is-on', rows.length > 0);
    if (!rows.length) { bar.replaceChildren(); return; }
    const can = Object.keys(commands).filter(name => name !== 'ungift' && fits(name, rows));
    const room = matchMedia('(max-width: 899px)').matches ? 2 : 4;
    const run = name => async event => { await busy(event?.currentTarget, async () => { if (await runCommand(name, rows)) { chosen.clear(); draw(); } }); };
    refill(bar, el('b', null, `${num(rows.length)} chosen`), can.slice(0, room).map(name => act(commands[name].label, run(name), { bad: commands[name].bad })),
      can.length > room && act('More', event => menu(event.currentTarget, can.slice(room).map(name => ({ label: commands[name].label, bad: commands[name].bad, run: run(name) })))),
      !can.length && el('span', null, 'Nothing works on all of these at once'), act('Clear', () => { chosen.clear(); draw(); }));
  }

  function draw() {
    const wait = waiting('roster');
    if (wait) { list.replaceChildren(wait); return; }
    for (const id of chosen) if (!data.roster.some(row => row.id === id)) chosen.delete(id);
    tabs.redraw(counted(), state.view);
    sort.hidden = state.view === 'queued';
    const parts = state.find.split(/\s+/).filter(Boolean);
    const rows = data.roster.filter(row => (state.view === 'all' || row.status === state.view) && (!parts.length || parts.every(part => searchText(row).includes(part))));
    if (state.view === 'queued') rows.sort((a, b) => (a.queue_release_date || '9').localeCompare(b.queue_release_date || '9') || Date.parse(a.created_at) - Date.parse(b.created_at));
    else rows.sort(sorts[state.sort][1]);
    const shown = state.view === 'queued' ? rows : rows.slice(0, state.shown);
    visible = shown.map(row => row.id);
    const everywhere = parts.length ? data.roster.filter(row => parts.every(part => searchText(row).includes(part))).length : 0;
    refill(list, !rows.length ? empty(state.find ? 'No match here' : state.view === 'queued' ? 'The queue is empty' : `No ${views.find(([value]) => value === state.view)[1].toLowerCase()} products`, state.find ? '' : 'New ones show up here on their own.')
      : state.view === 'queued' ? queue(rows) : [shown.map(row => productRow(row, { chosen, choose })), rows.length > shown.length && act(`Show ${num(Math.min(60, rows.length - shown.length))} more`, () => { state.shown += 60; draw(); })],
    !rows.length && everywhere > 0 && act(`Look in everything, ${plural(everywhere, 'match', 'matches')}`, () => { state.view = 'all'; draw(); }));
    bulk();
  }
  draw();
  return watch(name => { if (name === 'roster' && !held) draw(); });
}
