import { api, el, icon, number, money } from './v2-common.js';
import { cardIconMarkup } from '../lib/card-icons.mjs';

const $ = name => document.querySelector(`[data-archive-${name}]`);
const date = document.querySelector('#archive-date');
const days = $('days'), status = $('status'), results = $('results'), info = $('info');
const trigger = info.querySelector('button'), tip = info.querySelector('[role=tooltip]');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const fromPath = () => location.pathname.match(/^\/daily\/(\d{4}-\d{2}-\d{2})\/?$/)?.[1] || new URLSearchParams(location.search).get('date') || '';
const say = (day, options) => new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
const kept = new Map();
const snapshots = async day => {
  if (!kept.has(day)) kept.set(day, await api('/api/wall?view=archive' + (day ? '&date=' + encodeURIComponent(day) : '')));
  return kept.get(day);
};
let current = fromPath(), turn = 0;

// Dated pages have a server-rendered date heading until the picker takes over.
document.querySelector('[data-archive] h1').textContent = 'Daily Archive';
date.max = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
$('form').addEventListener('submit', event => { event.preventDefault(); go(date.value); });
function nativePicker() {
  date.tabIndex = 0;
  $('picker').hidden = true;
  date.classList.add('native');
}
if (!date.showPicker) nativePicker();
$('picker').onclick = () => {
  try { date.showPicker(); } catch { nativePicker(); date.focus(); }
};
date.addEventListener('change', () => {
  if (date.value && date.validity.valid) go(date.value);
  else selectDate(current || days.firstElementChild?.dataset.day);
});
addEventListener('popstate', () => { current = fromPath(); void render(); });

function toggleTip(open) {
  tip.hidden = !open;
  trigger.setAttribute('aria-expanded', String(open));
}
trigger.onclick = event => toggleTip(event.pointerType === 'mouse' || tip.hidden);
trigger.onfocus = () => { if (trigger.matches(':focus-visible')) toggleTip(true); };
info.onpointerenter = event => { if (event.pointerType === 'mouse') toggleTip(true); };
info.onpointerleave = event => { if (event.pointerType === 'mouse') toggleTip(false); };
document.addEventListener('pointerdown', event => { if (!info.contains(event.target)) toggleTip(false); });
trigger.onblur = () => toggleTip(false);
document.addEventListener('keydown', event => { if (event.key === 'Escape') toggleTip(false); });

function go(day) {
  if (!day || day > date.max || day === current && results.childElementCount) return;
  current = day;
  history.pushState(null, '', '/daily/' + day);
  void render();
}

function updateArrows() {
  $('newer').disabled = days.scrollLeft <= 1;
  $('older').disabled = days.scrollLeft + days.clientWidth >= days.scrollWidth - 1;
}
const behavior = () => reduced.matches ? 'instant' : 'smooth';
days.onscroll = updateArrows;
new ResizeObserver(updateArrows).observe(days);
$('newer').onclick = () => days.scrollBy({ left: -days.clientWidth, behavior: behavior() });
$('older').onclick = () => days.scrollBy({ left: days.clientWidth, behavior: behavior() });

function showDays(dates, chosen) {
  if (!days.childElementCount) days.replaceChildren(...dates.map(({ snapshot_date: day }) => el('a', {
    href: '/daily/' + day, 'data-day': day, 'aria-label': say(day, { dateStyle: 'full' }),
    onclick: event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
      event.preventDefault();
      go(day);
    },
  }, el('span', {}, say(day, { weekday: 'short' })), el('b', {}, say(day, { month: 'short', day: 'numeric' })))));
  const previous = days.querySelector('[aria-current]');
  previous?.removeAttribute('aria-current');
  const link = [...days.children].find(node => node.dataset.day === chosen);
  if (link) {
    link.setAttribute('aria-current', 'date');
    if (previous && previous !== link && !reduced.matches) {
      link.animate([{ transform: `translateX(${previous.offsetLeft - link.offsetLeft}px)` }, { transform: 'none' }],
        { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)', pseudoElement: '::after' });
    }
    if (link.offsetLeft < days.scrollLeft || link.offsetLeft + link.offsetWidth > days.scrollLeft + days.clientWidth) {
      days.scrollTo({ left: link.offsetLeft - (days.clientWidth - link.offsetWidth) / 2, behavior: behavior() });
    }
  }
  updateArrows();
}

