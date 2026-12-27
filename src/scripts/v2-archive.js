// The Daily Archive: pick a day, watch it finish again.
import { api, el, icon, number, money } from './v2-common.js';

const $ = name => document.querySelector(`[data-archive-${name}]`);
const [date, days, status, results, title] = [document.querySelector('#archive-date'), $('days'), $('status'), $('results'), $('title')];
const fromPath = () => location.pathname.match(/^\/daily\/(\d{4}-\d{2}-\d{2})\/?$/)?.[1] || new URLSearchParams(location.search).get('date') || '';
const say = (day, options) => new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
const kept = new Map();
const snapshots = async day => {
  if (!kept.has(day)) kept.set(day, await api('/api/wall?view=archive' + (day ? '&date=' + encodeURIComponent(day) : '')));
  return kept.get(day);
};
let current = fromPath(), turn = 0;

date.max = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
document.querySelector('[data-archive-form]').addEventListener('submit', event => { event.preventDefault(); go(date.value); });
date.addEventListener('change', () => go(date.value));
addEventListener('popstate', () => { current = fromPath(); void render(); });

function go(day) {
  // Recent-day links work independently of the required jump field.
  if (!day || day > date.max) return;
  date.value = day;
  if (day === current && results.childElementCount) return;
  current = day;
  history.pushState(null, '', '/daily/' + day);
  void render();
}

function showDays(dates, chosen) {
  if (!days.childElementCount) days.replaceChildren(...dates.map(({ snapshot_date: day }) => el('a', { href: '/daily/' + day, 'data-day': day, 'aria-label': say(day, { dateStyle: 'full' }),
    onclick: event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return; event.preventDefault(); go(day); } },
    el('span', {}, say(day, { weekday: 'short' })), el('b', {}, say(day, { day: 'numeric' })), el('span', {}, say(day, { month: 'short' })))));
  for (const link of days.children) {
    if (link.dataset.day !== chosen) { link.removeAttribute('aria-current'); continue; }
    link.setAttribute('aria-current', 'date');
    days.scrollTo({ left: link.offsetLeft - days.clientWidth / 2 + link.offsetWidth / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
}

// The winner's bar is the logo itself: a flame behind a D that looks where it is going.
const HEAD = '<svg class="race-head" viewBox="0 0 29.5 26" aria-hidden="true"><path d="M2.6 0h13.9a13 13 0 0 1 0 26H2.6A2.6 2.6 0 0 1 0 23.4V2.6A2.6 2.6 0 0 1 2.6 0Z"/><circle class="race-eye" cx="15.6" cy="13" r="5.4"/><circle class="race-pupil" cx="17.8" cy="13" r="2.5"/></svg>';

function lane(item, index, top) {
  const track = el('span', { class: 'race-track', 'aria-hidden': 'true' });
  track.innerHTML = '<i></i>' + (index ? '' : HEAD);
  return el('li', { class: 'wall-archive-row', style: '--share:' + Math.max(.02, (Number(item.points) || 0) / top).toFixed(3) + ';--i:' + Math.min(index, 14) },
    el('span', { class: 'race-place' }, String(index + 1)),
    item.logo_url ? icon(item.name, item.logo_url) : null,
    el('a', { href: '/p/' + item.slug }, item.name), el('strong', {}, number(item.points) + (Number(item.points) === 1 ? ' pt' : ' pts')), track);
}

function showSnapshot({ snapshot_date: day, total_spent_cents: spent, total_clicks: clicks, rankings }) {
  const [first, second] = rankings, lead = first && second ? Number(first.points) - Number(second.points) : 0;
  title.hidden = !first;
  if (first) title.replaceChildren(el('a', { href: '/p/' + first.slug }, first.name), !second ? ' had the day to itself' : lead > 0 ? ' won the day' : ' won on the earlier listing');
  status.replaceChildren(el('b', {}, say(day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })), ' ',
    [lead > 0 && `${number(lead)} ${lead === 1 ? 'point' : 'points'} clear of ${second.name}.`, `${money(spent)} spent, ${number(clicks)} ${Number(clicks) === 1 ? 'visit' : 'visits'}.`].filter(Boolean).join(' '));
  const top = Math.max(1, ...rankings.map(item => Number(item.points) || 0));
  results.replaceChildren(...(rankings.length ? [el('ol', { class: 'race-lanes' }, rankings.map((item, index) => lane(item, index, top)))]
    : [
      el('p', { class: 'wall-note' }, `No products earned points on ${day} UTC, so this finished day has no ranked products to list. That is the complete frozen result for the date, not a missing page. Points on The Floor come from upvotes, referred visitors, verified reviews, discovery activity, an optional verified badge, or points bought in the open. A day with no point activity therefore closes with an empty board.`),
      el('p', { class: 'wall-note' }, 'Use the ', el('a', { href: '/daily' }, 'Daily Archive'), ' to compare nearby finished days, browse the ', el('a', { href: '/directory' }, 'product directory'), ' for live listings, read ', el('a', { href: '/how-the-floor-works' }, 'how The Floor works'), ', or see ', el('a', { href: '/' }, 'today’s leaderboard'), ' while it is still open.'),
    ]));
}

async function render() {
  const mine = ++turn, chosen = current;
  date.value = chosen;
  if (days.childElementCount) showDays([], chosen || days.firstElementChild.dataset.day);
  title.hidden = true;
  results.replaceChildren();
  status.textContent = 'Loading standings…';
  results.setAttribute('aria-busy', 'true');
  try {
    const [list, picked] = await Promise.all([snapshots('').catch(error => { if (!chosen) throw error; return { dates: [] }; }), chosen ? snapshots(chosen) : null]);
    // /daily opens on the newest finished day, so there is always a board to look at.
    const newest = list.dates[0]?.snapshot_date;
    const { snapshot } = picked || (newest ? await snapshots(newest) : {});
    if (mine !== turn) return;
    date.value = chosen || newest || '';
    showDays(list.dates, chosen || newest);
    if (snapshot) { showSnapshot(snapshot); return; }
    title.hidden = true;
    results.replaceChildren();
    status.textContent = chosen ? `No snapshot was recorded for ${say(chosen, { month: 'long', day: 'numeric', year: 'numeric' })}. Pick another day.` : 'The first snapshot will appear after the next UTC reset.';
  } catch (error) {
    if (mine !== turn) return;
    status.textContent = error.status === 503 ? 'Daily snapshots appear here after each midnight UTC reset.' : error.message;
  } finally { if (mine === turn) results.removeAttribute('aria-busy'); }
}
void render();
