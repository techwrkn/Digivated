import { accountData, api, breakdown, busy, buy, el, icon, money, number, webUrl } from './v2-common.js';

const get = selector => document.querySelector(selector);
const list = get('[data-leaderboard]');
const status = get('[data-board-status]');
const more = get('[data-more]');
const dialog = get('#wall-action');
const dialogBody = get('[data-action-body]');
const message = get('[data-action-message]');
const categoryButtons = [...document.querySelectorAll('[data-category]')];
const rankHead = get('[data-rank-head]');
const directory = get('[data-directory]');
let category = '';
let directoryLoad;
let heroLoaded = false;
let launchQuote;
const launchForm = get('.wall-launch-form');
const count = get('[data-countdown]');
let mode = 'all';
let offset = 0;
let generation = 0;
let user;
let own;
let previousDay;
let unlock = null;
let loadTimer = 0;

function updateLaunchOption() {
  const instant = launchForm.elements.launch.value === 'instant';
  const message = instant
    ? 'Go live with 10 permanent points.' + (launchQuote ? ' Est. all-time rank #' + number(launchQuote.instantRank) + '.' : '')
    : launchQuote ? 'Estimated free release · ' + launchQuote.date + ' UTC' : 'Launch on the next available date.';
  get('[data-launch-summary]').textContent = message;
  get('[data-launch-cta]').textContent = instant ? 'Launch for $1 ↗' : 'Join free queue ↗';
}

launchForm.addEventListener('change', updateLaunchOption);
void api('/api/wall?view=queue').then(quote => {
  launchQuote = quote;
  updateLaunchOption();
}).catch(() => {});

function renderHero(items, ranked) {
  const notice = get('[data-hero-status]');
  const hero = get('[data-hero-list]');
  get('#wall-leaders-heading').textContent = ranked ? 'All-Time leaders' : 'Recently listed';
  notice.hidden = items.length > 0;
  notice.textContent = 'No launches to show yet.';
  hero.replaceChildren(...items.slice(0, 3).map(item => el('li', { class: 'wall-hero-row' },
    el('a', { href: ranked ? '/p/' + encodeURIComponent(item.slug) : webUrl(item.pageUrl) || '/projects' },
      el('span', { class: 'wall-hero-rank' }, ranked ? '#' + number(item.rank) : ''),
      icon(item.name, ranked ? item.logo_url : item.image),
      el('span', { class: 'wall-hero-product' }, item.name),
      el('span', { class: 'wall-hero-score' }, ranked ? number(item.total_points) + ' pts' : '↗')))));
  heroLoaded = ranked;
}

function tick() {
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const seconds = Math.ceil((next - now) / 1000);
  count.textContent = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(part => String(part).padStart(2, '0')).join(':');
  if (previousDay !== undefined && previousDay !== next) void refresh();
  previousDay = next;
}
tick();
setInterval(tick, 1000);

function openAction(title, children) {
  get('[data-action-title]').textContent = title;
  message.textContent = '';
  dialogBody.replaceChildren(...children);
  dialog.showModal();
}

function chooseListing() {
  return el('select', { 'aria-label': 'Listing' },
    ...(user?.listings ?? []).filter(item => item.status === 'active').map(item => el('option', { value: item.id }, item.name)));
}

function actionButton(label, task, klass = 'wall-btn wall-primary') {
  const button = el('button', { class: klass, type: 'button' }, label);
  button.addEventListener('click', () => busy(button, message, task));
  return button;
}

function listingOffer(title, kind, text) {
  const picker = chooseListing();
  if (!picker.options.length) {
    openAction(title, [el('p', {}, 'Launch a product to use this offer.'), el('a', { href: '/submit' }, 'Submit a product →')]);
    return;
  }
  const follow = el('input', { type: 'checkbox' });
  openAction(title, [
    el('p', {}, text), picker,
    kind === 'sponsor_slot' ? el('p', {}, el('label', {}, follow, ' Add dofollow for $2/week')) : null,
    el('p', {}, actionButton('Continue to Stripe', () => buy(kind, { listing: picker.value, dofollow: follow.checked }))),
  ].filter(Boolean));
}
get('[data-sponsor]').addEventListener('click', () => listingOffer('Book a sponsor slot', 'sponsor_slot', 'A weekly placement is $3.00. Choose one of your live listings.'));

