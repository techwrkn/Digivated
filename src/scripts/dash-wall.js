// The dashboard's "On The Floor" panel: wallet balance and the member's Wall
// listings, from the same account view the Floor header uses.
import { accountData, el, icon, number } from './v2-common.js';
import { editListing } from './listing-editor.js';

const panel = document.getElementById('dash-wall');
const day = value => new Date(value + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

function row(item) {
  const live = item.status === 'active';
  const status = live
    ? `${number(item.total_points)} pts · ${number(item.today_points)} today`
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
  panel.hidden = false;
}

if (panel) {
  panel.querySelector('[data-wall-topup]')?.addEventListener('click', () => document.getElementById('wall-wallet')?.showModal());
  void render();
}
