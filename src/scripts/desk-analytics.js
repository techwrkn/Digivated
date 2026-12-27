import { launchCaption } from '../lib/launch-summary.mjs';
// The dashboard's Analytics: one product at a time. Its place, where its points came from, and one chart
// of what people did on its page. The daily numbers exist for directory launches (/api/maker-stats, 60 days
// in one request, so changing the period or the measure never waits).
import { BUCKETS, domain, el, icon, number } from './v2-common.js';
import { FLAME, ROCKET } from '../lib/brand.mjs';
import { glide } from './glide.js';
import { roll } from './text-motion.js';

const result = document.getElementById('analytics-result');
const picker = document.getElementById('analytics-picker');
const tab = document.getElementById('account-panel-analytics');
const stats = new Map();
glide(picker);
let products = [], chosen = '', session = null, drawn = '';

const MEASURES = [['views', 'page opens'], ['visits', 'visits to your site'], ['upvotes', 'upvotes'], ['comments', 'comments']];
const sum = (days, key) => days.reduce((all, item) => all + (Number(item[key]) || 0), 0);
const dayName = (date, long) => new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: long ? 'long' : undefined, month: 'short', day: 'numeric', timeZone: 'UTC' });
const weekName = date => new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function words(options, value, label, pick) {
  const group = el('div', { class: 'wall-seg', role: 'group', 'aria-label': label });
  group.append(...options.map(([key, text, spoken]) => el('button', { type: 'button', 'aria-pressed': String(key === value), 'aria-label': spoken, onclick: event => {
    for (const button of group.children) button.setAttribute('aria-pressed', String(button === event.currentTarget));
    pick(key);
  } }, text)));
  glide(group);
  return group;
}

function copy(label, text) {
  const button = el('button', { type: 'button', class: 'button' }, label);
  button.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text()); roll(button, 'Copied'); } catch { roll(button, 'Could not copy'); }
    setTimeout(() => roll(button, label), 1800);
  });
  return button;
}

/* ---------- Place and points ---------- */
const NS = 'http://www.w3.org/2000/svg';
const draws = (tag, attrs, ...children) => { const node = document.createElementNS(NS, tag); for (const key in attrs) node.setAttribute(key, attrs[key]); node.append(...children); return node; };

/** The product page's D, filled with this product's points. One layer per source, biggest total at the floor. */
function tank(item) {
  const parts = BUCKETS.map(([key, , , tone]) => [Math.max(0, Number(item[key]) || 0), tone]).filter(([points]) => points);
  const all = parts.reduce((points, [value]) => points + value, 0) || 1;
  let filled = 0;
  const layers = parts.map(([points, tone]) => {
    const top = filled / all * 98;
    filled += points;
    return draws('rect', { x: 0, y: top, width: 100, height: points / all * 98 + 1, style: `fill:var(--wall-${tone})` });
  });
  return el('div', { class: 'desk-tank', 'aria-hidden': 'true' }, draws('svg', { viewBox: '0 0 100 171.4', focusable: 'false' },
    draws('defs', {}, draws('clipPath', { id: 'desk-hull' }, draws('path', { d: ROCKET, 'clip-rule': 'evenodd' }))),
    draws('path', { d: FLAME, class: 'flyer-flame' }),
    draws('g', { 'clip-path': 'url(#desk-hull)' }, draws('rect', { width: 100, height: 98, class: 'fuel-empty' }), draws('g', { class: 'desk-tank-fuel' }, ...layers)),
    draws('circle', { cx: 50, cy: 46.4, r: 7.4, class: 'fuel-eye' })));
}

