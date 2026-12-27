// The dashboard's Overview: one product at a time, who is just ahead of it, and the next easy things to do.
// The shelf at the top picks the product. Floor listings come from the account view; older directory launches (project-account.js) are folded
// into the product they belong to, matched by website, so nothing is listed twice.
import { accountData, api, busy, buy, domain, el, icon, number, price } from './v2-common.js';
import { cover, flight, pad } from './desk-flight.js';
import { glide } from './glide.js';
import { openD } from './helper.js';
import { editListing } from './listing-editor.js';
import { pickProduct, renderAnalytics } from './desk-analytics.js';
import { roll } from './text-motion.js';

const panel = document.getElementById('dash-wall');
const list = panel.querySelector('[data-wall-listings]');
const directory = document.getElementById('dash-directory');
const loose = document.getElementById('account-submissions');
const signedIn = document.getElementById('account-signed-in');
const total = item => Number(item?.total_points) || 0;
const count = (value, one, many = one + 's') => number(value) + ' ' + (Number(value) === 1 ? one : many);
const day = value => new Date(value + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
const older = (a, b) => Date.parse(a.created_at) < Date.parse(b.created_at) || (Date.parse(a.created_at) === Date.parse(b.created_at) && a.id < b.id);
const shelf = document.querySelector('[data-shelf]');
const state = { account: null, board: [], projects: [], session: null, profile: null, failed: false, picked: '' };

/* ---------- Passing the one ahead ---------- */
const place = item => state.board.findIndex(other => other.id === item.id);

/** What it takes to pass the product right above. Ties go to the older listing. */
function ahead(item) {
  const at = place(item);
  if (at < 0) return null;
  const me = state.board[at], next = state.board[at - 1];
  if (!next) return { first: true, chaser: state.board[at + 1], lead: total(me) - total(state.board[at + 1]) };
  const gap = Math.max(0, total(next) - total(me));
  return { next, gap, needed: Math.max(1, gap + (older(me, next) ? 0 : 1)) };
}

function pass(item) {
  const step = ahead(item);
  const line = el('div', { class: 'desk-pass' });
  if (!step) return null;
  if (step.first) {
    line.append(el('p', {}, step.chaser ? ['You’re first. ', el('b', {}, step.chaser.name), step.lead ? ` is ${count(step.lead, 'point')} behind.` : ' has the same score, and you win the tie.'] : 'You’re first.'));
    return line;
  }
  const { next, gap, needed } = step, wallet = Number(state.account.wallet) || 0;
  const note = el('p', { class: 'fl-status', role: 'status' });
  const idle = () => {
    const wants = Math.max(10, needed);
    const action = gap < 10 && wallet >= needed
      ? el('button', { type: 'button', class: 'button primary', onclick: () => sure() }, 'Pass now for ' + count(needed, 'point'))
      : wants <= 10000 ? el('button', { type: 'button', class: 'button primary', onclick: event => busy(event.currentTarget, note, () => buy('boost', { listing: item.id, points: wants })) }, `Add ${number(wants)} points for ${price(wants * 10)}`) : null;
    line.replaceChildren(el('p', {}, el('b', {}, count(needed, 'point')), ' to pass ', el('b', {}, next.name), '.'), ...(action ? [action] : []), note);
  };
  const sure = () => {
    // One id per confirmation, so a double press can never spend twice.
    const requestId = crypto.randomUUID();
    const go = el('button', { type: 'button', class: 'button primary', onclick: () => busy(go, note, async () => {
      await api('/api/wallet/snipe', { auth: true, body: { listing: item.id, competitor: next.slug, points: needed, today: false, requestId } });
      await refresh();
    }) }, `Spend ${count(needed, 'point')}`);
    line.replaceChildren(el('p', {}, `Spend ${number(needed)} of your ${count(wallet, 'point')} to move ahead of ${next.name}?`), go,
      el('button', { type: 'button', class: 'button', onclick: idle }, 'Not now'), note);
    go.focus();
  };
  idle();
  return line;
}

/* ---------- One product ---------- */
function copyLink(item) {
  const button = el('button', { type: 'button', class: 'button', title: 'Every new visitor through this link adds 1 point' }, 'Copy your link');
  button.addEventListener('click', async () => {
    const link = location.origin + '/api/ref/' + item.slug;
    try { await navigator.clipboard.writeText(link); roll(button, 'Link copied'); setTimeout(() => roll(button, 'Copy your link'), 1800); }
    catch { button.replaceWith(el('input', { class: 'desk-link', readonly: true, value: link, 'aria-label': 'Your link' })); }
  });
  return button;
}

const title = (item, words, link) => el('header', {}, el('h3', {}, link ? el('a', { href: link }, item.name) : item.name), el('p', {}, words));

function standing(item) {
  const at = place(item), up = state.board[at - 1], down = state.board[at + 1];
  return flight(at < 0 ? item : { ...item, ...state.board[at], name: item.name, logo_url: item.logo_url }, at < 0 ? {} : { ahead: up, behind: down });
}

function waiting(item) {
  if (!item.queue_release_date) return pad(item, { words: 'In the free queue. We’ll show the day as soon as it has one.' });
  const days = Math.ceil((Date.parse(item.queue_release_date + 'T00:00:00Z') - Date.now()) / 86400000);
  return pad(item, { big: days > 1 ? days + ' days' : days === 1 ? 'Tomorrow' : 'Today', words: `Goes live ${day(item.queue_release_date)}.` });
}

function product(item) {
  const live = item.status === 'active';
  const fact = (value, label) => el('div', {}, el('dt', {}, label), el('dd', {}, number(value)));
  return el('li', { class: 'desk-product', 'data-key': item.id, 'data-host': domain(item.url), 'data-listing': item.id, 'data-slug': item.slug, 'data-rank': (live && item.rank) || '' },
    cover(title(item, item.tagline || domain(item.url), live && '/p/' + item.slug), live ? standing(item) : waiting(item)),
    live ? pass(item) : null,
    live ? el('dl', { class: 'desk-facts' }, fact(item.today_points, 'points today'), fact(item.outbound_clicks, 'clicks to your site'), fact(item.upvotes, 'upvotes')) : null,
    el('div', { class: 'desk-actions' },
      el('button', { class: 'button', type: 'button', 'aria-label': 'Edit ' + item.name, onclick: () => editListing(item, refresh) }, item.description ? 'Edit' : 'Add a description'),
      el('a', { class: 'button', href: live ? '/p/' + item.slug : '/submit' }, live ? 'View page' : 'Manage'),
      live ? copyLink(item) : null),
    el('details', { class: 'desk-more', hidden: true }, el('summary', {}, 'Badge and directory page'), el('div', {})));
}

const unpaid = (item, index) => el('li', { class: 'desk-product', 'data-key': 'saved-' + index },
  cover(title(item, 'Saved, not paid for yet.'), pad(item, { words: 'Ready when you are.' })),
  el('div', { class: 'desk-actions' }, el('a', { class: 'button primary', href: '/submit' }, 'Finish launching')));

const first = () => el('li', { class: 'desk-product', 'data-key': 'first' },
  cover(title({ name: 'Your first launch' }, 'Nothing on The Floor yet.'), pad({ name: '+' }, { words: 'Join the free queue, or launch instantly for $1.' })),
  el('div', { class: 'desk-actions' }, el('a', { class: 'button primary', href: '/submit' }, 'Submit your product')));

/* ---------- The shelf: every product as a tile, one of them open ---------- */
const cards = () => [...list.children, ...loose.querySelectorAll(':scope > article')];
const keyOf = card => card.dataset.key || card.id;

function tile(card) {
  const key = keyOf(card), item = state.account?.listings.find(row => row.id === key) || state.projects.find(row => 'project-' + row.id === key);
  const label = card.querySelector(':scope > .desk-cover [data-submission-state]');
  const name = item?.name || card.querySelector('h3').textContent;
  const live = item?.status === 'active';
  const note = label ? label.textContent : !item ? 'Saved' : live ? (item.rank ? '#' + number(item.rank) : 'Live')
    : item.queue_release_date ? new Date(item.queue_release_date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'Waiting';
  return el('button', { type: 'button', 'data-pick': key, 'aria-pressed': 'false', onclick: () => { state.picked = key; show(); } },
    icon(name, item?.logo_url || item?.image), el('span', {}, el('b', {}, name), el('small', { 'data-tone': label?.dataset.tone }, note)));
}

function shelve() {
  const all = cards();
  shelf.replaceChildren(...all.map(tile), el('a', { href: '/submit' }, el('span', { class: 'desk-shelf-plus', 'aria-hidden': 'true' }), el('span', {}, el('b', {}, 'Add a product'))));
  shelf.hidden = all.length < 2;
  show();
}

function show() {
  const all = cards();
  // A project can be asked for by name (a link, or a pick) also after it moved under its listing.
  const find = key => key && all.find(card => keyOf(card) === key || card.querySelector('#' + CSS.escape(key)));
  const open = find(state.picked) || find(location.hash.startsWith('#project-') && location.hash.slice(1)) || all[0];
  for (const card of all) card.hidden = card !== open;
  for (const button of shelf.querySelectorAll('[data-pick]')) {
    const on = Boolean(open) && button.dataset.pick === keyOf(open);
    if (on && button.getAttribute('aria-pressed') !== 'true') button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    button.setAttribute('aria-pressed', String(on));
  }
  list.hidden = ![...list.children].some(card => !card.hidden);
  directory.hidden = ![...loose.children].some(card => !card.hidden);
  if (open?.dataset.listing) pickProduct(open.dataset.listing);
}
glide(shelf);
// A notification can point at another project while this page is open.
addEventListener('hashchange', () => {
  if (!location.hash.startsWith('#project-')) return;
  state.picked = location.hash.slice(1);
  show();
  document.getElementById(state.picked)?.scrollIntoView({ block: 'start' });
});

/* ---------- Directory launches move under the product they belong to ---------- */
function fold() {
  for (const card of loose.querySelectorAll(':scope > article[data-host]')) {
    if (!card.dataset.host || card.dataset.stage !== 'live') continue;
    const row = [...list.children].find(node => node.dataset.host === card.dataset.host);
    const drawer = row?.querySelector('.desk-more');
    if (!drawer) continue;
    card.hidden = false;
    drawer.lastElementChild.append(card);
    // The badge comes first and needs no second click. It draws itself with this product's link and rank.
    const badge = card.querySelector('[data-badge-later]');
    if (badge) {
      card.querySelector('.desk-actions').before(badge);
      if (badge.open) badge.dispatchEvent(new Event('toggle'));
      else badge.open = true;
    }
    drawer.hidden = false;
    if (location.hash === '#' + card.id) drawer.open = true;
  }
}
const unfold = () => { for (const card of list.querySelectorAll('.desk-more article')) loose.append(card); };

/* ---------- Good next moves ---------- */
function moves() {
  const { account, projects } = state, box = document.getElementById('dash-moves');
  if (!account) return;
  const mine = account.listings, live = mine.filter(item => item.status === 'active');
  const streak = account.streak || {}, seen = streak.visited_today_ids?.length || 0, todo = account.assigned?.length || 5;
  const rows = [];
  const add = (title, hint, points, go, more) => rows.push(el('li', {},
    typeof go === 'string' ? el('a', { href: go }, title) : el('button', { type: 'button', onclick: go }, title),
    el('span', {}, hint), points ? el('b', {}, points) : null, more));
  const unbadged = projects.find(item => item.stage === 'badge');
  if (unbadged) add(`Add the badge to ${domain(unbadged.url)}`, `${unbadged.name} launches once we find it.`, '', () => { state.picked = 'project-' + unbadged.id; show(); shelf.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  if (!mine.length && !projects.length) add('Put your product on The Floor', 'Join the free queue, or go live now for $1.', '', '/submit');
  if (state.profile !== null && state.profile < 100) add('Finish your profile', state.profile ? `${state.profile}% done. People look before they reply.` : 'Paste a link and Pilot writes the first version.', '', () => document.getElementById('account-tab-profile').click());
  for (const item of mine.filter(row => !row.description || !row.logo_url).slice(0, 1)) add(`Fill in ${item.name}`, item.logo_url ? 'It has no description yet.' : 'It has no logo yet.', '', () => editListing(item, refresh));
  for (const item of live.filter(row => !Number(row.badge)).slice(0, 1)) add('Put the badge on your site', 'The biggest free lift there is. It counts while the badge stays up.', '+30', '/p/' + item.slug + '#badge');
  if (live.length && seen < todo) add('Visit today’s five products', streak.current_day > 1 ? `Day ${streak.current_day} of 30. ${seen} of ${todo} visited today.` : 'A few minutes a day builds a 30-day bonus.', '', '/#streak-title',
    el('i', { class: 'desk-five', 'aria-hidden': 'true' }, Array.from({ length: todo }, (_, index) => el('u', { class: index < seen ? 'is-done' : '' }))));
  if (live.length) add('Review another maker’s product', 'Honest feedback, up to five a day.', '+2', '/');
  document.querySelector('[data-moves]').replaceChildren(...rows.slice(0, 4));
  box.hidden = !rows.length;
}
document.addEventListener('digivated:profile-progress', event => { state.profile = event.detail; moves(); });
document.querySelector('[data-moves-ask]').addEventListener('click', () => {
  const name = state.account?.listings[0]?.name;
  openD(name ? `Look at how ${name} is doing and plan my next seven days.` : 'Plan my launch, step by step.');
});

/* ---------- Draw ---------- */
function headline() {
  const lede = document.getElementById('dash-lede');
  if (signedIn.hidden) return;
  const best = state.account?.listings.filter(item => item.status === 'active' && item.rank).sort((a, b) => a.rank - b.rank)[0];
  const step = best && ahead(best);
  if (!best) return;
  // A whole sentence wraps on phones, and roll() only suits short labels on one line.
  lede.textContent = `${best.name} is #${number(best.rank)} on The Floor` + (step?.next ? `, ${count(step.needed, 'point')} from passing ${step.next.name}.` : '.');
}

function draw() {
  const { account } = state;
  if (account) {
    unfold();
    const rows = [...account.listings].sort((a, b) => (a.status === 'active' ? a.rank || 1e6 : 1e9) - (b.status === 'active' ? b.rank || 1e6 : 1e9));
    const wallet = document.querySelector('[data-wall-stat="wallet"]');
    wallet.closest('.desk-wallet').hidden = false;
    if (wallet.textContent !== number(account.wallet)) roll(wallet, number(account.wallet));
    list.replaceChildren(...rows.map(product), ...(account.pendingProjects || []).map(unpaid));
    // Only once both lists are in, so nobody with a product sees an empty pad first.
    if (!list.childElementCount && !state.projects.length && state.session && !state.failed) list.append(first());
    panel.hidden = false;
  }
  fold();
  shelve();
  headline();
  moves();
  renderAnalytics({ listings: account?.listings || [], projects: state.projects, session: state.session, failed: state.failed });
}

async function load(options) {
  const [account, board] = await Promise.all([accountData(options), api('/api/wall?mode=all').catch(() => null)]);
  if (!account) return;
  state.account = { ...account, listings: Array.isArray(account.listings) ? account.listings : [] };
  state.board = Array.isArray(board?.listings) ? board.listings : [];
  draw();
}
const refresh = () => load({ refresh: true });
document.addEventListener('digivated:listing-saved', refresh);

/** Directory launches, from project-account.js. `failed` keeps its retry message in view. */
export function showProjects(projects, session, failed = false) {
  Object.assign(state, { projects, session, failed });
  draw();
}

document.addEventListener('dg:account-ready', headline);
document.querySelector('.desk-wallet [data-wall-topup]').addEventListener('click', () => document.getElementById('wall-wallet')?.showModal());
void load();
