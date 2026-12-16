import { api, el, number, money } from './v2-common.js';

const date = document.querySelector('#archive-date');
const status = document.querySelector('[data-archive-status]');
const results = document.querySelector('[data-archive-results]');
const pathDate = location.pathname.match(/^\/daily\/(\d{4}-\d{2}-\d{2})\/?$/)?.[1];
const chosen = pathDate || new URLSearchParams(location.search).get('date');
date.max = new Date(Date.now() - 86400000).toISOString().slice(0,10);
if (chosen) date.value = chosen;
document.querySelector('[data-archive-form]').addEventListener('submit', event => {
  event.preventDefault();
  if (date.value) location.assign('/daily/' + date.value);
});

async function render() {
  try {
    const data = await api('/api/wall?view=archive' + (chosen ? '&date=' + encodeURIComponent(chosen) : ''));
    if (chosen) {
      if (!data.snapshot) { status.textContent = 'No snapshot was recorded for ' + chosen + '.'; return; }
      const { snapshot_date: day, total_spent_cents: spent, total_clicks: clicks, rankings } = data.snapshot;
      status.textContent = day + ' UTC · ' + money(spent) + ' spent · ' + number(clicks) + ' visits';
      results.replaceChildren(el('ol', { class: 'wall-list' }, rankings.map((item, index) =>
        el('li', { class: 'wall-archive-row' }, el('span', {}, '#' + (index + 1)),
          el('a', { href: '/p/' + item.slug }, item.name), el('strong', {}, number(item.points) + ' pts')))));
      if (!rankings.length) results.append(el('p', { class: 'wall-note' }, 'No products earned points on this date.'));
    } else {
      status.textContent = data.dates.length ? 'Recent snapshots' : 'The first snapshot will appear after the next UTC reset.';
      results.replaceChildren(el('ul', { class: 'wall-list' }, data.dates.map(({snapshot_date: day}) =>
        el('li', { class: 'wall-archive-row' }, el('a', { href: '/daily/' + day }, day + ' UTC →')))));
    }
  } catch (error) {
    status.textContent = error.status === 503 ? 'Daily snapshots appear here after each midnight UTC reset.' : error.message;
  }
}
void render();