function standing(item) {
  const fact = (value, label) => el('div', {}, el('dt', {}, label), el('dd', {}, value));
  return el('section', { class: 'desk-standing' },
    el('dl', { class: 'desk-facts' }, item.rank ? fact('#' + number(item.rank), 'on The Floor') : null,
      fact(number(item.today_points), 'points today'), fact(number(item.outbound_clicks), 'clicks to your site'), fact(number(item.upvotes), 'upvotes')),
    el('div', { class: 'desk-points' }, tank(item),
      el('div', {}, el('h3', {}, 'Where your points came from'), el('p', { class: 'desk-total' }, el('b', {}, number(item.total_points)), ' points in play'),
        el('dl', { class: 'desk-sources' }, BUCKETS.map(([key, label, hint, tone]) => el('div', { style: `--tone:var(--wall-${tone})`, class: Number(item[key]) > 0 ? '' : 'is-empty' },
          el('dt', {}, label, el('small', {}, hint)), el('dd', {}, number(item[key]))))))));
}

/* ---------- What people did ---------- */
function change(now, before, period) {
  if (!before) return now ? `Nothing in the ${period} days before.` : '';
  const percent = Math.round((now - before) / before * 100);
  return percent ? `${Math.abs(percent)}% ${percent > 0 ? 'up' : 'down'} on the ${period} days before.` : `Same as the ${period} days before.`;
}

function chart(data) {
  const history = Array.isArray(data.history) ? data.history : Array.isArray(data.days) ? data.days : [];
  let period = Math.min(14, history.length || 14), measure = 'views';
  const bars = el('div', { class: 'chart-bars', 'aria-hidden': 'true' }), axis = el('div', { class: 'chart-axis', 'aria-hidden': 'true' }, el('span'), el('span'));
  const says = el('p', { class: 'chart-says' }), sums = el('p', { class: 'desk-facts-line' }), table = el('table');
  const figures = el('div', { class: 'chart-measures', role: 'group', 'aria-label': 'Measure' }, MEASURES.map(([key, label]) =>
    el('button', { type: 'button', 'data-measure': key, onclick: () => { measure = key; paint(); } }, el('b', {}, '0'), el('span', {}, label))));
  let shown = [];
  const rest = () => {
    const before = history.length >= period * 2 ? history.slice(-period * 2, -period) : null;
    const now = sum(shown, measure), label = MEASURES.find(([key]) => key === measure)[1];
    says.replaceChildren(now ? el('b', {}, number(now) + ' ' + label) : el('b', {}, `No ${label} yet`), ` in the last ${period} days. `, before ? change(now, sum(before, measure), period) : '');
    for (const bar of bars.children) bar.classList.remove('is-on');
  };
  const read = event => {
    const box = bars.getBoundingClientRect(), index = Math.max(0, Math.min(shown.length - 1, Math.floor((event.clientX - box.left) / box.width * shown.length)));
    if (!shown[index]) return;
    [...bars.children].forEach((bar, at) => bar.classList.toggle('is-on', at === index));
    says.replaceChildren(el('b', {}, number(shown[index][measure]) + ' ' + MEASURES.find(([key]) => key === measure)[1]), ' on ' + dayName(shown[index].date, true) + '.');
  };
  bars.addEventListener('pointermove', read);
  bars.addEventListener('pointerdown', read);
  bars.addEventListener('pointerleave', rest);
  function paint() {
    shown = history.slice(-period);
    const top = Math.max(1, ...shown.map(item => Number(item[measure]) || 0));
    for (const button of figures.children) {
      const key = button.dataset.measure, all = Math.max(Number(data.allTime?.[key]) || 0, Number(data.totals?.[key]) || 0, sum(shown, key));
      button.setAttribute('aria-pressed', String(key === measure));
      button.firstChild.textContent = number(all);
    }
    // Bars that stay on screen grow from where they were.
    while (bars.childElementCount > shown.length) bars.firstChild.remove();
    while (bars.childElementCount < shown.length) bars.prepend(el('i', { style: '--h:0' }));
    void bars.offsetHeight;
    // Your best day is the solid one, so there is something to read before you point at anything.
    const best = shown.findLastIndex(item => (Number(item[measure]) || 0) === top);
    shown.forEach((item, index) => {
      const value = Number(item[measure]) || 0;
      bars.children[index].style.setProperty('--h', value ? Math.max(.04, value / top) : 0);
      bars.children[index].classList.toggle('is-best', index === best);
    });
    axis.firstChild.textContent = shown.length ? dayName(shown[0].date) : '';
    axis.lastChild.textContent = shown.length ? dayName(shown.at(-1).date) : '';
    const opened = sum(shown, 'views'), clicked = sum(shown, 'visits'), peak = shown.reduce((best, item) => (Number(item.views) || 0) > (Number(best?.views) || 0) ? item : best, null);
    sums.textContent = [opened ? `${Math.round(clicked / opened * 100)}% of page opens led to your site.` : '', peak ? `Your busiest day was ${dayName(peak.date, true)}, with ${number(peak.views)} opens.` : ''].filter(Boolean).join(' ');
    table.replaceChildren(el('caption', {}, `Each day, last ${period} days`), el('tr', {}, el('th', {}, 'Day'), MEASURES.map(([, label]) => el('th', {}, label))),
      ...shown.map(item => el('tr', {}, el('th', {}, dayName(item.date, true)), MEASURES.map(([key]) => el('td', {}, number(item[key]))))));
    rest();
  }
  const periods = history.length >= 30 ? words([[7, '7 days'], [14, '14 days'], [30, '30 days']], period, 'Period', value => { period = value; paint(); }) : null;
  const node = el('section', { class: 'desk-chart', 'aria-label': 'What people did' }, el('header', {}, el('h3', {}, 'What people did'), periods), figures, el('div', { class: 'chart-plot' }, says, bars, axis, sums), el('div', { class: 'wall-sr' }, table));
  paint();
  return node;
}