const visits = n => number(n) + (Number(n) === 1 ? ' visit' : ' visits');
function lane(item, index, top) {
  const link = el('a', { href: '/p/' + item.slug }, icon(item.name, item.logo_url), el('span', {}, item.name));
  const score = el('strong', {}, number(item.points), el('small', {}, Number(item.points) === 1 ? ' pt' : ' pts'));
  const row = el('li', { class: 'wall-archive-row', style: '--share:' + Math.max(.02, (Number(item.points) || 0) / top).toFixed(3) + ';--i:' + index % 10 },
    el('span', { class: 'race-place' }, String(index + 1)), link,
    el('span', { class: 'race-track', 'aria-hidden': 'true' }, el('i')), score);
  if (item.tagline || item.clicks != null) {
    const id = 'race-detail-' + index;
    const detail = el('div', { id, class: 'race-detail', inert: true },
      el('div', {}, item.tagline && el('span', {}, item.tagline), item.clicks != null && el('b', {}, visits(item.clicks))));
    const button = el('button', { type: 'button', 'aria-label': 'Details for ' + item.name, 'aria-expanded': 'false', 'aria-controls': id });
    button.innerHTML = cardIconMarkup('chevron');
    button.onclick = () => {
      detail.inert = !detail.inert;
      button.setAttribute('aria-expanded', String(!detail.inert));
    };
    row.append(button, detail);
  }
  return row;
}

function showSnapshot({ total_spent_cents: spent, total_clicks: clicks, rankings }) {
  const [first, second] = rankings;
  if (!first) { status.textContent = 'No products earned points this day.'; return; }
  const lead = second ? Number(first.points) - Number(second.points) : 0;
  status.textContent = number(rankings.length) + (second ? ' products' : ' product');
  tip.replaceChildren(...[
    !second ? 'Only one product scored.' : lead ? `${first.name} won by ${number(lead)} ${lead === 1 ? 'point' : 'points'}.` : first.name + ' won the tie as the earlier listing.',
    clicks != null && visits(clicks), spent != null && money(spent) + ' spent', 'Final at midnight UTC',
  ].filter(Boolean).map(text => el('span', {}, text)));
  info.hidden = false;
  const list = el('ol', { class: 'race-lanes', 'aria-label': 'Final standings' });
  const more = el('button', { class: 'race-more', type: 'button' }, 'Show more');
  results.replaceChildren(list, more);
  function appendRows() {
    const start = list.childElementCount;
    list.append(...rankings.slice(start, start + 10).map((item, i) => lane(item, start + i, Math.max(1, first.points))));
    more.hidden = list.childElementCount >= rankings.length;
    if (start) list.children[start].querySelector('a').focus({ preventScroll: true });
  }
  more.onclick = appendRows;
  appendRows();
}

function selectDate(day) {
  date.value = day || '';
  $('label').textContent = date.value ? say(day, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Choose date';
}

async function render() {
  const mine = ++turn, chosen = current;
  selectDate(chosen || days.firstElementChild?.dataset.day);
  if (days.childElementCount) showDays([], date.value);
  toggleTip(false);
  info.hidden = true;
  const initial = mine === 1 && results.childElementCount;
  if (!initial) {
    results.replaceChildren();
    status.textContent = 'Loading standings…';
  }
  results.setAttribute('aria-busy', 'true');
  try {
    const [list, picked] = await Promise.all([snapshots('').catch(error => { if (!chosen) throw error; return { dates: [] }; }), chosen ? snapshots(chosen) : null]);
    if (mine !== turn) return;
    const day = chosen || list.dates[0]?.snapshot_date;
    selectDate(day);
    showDays(list.dates, day);
    const { snapshot } = picked || (day ? await snapshots(day) : {});
    if (mine !== turn) return;
    results.replaceChildren();
    if (snapshot) showSnapshot(snapshot);
    else status.textContent = day ? 'No snapshot for this date. Choose another day.' : 'No finished days yet.';
  } catch {
    if (mine !== turn) return;
    status.replaceChildren('Couldn’t load standings. ', el('button', { type: 'button', onclick: render }, 'Try again'));
  } finally { if (mine === turn) results.removeAttribute('aria-busy'); }
}
void render();
