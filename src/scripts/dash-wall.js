// The dashboard's "On The Floor" panel: wallet balance and the member's Wall
// listings, from the same account view the Floor header uses.
import { accountData, bar, BUCKETS, el, icon, number } from './v2-common.js';
import { editListing } from './listing-editor.js';

const panel = document.getElementById('dash-wall');
const day = value => new Date(value + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

function row(item) {
  const live = item.status === 'active';
  const status = live
    ? `${number(item.total_points)} pts, ${number(item.today_points)} today`
    : item.queue_release_date ? `Goes live ${day(item.queue_release_date)}` : 'In the free queue';
  return el('li', { class: 'dash-wall-row' },
    icon(item.name, item.logo_url),
    el('span', { class: 'dash-wall-copy' },
      live ? el('a', { href: '/p/' + item.slug }, item.name) : el('b', {}, item.name),
      el('small', {}, status)),
    el('span', { class: 'dash-wall-tags' },
      el('em', { class: live ? 'is-live' : 'is-queued' }, live ? 'Live' : 'Queued'),
      item.is_paid ? el('em', {}, 'Permanent') : null),
    el('button', { class: 'dash-wall-manage', type: 'button', 'aria-label': 'Edit ' + item.name, onclick: () => editListing(item, refresh) }, item.description ? 'Edit' : 'Add a description'),
    el('a', { class: 'dash-wall-manage', href: live ? '/p/' + item.slug : '/submit' }, live ? 'View' : 'Manage'));
}

/** One live product on the Analytics tab: its numbers, then its points by source. */
function score(item) {
  const figure = (value, label) => el('div', {}, el('dt', {}, label), el('dd', {}, value));
  const total = Number(item.total_points) || 0;
  return el('li', {},
    el('h3', {}, icon(item.name, item.logo_url), el('a', { href: '/p/' + item.slug }, item.name)),
    el('dl', { class: 'dash-figures' },
      item.rank ? figure('#' + number(item.rank), 'on The Floor') : null,
      figure(number(total), 'points'), figure(number(item.today_points), 'points today'),
      figure(number(item.outbound_clicks), 'clicks to your site'), figure(number(item.upvotes), 'upvotes')),
    total ? bar(item, total) : null,
    el('ul', { class: 'dash-sources' }, BUCKETS.map(([key, label, hint, tone]) => el('li', { style: `--tone:var(--wall-${tone})`, class: Number(item[key]) > 0 ? '' : 'is-empty' },
      el('b', {}, label), el('span', {}, hint), el('strong', {}, number(item[key]) + ' pts')))));
}

const refresh = async () => { await accountData({ refresh: true }); await render(); };

async function render() {
  const data = await accountData();
  if (!data) return;
  const listings = Array.isArray(data.listings) ? data.listings : [];
  const set = (name, value) => { panel.querySelector(`[data-wall-stat="${name}"]`).textContent = number(value); };
  set('wallet', data.wallet);
  set('live', listings.filter(item => item.status === 'active').length);
  set('queued', listings.filter(item => item.status === 'queued').length);
  panel.querySelector('[data-wall-listings]').replaceChildren(...listings.map(row));
  panel.querySelector('[data-wall-empty]').hidden = listings.length > 0;
  const live = listings.filter(item => item.status === 'active'), scores = document.getElementById('dash-scores');
  scores.replaceChildren(...live.map(score));
  scores.hidden = !live.length;
  panel.hidden = false;
}

if (panel) {
  panel.querySelector('[data-wall-topup]')?.addEventListener('click', () => document.getElementById('wall-wallet')?.showModal());
  void render();
}