function week(data) {
  const lines = [];
  if (data.week?.fresh) lines.push(el('p', {}, `A new week just started. Your place shows ${new Date(data.week.endsAt).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}.`));
  else if (data.week) lines.push(el('p', {}, el('b', {}, `#${data.week.rank} of ${data.week.of} launches this week.`), ` Launch score ${data.week.score}. `, el('a', { href: '/winners#how-ranking-works' }, 'How ranking works')));
  const places = (data.places || []).map(place => el('li', {}, el('b', {}, '#' + place.rank), el('span', {}, 'Launch of the week', el('small', {}, weekName(place.week)))));
  if (!lines.length && !places.length) return null;
  return el('section', { class: 'desk-week' }, el('h3', {}, 'Launch week'), lines, places.length ? el('ul', { class: 'desk-places' }, places) : null);
}

const comments = (data, page) => data.comments?.length ? el('section', { class: 'desk-comments' }, el('h3', {}, 'Latest comments'),
  el('ul', {}, data.comments.map(comment => el('li', {}, el('b', {}, comment.name), el('small', {}, comment.date ? weekName(comment.date) : ''), el('p', {}, comment.body)))),
  page ? el('a', { class: 'button', href: page + '#feedback' }, 'Reply on your page') : null) : null;

function award(data, id) {
  if (!data.award) return null;
  let theme = 'dark';
  const image = el('img', { width: 250, height: 54, alt: `#${data.award.rank} launch of the week badge` }), code = el('code');
  const show = () => { image.src = `/badge/${encodeURIComponent(id)}?theme=${theme}&award=week`; code.textContent = data.award.snippets[theme]; };
  show();
  return el('section', { class: 'desk-award' }, el('h3', {}, 'Show your place on your site'), el('div', { class: 'desk-award-stage' }, image),
    words([['dark', 'Dark'], ['light', 'Light'], ['terminal', 'Terminal']], theme, 'Badge style', value => { theme = value; show(); }), el('pre', {}, code), copy('Copy badge code', () => data.award.snippets[theme]));
}

