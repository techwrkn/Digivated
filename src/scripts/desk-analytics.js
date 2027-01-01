import { launchCaption } from '../lib/launch-summary.mjs';
// The dashboard's Analytics: one product at a time. Its place, where its points came from, and one chart
// of what people did on its page. The daily numbers exist for directory launches (/api/maker-stats, 60 days
// in one request, so changing the period or the measure never waits).
import { api, BUCKETS, el, icon, number } from './v2-common.js';

import { glide } from './glide.js';
import { roll } from './text-motion.js';

const result = document.getElementById('analytics-result');
const picker = document.getElementById('analytics-picker');
const tab = document.getElementById('account-panel-analytics');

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
function standing(item) {
  const metric = (label, value, prefix = '') => value == null ? null :
    el('div', {}, el('dt', {}, label), el('dd', {}, prefix + number(value)));
  const sources = BUCKETS.filter(([key]) => Number(item[key]) > 0);
  const sum = sources.reduce((n, [key]) => n + Number(item[key]), 0);
  return el('section', { class: 'desk-standing' },
    el('dl', { class: 'desk-facts' }, metric('Lifetime clicks', item.outbound_clicks), metric('Upvotes', item.upvotes),
      metric('Current rank', item.rank, '#'), metric('Points today (UTC)', item.today_points)),
    item.total_points == null ? el('p', {class:'fl-status'}, 'Stats are unavailable right now') :
      el('details', { class:'point-mix' },
        el('summary', {}, 'Points in play', el('b', {}, number(item.total_points))),
        sum ? el('div', {class:'point-strip', 'aria-hidden':'true'}, sources.map(([key,,,tone]) =>
          el('span', {style:'flex:' + Number(item[key]) + ';background:var(--wall-' + tone + ')'}))) : null,
        el('dl', {}, sources.map(([key,label,,tone]) => el('div', {style:'--tone:var(--wall-' + tone + ')'},
          el('dt', {}, label), el('dd', {}, number(item[key])))))));
}

/* ---------- What people did ---------- */
function change(now, before, period) {
  if (!before) return now ? `Nothing in the ${period} days before.` : '';
  const percent = Math.round((now - before) / before * 100);
  return percent ? `${Math.abs(percent)}% ${percent > 0 ? 'up' : 'down'} on the ${period} days before.` : `Same as the ${period} days before.`;
}