function showMaker(item) {
  const profile = item.maker;
  get('[data-maker-content]').replaceChildren(
    el('p', { class: 'wall-chip' }, '@' + profile.handle),
    el('h3', {}, profile.name),
    profile.url ? el('p', {}, el('a', { href: profile.url }, 'Open full profile →')) : el('span'),
    profile.bio ? el('p', {}, profile.bio) : el('p', {}, 'Maker of ' + item.name + '.'),
    el('a', { href: '/p/' + encodeURIComponent(item.slug) }, item.name + ' →'),
  );
  get('#wall-maker').showModal();
}

const value = listing => Number(listing?.[mode === 'today' ? 'today_points' : 'total_points'] || 0);
const older = (left, right) => !!left && (Date.parse(left.created_at) < Date.parse(right.created_at) ||
  (Date.parse(left.created_at) === Date.parse(right.created_at) && left.id < right.id));

function commerce(item) {
  const control = el('button', { type: 'button', class: 'wall-btn wall-row-action' });
  const itemValue = value(item);
  const ownValue = value(own);
  const tieWins = older(own, item);
  const gap = itemValue - ownValue;
  const needed = Math.max(1, gap + (tieWins ? 0 : 1));
  const isDefense = item.owned;
  const canSnipe = own && !isDefense && item.id !== own.id && gap >= 0 && gap < 10 &&
    !(gap === 0 && tieWins);
  const directAmount = Math.max(10, needed);
  const alreadyAhead = own && (gap < 0 || (gap === 0 && tieWins));

  if (isDefense) {
    control.textContent = 'Defend';
    control.addEventListener('click', () => {
      const points = el('input', { type: 'number', value: 10, min: 10, max: 10000, step: 1, 'aria-label': 'Defense points' });
      openAction('Defend ' + item.name, [
        el('p', {}, 'Add permanent points for $0.10 each. Direct boosts start at 10 points.'),
        points,
        el('p', {}, actionButton('Buy points', () => buy('boost', { listing: item.id, points: Number(points.value) }))),
        el('p', {}, actionButton('Always on Today · $3/month', () => buy('always_on_today', { listing: item.id }), 'wall-btn')),
        !item.is_dofollow ? el('p', {}, actionButton('Unlock dofollow · $1', () => buy('instant_launch', { listing: item.id }), 'wall-btn')) : el('span'),
      ]);
    });
  } else if (canSnipe) {
    control.textContent = 'Snipe +' + needed + ' pts';
    control.addEventListener('click', () => {
      unlock = crypto.randomUUID();
      openAction('Pass ' + item.name, [
        el('p', {}, 'Spend ' + needed + ' pts from your wallet to move ' + own.name + ' ahead of #' + item.rank + '.'),
        actionButton('Spend ' + needed + ' pts', async () => {
          await api('/api/wallet/snipe', { auth: true, body: {
            listing: own.id, competitor: item.slug, points: needed, today: mode === 'today', requestId: unlock,
          } });
          dialog.close();
          await refresh();
        }),
        el('p', {}, actionButton('Buy ' + directAmount + ' pts · ' + money(directAmount * 10), () =>
          buy('boost', { listing: own.id, points: directAmount }), 'wall-btn')),
      ]);
    });
  } else {
    control.textContent = alreadyAhead ? 'View product' : (item.rank === 1 ? 'Take #1 · ' : 'Pass #' + item.rank + ' · ') + money(directAmount * 10);
    control.addEventListener('click', () => {
      if (alreadyAhead) { location.assign('/p/' + item.slug); return; }
      if (!own) {
        openAction('Compete on The Wall', [
          el('p', {}, 'Launch a product to upgrade its position on the leaderboard.'), el('a', { href: '/submit' }, 'Submit a product →'),
        ]);
        return;
      }
      if (directAmount > 10000) {
        openAction('Boost your listing', [el('p', {}, 'This rank requires more than 10,000 points. You can add points from your listing’s Defend controls.')]);
        return;
      }
      openAction('Boost ' + own.name, [
        el('p', {}, 'Add ' + number(directAmount) + ' permanent points for ' + money(directAmount * 10) + '.'),
        actionButton('Continue to Stripe', () => buy('boost', { listing: own.id, points: directAmount })),
      ]);
    });
  }
  return control;
}