function share(item) {
  const link = item.listing ? location.origin + '/api/ref/' + item.listing.slug : item.project?.pageUrl ? new URL(item.project.pageUrl, location.origin).href : '';
  if (!link) return null;
  const post = (href, text) => el('a', { class: 'button', href, target: '_blank', rel: 'noopener noreferrer' }, text);
  return el('section', { class: 'desk-share' }, el('h3', {}, 'Bring people in'), el('p', {}, item.listing ? 'Each new person who comes through your link adds 1 point.' : 'Your launch page takes comments and upvotes.'),
    el('div', { class: 'desk-actions' }, copy('Copy your link', () => link),
      post('https://x.com/intent/post?text=' + encodeURIComponent(launchCaption({...item, description:item.project?.description || item.description}, true)) + '&url=' + encodeURIComponent(link), 'Post on X'),
      post('https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(link), 'Share on LinkedIn')));
}

function loadStats(id) {
  if (!stats.has(id)) stats.set(id, fetch('/api/maker-stats?range=30&id=' + encodeURIComponent(id), { headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store', signal: AbortSignal.timeout(20000) })
    .then(async response => { const data = await response.json().catch(() => ({})); if (!response.ok) throw Error(data.error || 'These numbers are unavailable right now.'); return data; })
    .catch(error => { stats.delete(id); throw error; }));
  return stats.get(id);
}

function draw() {
  if (tab.hidden || !products.length) return;
  const item = products.find(one => one.key === chosen) || products[0];
  // Nothing is redrawn while its numbers are the same.
  const mark = JSON.stringify([item.key, item.listing, item.project?.id]);
  if (mark === drawn) return;
  drawn = mark;
  const deep = el('div', { class: 'desk-deep' });
  result.replaceChildren(el('article', { class: 'desk-report' },
    el('header', {}, icon(item.name, item.logo), el('h3', {}, item.page ? el('a', { href: item.page }, item.name) : item.name)),
    item.listing ? standing(item.listing) : null, deep, share(item)));
  if (!item.project) return;
  deep.append(el('p', { class: 'fl-status', role: 'status' }, 'Loading the daily numbers…'));
  loadStats(item.project.id).then(data => deep.replaceChildren(...[chart(data), week(data), comments(data, item.project.pageUrl), award(data, item.project.id)].filter(Boolean)),
    error => { drawn = ''; deep.replaceChildren(el('p', { class: 'fl-status', role: 'status' }, error.message)); });
}

function pick(key) {
  chosen = key;
  for (const button of picker.children) button.setAttribute('aria-pressed', String(button.dataset.product === key));
  draw();
}
/** Overview and Analytics stay on the same product. */
export const pickProduct = key => { if (products.some(item => item.key === key)) pick(key); else chosen = key; };

export function renderAnalytics({ listings, projects, session: current, failed }) {
  session = current;
  const live = listings.filter(item => item.status === 'active');
  products = live.map(item => ({ key: item.id, name: item.name, logo: item.logo_url, page: '/p/' + item.slug, host: domain(item.url), listing: item }));
  for (const item of projects.filter(one => one.live)) {
    const match = products.find(one => one.host && one.host === domain(item.url) && !one.project);
    if (match) match.project = item;
    else products.push({ key: item.id, name: item.name, logo: item.image, page: item.pageUrl, host: domain(item.url), project: item });
  }
  if (!products.some(item => item.key === chosen)) chosen = products[0]?.key || '';
  picker.hidden = products.length < 2;
  picker.replaceChildren(...products.map(item => el('button', { type: 'button', 'data-product': item.key, 'aria-pressed': String(item.key === chosen), onclick: () => pick(item.key) },
    icon(item.name, item.logo), el('span', {}, el('b', {}, item.name), el('small', {}, item.listing?.rank ? '#' + number(item.listing.rank) : 'Live')))));
  if (!products.length) {
    drawn = '';
    result.replaceChildren(failed ? el('p', { class: 'fl-status' }, 'Your numbers could not be loaded. Try loading your projects again from Overview.')
      : el('div', { class: 'desk-empty' }, el('p', {}, 'Your numbers appear here once a product is live.'), el('a', { class: 'button primary', href: '/submit' }, 'Submit a product')));
  } else draw();
}
document.addEventListener('dg:account-tab', event => { if (event.detail === 'analytics') draw(); });