function chart(data, floor = false) {
  const measures = floor ? [['visits','website clicks']] : MEASURES;
  const history = Array.isArray(data.history) ? data.history.slice() : Array.isArray(data.days) ? data.days : [];
  let period = Math.min(14, history.length || 14), measure = measures[0][0];
  const bars = el('div', { class: 'chart-bars', 'aria-hidden': 'true' }), axis = el('div', { class: 'chart-axis', 'aria-hidden': 'true' }, el('span'), el('span'));
  const says = el('p', { class: 'chart-says' }), sums = el('p', { class: 'desk-facts-line' }), table = el('table');
  const figures = el('div', { class: 'chart-measures', role: 'group', 'aria-label': 'Measure' }, measures.map(([key, label]) =>
    el('button', { type: 'button', 'data-measure': key, onclick: () => { measure = key; paint(); } }, el('b', {}, '0'), el('span', {}, label))));
  let shown = [];
  const rest = () => {
    const before = history.length >= period * 2 ? history.slice(-period * 2, -period) : null;
    const now = sum(shown, measure), label = measures.find(([key]) => key === measure)[1];
    says.replaceChildren(now ? el('b', {}, number(now) + ' ' + label) : el('b', {}, `No ${label} yet`), ` in the last ${period} days. `, before ? change(now, sum(before, measure), period) : '');
    for (const bar of bars.children) bar.classList.remove('is-on');
  };
  const read = event => {
    const box = bars.getBoundingClientRect(), index = Math.max(0, Math.min(shown.length - 1, Math.floor((event.clientX - box.left) / box.width * shown.length)));
    if (!shown[index]) return;
    [...bars.children].forEach((bar, at) => bar.classList.toggle('is-on', at === index));
    says.replaceChildren(el('b', {}, number(shown[index][measure]) + ' ' + measures.find(([key]) => key === measure)[1]), ' on ' + dayName(shown[index].date, true) + '.');
  };
  bars.addEventListener('pointermove', read);
  bars.addEventListener('pointerdown', read);
  bars.addEventListener('pointerleave', rest);
  function paint() {
    shown = history.slice(-period);
    const top = Math.max(1, ...shown.map(item => Number(item[measure]) || 0));
    for (const button of figures.children) {
      const key = button.dataset.measure, all = sum(shown, key);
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
      bars.children[index].style.setProperty('--h', value ? value / top : 0);
      bars.children[index].classList.toggle('is-best', index === best);
    });
    axis.firstChild.textContent = shown.length ? dayName(shown[0].date) : '';
    axis.lastChild.textContent = shown.length ? dayName(shown.at(-1).date) : '';
    sums.textContent = floor ? 'UTC days including today. Repeat clicks count.' : 'Directory activity only';
    table.replaceChildren(el('caption', {}, `Each day, last ${period} days`), el('tr', {}, el('th', {}, 'Day'), measures.map(([, label]) => el('th', {}, label))),
      ...shown.map(item => el('tr', {}, el('th', {}, dayName(item.date, true)), measures.map(([key]) => el('td', {}, number(item[key]))))));
    rest();
  }
  const periods = history.length >= 30 ? words([[7, '7 days'], [14, '14 days'], [30, '30 days']], period, 'Period', value => { period = value; paint(); }) : null;
  const node = el('section', { class: 'desk-chart', 'aria-label': 'What people did' }, el('header', {}, el('h3', {}, floor ? 'Website clicks' : 'Directory activity'), periods), floor ? null : figures, el('div', { class: 'chart-plot' }, says, bars, axis, sums), el('div', { class: 'wall-sr' }, table));
  node.updateHistory = next => {
    history.splice(0, history.length, ...next);
    paint();
  };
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
  return el('details', { class: 'desk-share' }, el('summary', {}, 'Share product'), el('p', {}, item.listing ? 'Each new person who comes through your link adds 1 point.' : 'Your launch page takes comments and upvotes.'),
    el('div', { class: 'desk-actions' }, copy('Copy your link', () => link),
      post('https://x.com/intent/post?text=' + encodeURIComponent(launchCaption({...item, description:item.project?.description || item.description}, true)) + '&url=' + encodeURIComponent(link), 'Post on X'),
      post('https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(link), 'Share on LinkedIn')));
}

export function productAddress(value) {
  try {
    const url = new URL(value);
    return url.host.replace(/^www\./, '') + url.pathname.replace(/\/+$/, '') + url.search;
  } catch { return ''; }
}

let timer, request;
function stop() {
  clearTimeout(timer);
  request?.abort();
  drawn = '';
}

function draw() {
  if (!session || tab.hidden || document.hidden || !products.length) return;
  const item = products.find(one => one.key === chosen) || products[0];
  const mark = JSON.stringify([item.key, item.name, item.logo, item.project?.id, session?.user?.id]);
  if (mark === drawn) return;
  stop();
  drawn = mark;
  const deep = el('div', { class: 'desk-deep' });
  const daily = el('div', { class:'daily-report' });
  const status = el('span', {}, 'Updating…');
  const button = el('button', {type:'button', class:'wall-text-btn', onclick:() => refresh()}, 'Refresh');
  const summary = el('div', {class:'live-summary'}, item.listing ? standing(item.listing) : null);
  result.replaceChildren(el('article', { class: 'desk-report' },
    el('header', {}, icon(item.name, item.logo), el('h3', {}, item.page ? el('a', { href: item.page }, item.name) : item.name)),
    el('div', {class:'report-sync'}, status, button), summary, daily, deep, share(item)));
  let lastScore, lastDays, lastProject;
  async function refresh() {
    clearTimeout(timer);
    if (drawn !== mark || document.hidden || tab.hidden || button.disabled) return;
    button.disabled = true;
    const controller = new AbortController();
    request = controller;
    const options = {auth:true, signal:AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])};
    const [floor, directory] = await Promise.allSettled([
      item.listing?.history ? item.listing : item.listing ? api('/api/wall?view=analytics&id=' + encodeURIComponent(item.listing.id), options) : null,
      item.project ? api('/api/maker-stats?range=30&id=' + encodeURIComponent(item.project.id), options) : null,
    ]);
    if (controller.signal.aborted || drawn !== mark) return;
    button.disabled = false;
    const failures = [];
    if (item.listing) {
      const data = floor.value;
      if (data?.id === item.listing.id && Array.isArray(data.history) && data.history.length === 60 && data.total_points != null) {
        const {history, ...score} = data;
        if (lastScore !== JSON.stringify(score)) {
          const expanded = summary.querySelector('details')?.open;
          const focused = summary.contains(document.activeElement);
          summary.replaceChildren(standing(score));
          if (expanded) summary.querySelector('details').open = true;
          if (focused) summary.querySelector('summary').focus({preventScroll:true});
          lastScore = JSON.stringify(score);
          Object.assign(item.listing, score);
          const label = picker.querySelector('[aria-pressed=true] small');
          if (label) label.textContent = '#' + number(score.rank);
        }
        if (lastDays !== JSON.stringify(history)) {
          if (daily.firstChild) daily.firstChild.updateHistory(history);
          else daily.append(chart(data, true));
          lastDays = JSON.stringify(history);
        }
      } else failures.push('Product');
    }
    if (item.project) {
      const data = directory.value;
      if (!Array.isArray(data?.history)) failures.push('Directory');
      else if (lastProject !== JSON.stringify(data)) {
        if (deep.firstChild) deep.firstChild.updateHistory(data.history);
        else deep.append(chart(data));
        while (deep.children.length > 1) deep.lastChild.remove();
        deep.append(...[week(data), comments(data,item.project.pageUrl), award(data,item.project.id)].filter(Boolean));
        lastProject = JSON.stringify(data);
      }
    }
    status.textContent = failures.length ? failures.join(' and ') + ' update failed, retrying' :
      'Updated ' + new Date().toLocaleTimeString();
    timer = setTimeout(refresh, failures.length ? 15000 : 5000);
  }
  void refresh();
}

