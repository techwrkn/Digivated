// The dashboard's Overview: every product once, who is just ahead of it, and the next easy thing to do.
// Floor listings come from the account view; older directory launches (project-account.js) are folded
// into the product they belong to, matched by website, so nothing is listed twice.
import { accountData, api, BUCKETS, busy, buy, domain, el, icon, number, price } from './v2-common.js';
import { openD } from './helper.js';
import { editListing } from './listing-editor.js';
import { renderAnalytics } from './desk-analytics.js';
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
const state = { account: null, board: [], projects: [], session: null, profile: null, failed: false };

/* ---------- The climb: the one ahead, you, the one behind ---------- */
const fuel = item => BUCKETS.filter(([key]) => Number(item[key]) > 0)
  .map(([key, , , tone]) => el('u', { style: `flex-grow:${Number(item[key])};--tone:var(--wall-${tone})` }));

function climb(item) {
  const at = state.board.findIndex(other => other.id === item.id);
  const from = Math.max(0, Math.min(at - 1, state.board.length - 3));
  const rungs = at < 0 ? [item] : state.board.slice(from, from + 3);
  const peak = Math.max(1, ...rungs.map(total));
  return el('ol', { class: 'climb', 'aria-label': 'Where ' + item.name + ' stands' }, rungs.map(rung => {
    const mine = rung.id === item.id;
    return el('li', { class: mine ? 'is-me' : '' },
      el('b', {}, '#' + number(rung.rank)),
      mine ? el('span', {}, rung.name) : el('a', { href: '/p/' + rung.slug }, rung.name),
      el('i', { style: `--w:${Math.max(4, total(rung) / peak * 100).toFixed(1)}%`, 'aria-hidden': 'true' }, mine ? fuel(rung) : null),
      el('em', {}, number(total(rung))));
  }));
}

