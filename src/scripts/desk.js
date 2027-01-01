// Floor listings come from the account view. Older directory launches (project-account.js) are folded
// into the product they belong to, matched by website, so nothing is listed twice.
import { accountData, api, busy, buy, domain, el, icon, number, price } from './v2-common.js';
import { cover, flight, pad } from './desk-flight.js';
import { primaryBrowseCategory } from '../../server/browse-categories.mjs';
import { editListing } from './listing-editor.js';
import { pickProduct, renderAnalytics, productAddress } from './desk-analytics.js';
import { roll } from './text-motion.js';

const panel = document.getElementById('dash-wall');
const list = panel.querySelector('[data-wall-listings]');
const directory = document.getElementById('dash-directory');
const loose = document.getElementById('account-submissions');

const total = item => Number(item?.total_points) || 0;
const count = (value, one, many = one + 's') => number(value) + ' ' + (Number(value) === 1 ? one : many);
const day = value => new Date(value + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
const older = (a, b) => Date.parse(a.created_at) < Date.parse(b.created_at) || (Date.parse(a.created_at) === Date.parse(b.created_at) && a.id < b.id);

const state = { account: null, board: [], projects: [], session: null, profile: null, failed: false };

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

function viewAnalytics(item) {
  pickProduct(item.id);
  const tab = document.getElementById('account-tab-analytics');
  tab.click();
  tab.focus({ preventScroll: true });
  tab.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}

function product(item) {
  const live = item.status === 'active';
  const status = live ? 'Published' : item.queue_release_date ? 'Queued for ' + day(item.queue_release_date) : 'Queued';
  const action = (text, onclick, cls = '') => el('button', { type:'button', class:'button ' + cls, onclick }, text);
  return el('li', { class: 'desk-product product-entry', 'data-key': item.id, 'data-host': productAddress(item.url), 'data-listing': item.id, 'data-slug': item.slug, 'data-rank': (live && item.rank) || '' },
    el('header', {}, icon(item.name, item.logo_url), el('div', {},
      el('h3', {}, item.name),
      el('p', {}, el('span', {}, primaryBrowseCategory(item).label), el('span', { class: live ? 'published' : '' }, status)))),
    item.tagline ? el('p',{class:'entry-pitch'},item.tagline) : null,
    el('div', { class:'entry-actions' },
      el('a', { class:'button', href: live ? '/p/' + item.slug : '/submit' }, live ? 'View' : 'Queue'),
      live ? action('Analytics', () => viewAnalytics(item)) : null,
      action('Manage', () => editListing(item, refresh), 'primary')),
    live ? el('details', { class:'entry-ranking' }, el('summary', {}, 'Ranking & sharing'),
      cover(title(item, item.tagline || domain(item.url), '/p/' + item.slug), standing(item)), pass(item), copyLink(item)) : null,
    el('details', { class: 'desk-more', hidden: true }, el('summary', {}, 'Badge and directory page'), el('div', {})));
}

const unpaid = (item, index) => el('li', { class: 'desk-product', 'data-key': 'saved-' + index },
  cover(title(item, 'Saved, not paid for yet.'), pad(item, { words: 'Ready when you are.' })),
  el('div', { class: 'desk-actions' }, el('a', { class: 'button primary', href: '/submit' }, 'Finish launching')));

const first = () => el('li', { class: 'desk-product', 'data-key': 'first' },
  cover(title({ name: 'Your first launch' }, 'Draft your listing from its website'), null),
  el('div', { class: 'desk-actions' }, el('a', { class: 'button primary', href: '/submit' }, 'Submit your product')));

// A notification may point to a directory entry inside a product.
function revealProject(id) {
  const card = document.getElementById(id);
  if (!card) return;
  card.closest('.desk-more')?.setAttribute('open', '');
  card.scrollIntoView({ block: 'start' });
}
addEventListener('hashchange', () => {
  if (location.hash.startsWith('#project-')) revealProject(location.hash.slice(1));
});

/* ---------- Directory launches move under the product they belong to ---------- */
function fold() {
  for (const card of loose.querySelectorAll(':scope > article[data-host]')) {
    if (!card.dataset.host || card.dataset.stage !== 'live') continue;
    const matches = [...list.children].filter(node => node.dataset.host === card.dataset.host && node.dataset.rank);
    const row = matches.length === 1 ? matches[0] : null;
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
  if (unbadged) add(`Add the badge to ${domain(unbadged.url)}`, `${unbadged.name} launches once we find it.`, '', () => revealProject('project-' + unbadged.id));
  if (!mine.length && !projects.length) add('Put your product on The Floor', 'Join the free queue, or go live now for $1.', '', '/submit');
  if (state.profile !== null && state.profile < 100) add('Finish your profile', state.profile ? `${state.profile}% done. People look before they reply.` : 'Add your name, photo and @handle', '', () => document.getElementById('account-tab-profile').click());
  for (const item of mine.filter(row => !row.description || !row.logo_url).slice(0, 1)) add(`Fill in ${item.name}`, item.logo_url ? 'It has no description yet.' : 'It has no logo yet.', '', () => editListing(item, refresh));
  for (const item of live.filter(row => !Number(row.badge)).slice(0, 1)) add('Put the badge on your site', 'Earn points while your badge is verified', '+30', '/p/' + item.slug + '#badge');
  if (live.length && seen < todo) add('Visit today’s five products', streak.current_day > 1 ? `Day ${streak.current_day} of 30. ${seen} of ${todo} visited today.` : 'A few minutes a day builds a 30-day bonus.', '', '/#streak-title',
    el('i', { class: 'desk-five', 'aria-hidden': 'true' }, Array.from({ length: todo }, (_, index) => el('u', { class: index < seen ? 'is-done' : '' }))));
  if (live.length) add('Review another maker’s product', 'Honest feedback, up to five a day.', '+2', '/');
  document.querySelector('[data-moves]').replaceChildren(...rows.slice(0, 2));
  document.querySelector('[data-extra-moves]').replaceChildren(...rows.slice(2));
  document.querySelector('[data-more-moves]').hidden = rows.length <= 2;
  box.hidden = !rows.length;
}
document.addEventListener('digivated:profile-progress', event => { state.profile = event.detail; moves(); });

/* ---------- Draw ---------- */
function draw() {
  const { account } = state;
  if (account) {
    unfold();
    const rows = [...account.listings].sort((a, b) => (a.status === 'active' ? a.rank || 1e6 : 1e9) - (b.status === 'active' ? b.rank || 1e6 : 1e9));
    const wallet = document.querySelector('[data-wall-stat="wallet"]');
    wallet.closest('.desk-wallet').hidden = false;
    wallet.textContent = number(account.wallet);
    list.replaceChildren(...rows.map(product), ...(account.pendingProjects || []).map(unpaid));
    // Only once both lists are in, so nobody with a product sees an empty pad first.
    if (!list.childElementCount && !state.projects.length && state.session && !state.failed) list.append(first());
    panel.hidden = false;
  }
  fold();
  for (const card of loose.querySelectorAll(':scope > article[data-stage="live"]')) {
    const project = state.projects.find(row => row.live && 'project-' + row.id === card.id);
    const actions = card.querySelector('.desk-actions');
    if (project && actions && !actions.querySelector('[data-project-stats]')) {
      actions.prepend(el('button', { class: 'button', type: 'button', 'data-project-stats': 'true', onclick: () => viewAnalytics(project) }, 'Analytics'));
    }
  }
  list.hidden = !list.childElementCount;
  directory.hidden = !loose.childElementCount;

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


document.querySelector('.desk-wallet [data-wall-topup]').addEventListener('click', () => document.getElementById('wall-wallet')?.showModal());
export const demo = document.documentElement.hasAttribute('data-preview') && new URLSearchParams(location.search).has('demo');
if (demo) {
  const make = (name, tagline, category, rank, votes) => {
    const history = Array.from({length:60}, (_,i)=>({
      date:new Date(Date.now()-(59-i)*86400000).toISOString().slice(0,10),
      visits: Math.floor((i+1)/8) + (i*rank%11) + (i%4)*2
    }));
    return { id:'demo-'+rank, name, status:'active', tagline, description:tagline, rank, category_slug:category, price_model:'free',
      url:'https://'+name.toLowerCase()+'.example',slug:name.toLowerCase(),history,upvotes:votes,
      outbound_clicks:history.reduce((a,b)=>a+b.visits,0), purchased:10, earned:votes, total_points:10+votes,today_points:1,
      created_at:history[0].date,launched_at:history[0].date };
  };
  state.account = {wallet:0,listings:[make('Fieldnotes','Collect notes offline and sync them when you get back','productivity',3,28),make('Pixelbook','Organize brand colors and share palettes with your team','design',8,14)]};
  state.session = {user:{id:'sample'}};
  loose.replaceChildren();
  draw();
  document.addEventListener('click', event=>{
    const view = event.target.closest('.entry-actions a');
    if(view) {
      event.preventDefault();
      view.parentElement.querySelector('.primary').click();
      document.querySelector('[data-section=preview]').click();
    }
  });
  const editor = document.querySelector('[data-listing-editor]');
  const save = editor.querySelector('button[type=submit]');
  save.textContent='Close preview';
  save.type='button';
  save.onclick=()=>editor.close();
  editor.querySelector('form[data-editor-form]').addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();},true);
  editor.querySelector('.wall-editor-ask').remove();
  document.documentElement.classList.add('demo-desk');
} else void load();