function row(item) {
  const meta = el('div', { class: 'wall-meta' },
    el('button', { type: 'button', class: 'wall-text-button', onclick: () => showMaker(item) }, '@' + item.maker.handle),
    el('span', {}, '· ' + number(item.outbound_clicks) + ' visits'),
    item.rating_count >= 3 ? el('span', {}, '· ★ ' + Number(item.rating_avg).toFixed(1) + ' (' + number(item.rating_count) + ')') : null);
  const label = el('div', { class: 'wall-product-label' }, icon(item.name, item.logo_url),
    el('div', {}, el('h3', {}, el('a', { href: '/p/' + encodeURIComponent(item.slug) }, item.name),
      item.is_founding_maker && el('span', { class: 'wall-chip' }, 'Founding Maker')),
    el('p', { class: 'wall-tagline' }, item.tagline), meta));
  const score = el('details', { class: 'wall-score' },
    el('summary', { 'aria-label': number(value(item)) + ' points. Show score breakdown.' }, number(value(item))), breakdown(item));
  const expires = Number(item.expiring_7d_points);
  const pass = Math.max(10, Number(item.total_points) - expires - Number(own?.total_points || 0) + (older(own, item) ? 0 : 1));
  return el('li', { class: 'wall-row' }, el('span', { class: 'wall-rank' }, '#' + number(item.rank)), label, score, commerce(item),
    expires > 0 ? el('p', { class: 'wall-expiry' }, '−' + number(expires) + ' pts expire within 7d' +
      (item.owned ? '' : ' · Pass it then for ' + money(pass * 10))) : null);
}

function renderSponsors(sponsors) {
  get('[data-sponsors]').replaceChildren(...(sponsors.length ? sponsors.map(sponsor => el('div', { class: 'wall-sponsor-row' },
    el('div', { class: 'wall-product-label' }, icon(sponsor.advertiser_name, sponsor.logo_url), el('div', {},
      el('h3', {}, el('a', { href: webUrl(sponsor.target_url), rel: sponsor.is_dofollow ? 'noopener' : 'sponsored nofollow noopener' }, sponsor.advertiser_name)),
      el('p', { class: 'wall-tagline' }, sponsor.tagline))), el('span', { class: 'wall-chip' }, 'Sponsor'))) :
    []));
}

function renderStreak() {
  if (!user) return;
  const streak = user.streak;
  const visited = streak.visited_today_ids || [];
  const rated = streak.rated_today_ids || [];
  const completed = streak.last_completed_date === new Date().toISOString().slice(0,10);
  const day = completed ? (streak.current_day === 1 ? 30 : streak.current_day - 1) : streak.current_day;
  const area = get('[data-streak-body]');
  get('[data-streak-progress]').textContent = 'Day ' + day + '/30 · ' + visited.length + '/5 visited today';
  const feedback = el('p', { class: 'wall-note', role: 'status' });
  const items = user.assigned.map(product => {
    const visitedProduct = visited.includes(product.id);
    const visit = el('a', { href: '/api/ref/' + product.slug, target: '_blank', rel: 'noopener' }, product.name + ' ↗');
    visit.addEventListener('click', async () => {
      try {
        await api('/api/discovery-streak', { auth: true, body: { listing: product.id, mode: 'visit' } });
        user = await accountData({refresh: true});
        renderStreak();
      } catch (error) { feedback.textContent = error.message; }
    });
    const stars = el('select', { 'aria-label': 'Rate ' + product.name },
      el('option', { value: '' }, 'Optional rating'), ...[1,2,3,4,5].map(n => el('option', { value: n }, n + ' / 5')));
    stars.addEventListener('change', () => busy(stars, feedback, async () => {
      if (!stars.value) return;
      await api('/api/discovery-streak', { auth: true, body: { listing: product.id, mode: 'rating', rating: Number(stars.value) } });
      user = await accountData({refresh: true});
      renderStreak();
    }));
    return el('li', {}, visit, visitedProduct && (rated.includes(product.id) ? el('small', {}, 'Rated') : stars));
  });
  const freeze = el('button', { class: 'wall-btn', type: 'button', onclick: () => busy(freeze, feedback, () => buy('streak_freeze')) }, 'Freeze for 7 days · $0.50');
  area.replaceChildren(
    items.length ? el('ul', {}, items) : el('p', {}, 'Daily assignments appear when other makers have active listings.'),
    streak.frozen_until ? el('p', { class: 'wall-note' }, 'Frozen until ' + streak.frozen_until + ' UTC') : el('span'),
    freeze, feedback,
  );
}

