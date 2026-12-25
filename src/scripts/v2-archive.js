import { api, el, icon, number, money } from './v2-common.js';

const date = document.querySelector('#archive-date');
const days = document.querySelector('[data-archive-days]');
const status = document.querySelector('[data-archive-status]');
const results = document.querySelector('[data-archive-results]');
const pathDate = location.pathname.match(/^\/daily\/(\d{4}-\d{2}-\d{2})\/?$/)?.[1];
const chosen = pathDate || new URLSearchParams(location.search).get('date');
const say = (day, options) => new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
const snapshots = day => api('/api/wall?view=archive' + (day ? '&date=' + encodeURIComponent(day) : ''));

date.max = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
if (chosen) date.value = chosen;
document.querySelector('[data-archive-form]').addEventListener('submit', event => { event.preventDefault(); open(date.value); });
date.addEventListener('change', () => open(date.value));
function open(day) { if (day && date.checkValidity() && day !== chosen) location.assign('/daily/' + day); }

function showDays(dates, current) {
  days.replaceChildren(...dates.map(({ snapshot_date: day }) => el('a', { class: 'wall-day', href: '/daily/' + day, 'aria-current': day === current ? 'date' : undefined, 'aria-label': say(day, { dateStyle: 'full' }) },
    el('span', {}, say(day, { weekday: 'short' })), el('b', {}, say(day, { day: 'numeric' })), el('span', {}, say(day, { month: 'short' })))));
  const here = days.querySelector('[aria-current]');
  if (here) days.scrollLeft = here.offsetLeft - days.offsetLeft - days.clientWidth / 2 + here.offsetWidth / 2;
}

function showSnapshot({ snapshot_date: day, total_spent_cents: spent, total_clicks: clicks, rankings }) {
  status.replaceChildren(el('b', {}, say(day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })), ' · ' + money(spent) + ' spent · ' + number(clicks) + ' visits');
  const top = Math.max(1, ...rankings.map(item => Number(item.points) || 0));
  results.replaceChildren(rankings.length ? el('ol', { class: 'wall-list wall-standings' }, rankings.map((item, index) =>
    el('li', { class: 'wall-archive-row', style: '--share:' + Math.round((Number(item.points) || 0) / top * 100) + '%;--i:' + Math.min(index, 14) },
      el('span', { class: 'wall-rank' + (index === 0 ? ' is-lead' : index < 3 ? ' is-podium' : '') }, String(index + 1)),
      item.logo_url ? icon(item.name, item.logo_url) : null,
      el('a', { href: '/p/' + item.slug }, item.name), el('strong', {}, number(item.points) + ' pts'))))
    : el('p', { class: 'wall-note' }, 'No products earned points on this date.'));
}

async function render() {
  try {
    const [list, picked] = await Promise.all([snapshots().catch(error => { if (!chosen) throw error; return { dates: [] }; }), chosen ? snapshots(chosen) : null]);
    // /daily opens on the newest finished day, so there is always a board to look at.
    const newest = list.dates[0]?.snapshot_date;
    showDays(list.dates, chosen || newest);
    const { snapshot } = picked || (newest ? await snapshots(newest) : {});
    if (snapshot) showSnapshot(snapshot);
    else status.textContent = chosen ? 'No snapshot was recorded for ' + chosen + '. Pick another day.' : 'The first snapshot will appear after the next UTC reset.';
  } catch (error) {
    status.textContent = error.status === 503 ? 'Daily snapshots appear here after each midnight UTC reset.' : error.message;
  }
}
void render();