document.addEventListener('visibilitychange', () => document.hidden ? stop() : draw());
window.addEventListener('pagehide', stop);
window.addEventListener('pageshow', draw);
window.addEventListener('online', () => { stop(); draw(); });

function pick(key) {
  chosen = key;
  for (const button of picker.children) button.setAttribute('aria-pressed', String(button.dataset.product === key));
  draw();
  picker.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
/** Overview and Analytics stay on the same product. */
export const pickProduct = key => { if (products.some(item => item.key === key)) pick(key); else chosen = key; };

export function renderAnalytics({ listings, projects, session: current, failed }) {
  if (session?.user?.id !== current?.user?.id) {
    stop();
  }
  session = current;
  const live = listings.filter(item => item.status === 'active');
  products = live.map(item => ({ key: item.id, name: item.name, logo: item.logo_url, page: '/p/' + item.slug, host: productAddress(item.url), listing: item }));
  for (const item of projects.filter(one => one.live)) {
    const matches = products.filter(one => one.listing && one.host && one.host === productAddress(item.url));
    const match = matches.length === 1 && !matches[0].project ? matches[0] : null;
    if (match) match.project = item;
    else products.push({ key: item.id, name: item.name, logo: item.image, page: item.pageUrl, host: productAddress(item.url), project: item });
  }
  if (!products.some(item => item.key === chosen)) chosen = products[0]?.key || '';
  picker.hidden = products.length < 2;
  picker.replaceChildren(...products.map(item => el('button', { type: 'button', 'data-product': item.key, 'aria-pressed': String(item.key === chosen), onclick: () => pick(item.key) },
    icon(item.name, item.logo), el('span', {}, el('b', {}, item.name), el('small', {}, item.listing?.rank ? '#' + number(item.listing.rank) : 'Live')))));
  if (!products.length) {
    stop();
    result.replaceChildren(failed ? el('p', { class: 'fl-status' }, 'Your numbers could not be loaded. Try loading your projects again from Overview.')
      : el('div', { class: 'desk-empty' }, el('p', {}, 'Your numbers appear here once a product is live.'), el('a', { class: 'button primary', href: '/submit' }, 'Submit a product')));
  } else draw();
}
document.addEventListener('dg:account-tab', event => { if (event.detail === 'analytics') draw(); else stop(); });