/** What it takes to pass the product right above. Ties go to the older listing. */
function ahead(item) {
  const at = state.board.findIndex(other => other.id === item.id);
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
      ? el('button', { type: 'button', class: 'button', onclick: () => sure() }, 'Pass now for ' + count(needed, 'point'))
      : wants <= 10000 ? el('button', { type: 'button', class: 'button', onclick: event => busy(event.currentTarget, note, () => buy('boost', { listing: item.id, points: wants })) }, `Add ${number(wants)} points for ${price(wants * 10)}`) : null;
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

function product(item) {
  const live = item.status === 'active';
  const facts = live ? [
    count(item.today_points, 'point') + ' today', count(item.outbound_clicks, 'click') + ' to your site', count(item.upvotes, 'upvote'),
  ] : [];
  const node = el('li', { class: 'desk-product', 'data-host': domain(item.url), 'data-listing': item.id, 'data-slug': item.slug, 'data-rank': (live && item.rank) || '' },
    el('header', {}, icon(item.name, item.logo_url),
      el('div', {}, el('h3', {}, live ? el('a', { href: '/p/' + item.slug }, item.name) : item.name), el('p', {}, item.tagline || domain(item.url))),
      live && item.rank ? el('strong', { class: 'desk-rank', 'aria-label': 'Rank ' + item.rank }, '#' + number(item.rank)) : el('strong', { class: 'desk-wait' }, live ? 'Live' : 'Waiting')),
    live ? climb(item) : el('p', { class: 'desk-when' }, item.queue_release_date ? `Goes live ${day(item.queue_release_date)}.` : 'In the free queue. We’ll show the day as soon as it has one.'),
    live ? pass(item) : null,
    facts.length ? el('p', { class: 'desk-facts' }, facts.map(words => el('span', {}, words))) : null,
    el('div', { class: 'desk-actions' },
      el('button', { class: 'button', type: 'button', 'aria-label': 'Edit ' + item.name, onclick: () => editListing(item, refresh) }, item.description ? 'Edit' : 'Add a description'),
      el('a', { class: 'button', href: live ? '/p/' + item.slug : '/submit' }, live ? 'View page' : 'Manage'),
      live ? copyLink(item) : null),
    el('details', { class: 'desk-more', hidden: true }, el('summary', {}, 'Directory page, badge and feedback'), el('div', {})));
  return node;
}

const unpaid = item => el('li', { class: 'desk-product' },
  el('header', {}, icon(item.name), el('div', {}, el('h3', {}, item.name), el('p', {}, 'Saved, not paid for yet.')), el('strong', { class: 'desk-wait' }, 'Saved')),
  el('div', { class: 'desk-actions' }, el('a', { class: 'button', href: '/submit' }, 'Finish launching')));

/* ---------- Directory launches move under the product they belong to ---------- */
function fold() {
  for (const card of loose.querySelectorAll(':scope > article[data-host]')) {
    if (!card.dataset.host || card.dataset.stage !== 'live') continue;
    const row = [...list.children].find(node => node.dataset.host === card.dataset.host);
    const drawer = row?.querySelector('.desk-more');
    if (!drawer) continue;
    drawer.lastElementChild.append(card);
    // An open badge box now belongs to this product, so it redraws with its rank.
    card.querySelector('[data-badge-later][open]')?.dispatchEvent(new Event('toggle'));
    drawer.hidden = false;
    if (location.hash === '#' + card.id) drawer.open = true;
  }
  directory.hidden = !loose.childElementCount;
}
const unfold = () => { for (const card of list.querySelectorAll('.desk-more article')) loose.append(card); };

/* ---------- Good next moves ---------- */
function moves() {
  const { account, projects } = state, box = document.getElementById('dash-moves');
  if (!account) return;
  const mine = account.listings, live = mine.filter(item => item.status === 'active');
  const streak = account.streak || {}, seen = streak.visited_today_ids?.length || 0, todo = account.assigned?.length || 5;
  const rows = [];
  const add = (title, hint, points, go) => rows.push(el('li', {},
    typeof go === 'string' ? el('a', { href: go }, title) : el('button', { type: 'button', onclick: go }, title),
    el('span', {}, hint), points ? el('b', {}, points) : null));
  if (!mine.length && !projects.length) add('Put your product on The Floor', 'Join the free queue, or go live now for $1.', '', '/submit');
  if (state.profile !== null && state.profile < 100) add('Finish your profile', state.profile ? `${state.profile}% done. People look before they reply.` : 'Paste a link and Pilot writes the first version.', '', () => document.getElementById('account-tab-profile').click());
  for (const item of mine.filter(row => !row.description || !row.logo_url).slice(0, 1)) add(`Fill in ${item.name}`, item.logo_url ? 'It has no description yet.' : 'It has no logo yet.', '', () => editListing(item, refresh));
  for (const item of live.filter(row => !Number(row.badge)).slice(0, 1)) add('Put the badge on your site', 'The biggest free lift there is. It counts while the badge stays up.', '+30', '/p/' + item.slug + '#badge');
  if (live.length && seen < todo) add('Visit today’s five products', streak.current_day > 1 ? `Day ${streak.current_day} of 30. ${seen} of ${todo} visited today.` : 'A few minutes a day builds a 30-day bonus.', '', '/#streak-title');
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
  roll(lede, `${best.name} is #${number(best.rank)} on The Floor` + (step?.next ? `, ${count(step.needed, 'point')} from passing ${step.next.name}.` : '.'));
}

function draw() {
  const { account } = state;
  if (account) {
    unfold();
    const rows = account.listings, waiting = rows.filter(item => item.status !== 'active').length + state.projects.filter(item => item.waiting).length;
    const hosts = new Set(rows.filter(item => item.status === 'active').map(item => domain(item.url)));
    const live = rows.filter(item => item.status === 'active').length + state.projects.filter(item => item.live && !hosts.has(domain(item.url))).length;
    for (const [name, value] of Object.entries({ wallet: account.wallet, live, queued: waiting })) {
      const node = panel.querySelector(`[data-wall-stat="${name}"]`);
      if (node.textContent !== number(value)) roll(node, number(value));
    }
    list.replaceChildren(...rows.map(product), ...(account.pendingProjects || []).map(unpaid));
    panel.querySelector('[data-wall-empty]').hidden = rows.length + state.projects.length + (account.pendingProjects?.length || 0) > 0;
    panel.hidden = false;
  }
  fold();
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
panel.querySelector('[data-wall-topup]').addEventListener('click', () => document.getElementById('wall-wallet')?.showModal());
void load();