async function loadDirectory() {
  try {
    const data = await api('/api/projects');
    if (data.items?.length) return data.items;
  } catch { /* Try the public directory mirror. */ }
  return (await api('/api/wall?view=directory')).items ?? [];
}

async function fallback(load) {
  try {
    directoryLoad ??= loadDirectory().catch(() => {
      directoryLoad = null;
      return [];
    });
    const items = await directoryLoad;
    if (load !== generation) return;
    if (!heroLoaded) renderHero(items, false);
    if (!items.length) return;
    const directoryRow = item => el('li', { class: 'wall-directory-row' },
      el('a', { class: 'wall-product-label', href: webUrl(item.pageUrl) || '/projects' },
        icon(item.name, item.image), el('div', {}, el('h3', {}, item.name), el('p', { class: 'wall-tagline' }, item.description)),
        el('span', { class: 'wall-directory-arrow', 'aria-hidden': 'true' }, '↗')));
    get('[data-directory-list]').replaceChildren(...items.slice(0,8).map(directoryRow));
    directory.hidden = false;
  } catch { /* The main project directory remains linked from the footer. */ }
}

async function refresh({ append = false, quiet = false } = {}) {
  const load = ++generation;
  if (!append) offset = 0;
  if (!quiet && !append) { list.replaceChildren(); status.hidden = false; status.textContent = 'Loading the leaderboard…'; }
  if (!append) more.hidden = true;
  const query = new URLSearchParams({mode, category, offset: String(offset)});
  try {
    const [data, current] = await Promise.all([
      api('/api/wall?' + query, { auth: true }), accountData({ refresh: !append }),
    ]);
    if (load !== generation) return;
    user = current;
    directory.hidden = true;
    rankHead.hidden = !append && data.listings.length === 0;
    own = user?.listings?.filter(item => item.status === 'active').sort((a,b) => value(b) - value(a) || Date.parse(a.created_at) - Date.parse(b.created_at))[0];
    renderStreak();
    if (!append) list.replaceChildren();
    list.append(...data.listings.map(row));
    status.hidden = append || data.listings.length > 0;
    if (!status.hidden) status.replaceChildren(mode === 'today' ? 'No products have earned points yet today.' : 'The Wall is open for its first launch. ', mode === 'all' ? el('a', {href:'/submit'}, 'Submit a product →') : '');
    more.hidden = data.listings.length < 60;
    offset += data.listings.length;
    get('[data-activity]').textContent = data.activity ? data.activity.name + ' is the latest launch' : 'Launch activity appears here';
    renderSponsors(data.sponsors);
    if (mode === 'all' && !category && !append) renderHero(data.listings, true);
    else if (!heroLoaded) {
      void api('/api/wall?mode=all').then(result => {
        if (!heroLoaded && load === generation) renderHero(result.listings, true);
      }).catch(() => {});
    }
    clearTimeout(loadTimer);
    loadTimer = setTimeout(() => { if (!document.querySelector('dialog[open], .wall-score[open]') && offset <= 60) void refresh({ quiet: true }); }, 60000);
  } catch (error) {
    if (load !== generation) return;
    status.hidden = false;
    rankHead.hidden = true;
    status.textContent = error.status === 503 ? 'Live rankings are temporarily unavailable.' : error.message;
    get('[data-sponsors]').replaceChildren();
    if (!heroLoaded) get('[data-hero-status]').textContent = 'Live rankings are temporarily unavailable.';
    void fallback(load);
  }
}

for (const button of document.querySelectorAll('[data-mode]')) {
  button.addEventListener('click', () => {
    mode = button.dataset.mode;
    for (const tab of document.querySelectorAll('[data-mode]')) tab.setAttribute('aria-pressed', String(tab === button));
    void refresh();
  });
}
for (const button of categoryButtons) {
  button.addEventListener('click', () => {
    category = button.dataset.category;
    for (const filter of categoryButtons) filter.setAttribute('aria-pressed', String(filter === button));
    void refresh();
  });
}
more.addEventListener('click', () => void refresh({ append: true }));
const payment = new URLSearchParams(location.search).get('payment');
if (payment === 'success') {
  get('.wall-hero').after(el('p', { class: 'wall-note', role: 'status' }, 'Checkout complete. Your listing or wallet updates after Stripe confirms the payment.'));
} else if (payment === 'canceled') {
  get('.wall-hero').after(el('p', { class: 'wall-note', role: 'status' }, 'Checkout was canceled.'));
}
void refresh();
