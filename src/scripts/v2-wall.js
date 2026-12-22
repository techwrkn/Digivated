import { accountData, ago, api, bar, breakdown, busy, buy, domain, el, icon, money, number, price, webUrl } from './v2-common.js';
import { upvoteButton } from './v2-upvote.js';

const get = selector => document.querySelector(selector);
const list = get('[data-leaderboard]');
const status = get('[data-board-status]');
const more = get('[data-more]');
const dialog = get('#wall-action');
const dialogBody = get('[data-action-body]');
const message = get('[data-action-message]');
const categoryButtons = [...document.querySelectorAll('[data-category]')];
const claim = get('[data-claim]');
const count = get('[data-countdown]');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const CATEGORY = { ai: 'AI', 'developer-tools': 'Developer tools', productivity: 'Productivity', design: 'Design', marketing: 'Marketing', business: 'Business', other: 'Other' };
const LAUNCH_POINTS = 10;
const LAUNCH_CENTS = 100;
const MIN_BOOST = 10;
const STEP = 5;

let mode = 'all';
let category = '';
let offset = 0;
let generation = 0;
let user;
let own;
let previousDay;
let unlock = null;
let loadTimer = 0;
let quote;
let leaders = [];        // All-time, uncategorised: powers the calculator and the mini wall.
let todayLeaders = [];
let leadersFull = false; // The first page was full, so ranks past it are unknown.
let boardLive = false;
let directory = [];
let boost = 0;

/* ---------- Pricing ---------- */

const cents = extra => LAUNCH_CENTS + extra * 10;
const boostFor = points => {
  const extra = Math.max(0, points - LAUNCH_POINTS);
  return extra > 0 ? Math.max(MIN_BOOST, extra) : 0;
};
/** Points a brand-new listing needs to take rank N (ties go to the older listing). */
const pointsToReach = (scores, rank) => (scores[rank - 1] ?? -1) + 1;
function landing(scores, points, full) {
  const ahead = scores.filter(score => score >= points).length;
  return full && ahead >= scores.length ? null : ahead + 1;
}
const scoresOf = items => items.map(item => Number(item.total_points) || 0);

/* ---------- Hero: calculator and claim ---------- */

function instant() { return claim.elements.launch.value === 'instant'; }

function renderCalculator() {
  const scores = scoresOf(leaders);
  const points = LAUNCH_POINTS + boost;
  const rank = boardLive ? landing(scores, points, leadersFull) : (quote?.instantRank ?? 1);
  const paid = cents(boost);
  const rankText = rank ? '#' + number(rank) : '#' + number(scores.length) + '+';

  get('[data-amount]').textContent = price(paid);
  get('[data-land]').textContent = rankText;
  get('[data-step="-1"]').disabled = boost === 0;

  const boostField = get('[data-boost-field]');
  boostField.disabled = !instant() || boost === 0;
  boostField.value = String(boost);

  const presets = [['start', 0]];
  for (const target of [10, 5, 3, 1]) {
    if (scores.length >= target) presets.push([target === 1 ? '#1' : 'top ' + target, boostFor(pointsToReach(scores, target))]);
  }
  const seen = new Set();
  get('[data-presets]').replaceChildren(...presets.filter(([, extra]) => !seen.has(extra) && seen.add(extra)).map(([label, extra]) => {
    const button = el('button', { type: 'button', 'aria-pressed': String(extra === boost) }, el('b', {}, price(cents(extra))), ' ' + label);
    button.addEventListener('click', () => { boost = extra; renderCalculator(); });
    return button;
  }));

  const cta = get('[data-launch-cta]');
  const summary = get('[data-launch-summary]');
  const foot = get('[data-claim-foot]');
  if (instant()) {
    cta.textContent = rank && boost ? 'Claim ' + rankText + ' for ' + price(paid) : 'Claim for ' + price(paid);
    summary.textContent = 'Live today with ' + number(points) + ' permanent points and a dofollow link.';
    foot.replaceChildren(boost
      ? '$1 launch, then a ' + number(boost) + '-point boost (' + price(boost * 10) + '). Points never expire. '
      : 'Paid places start at $1 and points never expire. ',
      el('b', { class: 'wall-c-free' }, 'Free'), ' listing is always available.');
  } else {
    cta.textContent = 'Join the free queue';
    summary.textContent = quote?.date ? 'Next free release · ' + formatDay(quote.date) + ' UTC' : 'Launch on the next open day.';
    foot.replaceChildren(el('b', { class: 'wall-c-free' }, 'Free'), ' listings are nofollow and stay up for 30 days. Upgrade to $1 anytime.');
  }
  claim.classList.toggle('is-free', !instant());
  renderMini();
}

function formatDay(date) {
  const time = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(time) ? new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : date;
}

claim.addEventListener('change', renderCalculator);
claim.querySelector('[name=launch][value=free]').addEventListener('click', openFreeQueue);

function openFreeQueue() {
  const date = el('strong', {}, quote?.date ? formatDay(quote.date) + ' UTC' : 'Checking the queue…');
  const usable = Number.isInteger(quote?.capacity) && quote.capacity > 0 && quote.capacity <= 20 &&
    Number.isInteger(quote.booked) && quote.booked >= 0 && quote.booked < quote.capacity;
  const slots = el('div', { class: 'wall-queue-slots', 'aria-hidden': 'true' });
  const availability = el('small');
  function update(result) {
    date.textContent = result?.date ? formatDay(result.date) + ' UTC' : 'Date temporarily unavailable';
    const {capacity, booked} = result || {};
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 20 ||
        !Number.isInteger(booked) || booked < 0 || booked >= capacity) return;
    slots.replaceChildren(...Array.from({length: capacity}, (_, index) =>
      el('i', { class: index < booked ? 'is-booked' : '', style: '--slot:' + index })));
    availability.textContent = number(capacity - booked) + ' of ' + number(capacity) + ' places open on this date';
  }
  if (usable) update(quote);
  const dismiss = el('button', { type: 'button', class: 'wall-btn wall-primary', onclick: () => {
    dialog.close();
    claim.requestSubmit();
  } }, 'Join the free queue');
  const paid = el('button', { type: 'button', class: 'wall-btn', onclick: () => {
    claim.elements.launch.value = 'instant';
    renderCalculator();
    dialog.close();
    get('[data-launch-cta]').focus();
  } }, 'Choose Instant Launch');
  openAction('Launch for free', [
    el('div', { class: 'wall-queue-date' }, el('span', {}, 'Next available launch'), date, slots, availability),
    el('p', {}, 'Five free spots open each UTC day. If a day fills up, we’ll automatically book the next available date. Your listing stays on The Floor for 30 days after launch.'),
    dismiss,
    el('div', { class: 'wall-queue-alternative' }, el('strong', {}, 'Go live today for $1'),
      el('p', {}, 'Start with 10 permanent points, a dofollow link, and a listing with no expiry.'), paid),
  ]);
  void api('/api/wall?view=queue').then(result => {
    quote = result;
    renderCalculator();
    update(result);
  }).catch(() => { if (!quote?.date) update(null); });
}
claim.addEventListener('input', event => { if (event.target.name === 'url') renderMini(); });
for (const button of document.querySelectorAll('[data-step]')) {
  button.addEventListener('click', () => {
    const direction = Number(button.dataset.step);
    if (direction > 0) boost = boost === 0 ? MIN_BOOST : boost + STEP;
    else boost = boost <= MIN_BOOST ? 0 : boost - STEP;
    if (!instant()) claim.elements.launch.value = 'instant';
    renderCalculator();
  });
}
claim.addEventListener('submit', event => {
  const field = claim.elements.url;
  const raw = field.value.trim();
  if (raw && !/^https?:\/\//i.test(raw)) field.value = 'https://' + raw;
  if (field.value && !field.checkValidity()) {
    event.preventDefault();
    field.reportValidity();
  }
});

/* ---------- Hero: the mini wall ---------- */

function typedDomain() {
  const raw = claim.elements.url.value.trim();
  return (raw && (domain(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw) || raw)) || 'yourproduct.com';
}

function renderMini() {
  const target = get('[data-mini-list]');
  const points = LAUNCH_POINTS + (instant() ? boost : 0);
  const ghost = rank => el('li', { class: 'wall-mini-row is-ghost' },
    el('span', { class: 'wall-mini-rank' }, rank ? '#' + number(rank) : 'next'),
    el('span', { class: 'wall-icon wall-icon-plus', 'aria-hidden': 'true' }, '+'),
    el('span', { class: 'wall-mini-body' }, el('b', {}, typedDomain()), el('small', {}, instant() ? 'launching now' : 'free queue')),
    el('span', { class: 'wall-mini-pts' }, instant() ? number(points) + ' pts' : 'queued'));

  if (boardLive) {
    const scores = scoresOf(leaders);
    const rank = instant() ? landing(scores, points, leadersFull) : null;
    const top = leaders.slice(0, 5);
    const scale = Math.max(scores[0] || 0, points, 1);
    // Rows the preview would pass move down one place, so ranks never repeat.
    const rows = top.map(item => el('li', { class: 'wall-mini-row' },
      el('span', { class: 'wall-mini-rank' }, '#' + number(rank && item.rank >= rank ? item.rank + 1 : item.rank)),
      icon(item.name, item.logo_url),
      el('span', { class: 'wall-mini-body' }, el('a', { href: '/p/' + encodeURIComponent(item.slug) }, item.name), bar(item, scale)),
      el('span', { class: 'wall-mini-pts' }, number(item.total_points) + ' pts')));
    const at = rank && rank <= 5 ? rank - 1 : rows.length;
    rows.splice(at, 0, ghost(rank));
    target.replaceChildren(...rows.slice(0, 6));
    get('[data-mini-caption]').textContent = 'live · all-time';
    return;
  }
  const recent = directory.slice(0, 4).map(item => el('li', { class: 'wall-mini-row' },
    el('span', { class: 'wall-mini-rank' }, 'new'),
    icon(item.name, item.image),
    el('span', { class: 'wall-mini-body' }, el('a', { href: webUrl(item.pageUrl) || '/' }, item.name), el('small', {}, item.category || 'Just listed')),
    el('span', { class: 'wall-mini-pts' }, ago(item.publishedAt || item.date))));
  if (!recent.length) return;
  target.replaceChildren(ghost(1), ...recent);
  get('[data-mini-caption]').textContent = 'latest launches';
}

/* ---------- Countdown ---------- */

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

/* ---------- Dialogs ---------- */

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
    openAction(title, [
      el('p', {}, text),
      el('p', {}, 'Sponsor slots link to one of your live listings. Launch a product first.'),
      el('a', { class: 'wall-btn wall-primary', href: '/#claim' }, 'Take a spot'),
    ]);
    return;
  }
  const follow = el('input', { type: 'checkbox' });
  openAction(title, [
    el('p', {}, text), picker,
    kind === 'sponsor_slot' ? el('label', { class: 'wall-check' }, follow, ' Add a dofollow link · +$2/week') : null,
    actionButton('Continue to checkout', () => buy(kind, { listing: picker.value, dofollow: follow.checked })),
  ].filter(Boolean));
}
const bookSponsor = () => listingOffer('Book a sponsor slot', 'sponsor_slot', 'A week above The Floor for $3. Each eligible visitor from your ad earns your project a point for 30 days.');
get('[data-sponsor]').addEventListener('click', bookSponsor);

/* ---------- Leaderboard ---------- */

// The maker's avatar and @handle. A claimed handle opens that person's profile.
function makerChip(maker) {
  const children = [icon(maker.name, maker.logo_url), '@' + maker.handle];
  return maker.url
    ? el('a', { class: 'wall-handle', href: maker.url, title: 'See ' + maker.name + '’s profile' }, ...children)
    : el('span', { class: 'wall-handle' }, ...children);
}

const value = listing => Number(listing?.[mode === 'today' ? 'today_points' : 'total_points'] || 0);
const older = (left, right) => !!left && (Date.parse(left.created_at) < Date.parse(right.created_at) ||
  (Date.parse(left.created_at) === Date.parse(right.created_at) && left.id < right.id));

function commerce(item) {
  const control = el('button', { type: 'button', class: 'wall-take' });
  const itemValue = value(item);
  const ownValue = value(own);
  const tieWins = older(own, item);
  const gap = itemValue - ownValue;
  const needed = Math.max(1, gap + (tieWins ? 0 : 1));
  const isDefense = item.owned;
  const canSnipe = own && !isDefense && item.id !== own.id && gap >= 0 && gap < 10 && !(gap === 0 && tieWins);
  const directAmount = Math.max(10, needed);
  const alreadyAhead = own && (gap < 0 || (gap === 0 && tieWins));
  // A visitor without a listing launches ($1, 10 pts) and boosts the rest.
  const newcomerCents = cents(boostFor(itemValue + 1));

  if (isDefense) {
    control.textContent = 'Defend your place';
    control.classList.add('is-own');
    control.addEventListener('click', () => {
      const points = el('input', { type: 'number', value: 10, min: 10, max: 10000, step: 1, 'aria-label': 'Defense points' });
      const total = el('output', {}, money(100));
      points.addEventListener('input', () => { total.textContent = money(Math.max(10, Number(points.value) || 10) * 10); });
      openAction('Defend ' + item.name, [
        el('p', {}, 'Add permanent points at $0.10 each. Direct boosts start at 10 points.'),
        el('div', { class: 'wall-inline-field' }, points, el('span', {}, 'pts · '), total),
        actionButton('Buy points', () => buy('boost', { listing: item.id, points: Number(points.value) })),
        el('div', { class: 'wall-upsell' },
          el('div', {}, el('b', {}, 'Always on Today'), el('small', {}, '+1 permanent point every day at 00:01 UTC')),
          actionButton('$3/month', () => buy('always_on_today', { listing: item.id }), 'wall-btn')),
        !item.is_dofollow ? el('div', { class: 'wall-upsell' },
          el('div', {}, el('b', {}, 'Dofollow link'), el('small', {}, 'Instant Launch adds 10 points and removes the 30-day expiry')),
          actionButton('$1', () => buy('instant_launch', { listing: item.id }), 'wall-btn')) : null,
      ].filter(Boolean));
    });
  } else if (canSnipe) {
    control.textContent = 'Snipe +' + needed + ' pts';
    control.classList.add('is-snipe');
    control.addEventListener('click', () => {
      unlock = crypto.randomUUID();
      openAction('Pass ' + item.name, [
        el('p', {}, 'Spend ' + needed + ' pts from your wallet to move ' + own.name + ' ahead of #' + item.rank + '.'),
        actionButton('Spend ' + needed + ' pts · ' + money(needed * 10), async () => {
          await api('/api/wallet/snipe', { auth: true, body: {
            listing: own.id, competitor: item.slug, points: needed, today: mode === 'today', requestId: unlock,
          } });
          dialog.close();
          await refresh();
        }),
        actionButton('Pay by card instead · ' + money(directAmount * 10), () => buy('boost', { listing: own.id, points: directAmount }), 'wall-btn'),
      ]);
    });
  } else if (alreadyAhead) {
    control.textContent = 'You’re ahead';
    control.classList.add('is-quiet');
    control.addEventListener('click', () => location.assign('/p/' + encodeURIComponent(item.slug)));
  } else {
    const label = own ? money(directAmount * 10) : price(newcomerCents);
    control.textContent = (item.rank === 1 ? 'Take #1 · ' : 'Pass #' + number(item.rank) + ' · ') + label;
    control.addEventListener('click', () => {
      if (!own) {
        boost = boostFor(itemValue + 1);
        if (mode !== 'all') boost = boostFor(Number(item.total_points) + 1);
        claim.elements.launch.value = 'instant';
        renderCalculator();
        get('#claim').scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'center' });
        claim.elements.url.focus({ preventScroll: true });
        return;
      }
      if (directAmount > 10000) {
        openAction('Boost your listing', [el('p', {}, 'This rank needs more than 10,000 points. Add points from your listing’s Defend controls.')]);
        return;
      }
      openAction('Boost ' + own.name, [
        el('p', {}, 'Add ' + number(directAmount) + ' permanent points for ' + money(directAmount * 10) + ' to pass ' + item.name + '.'),
        actionButton('Continue to checkout', () => buy('boost', { listing: own.id, points: directAmount })),
      ]);
    });
  }
  return control;
}

function row(item, scale) {
  const points = value(item);
  const expires = Number(item.expiring_7d_points) || 0;
  const pass = Math.max(10, Number(item.total_points) - expires - Number(own?.total_points || 0) + (older(own, item) ? 0 : 1));
  const passNow = Math.max(10, Number(item.total_points) - Number(own?.total_points || 0) + (older(own, item) ? 0 : 1));
  const subscribed = Number(item.subscription) > 0;

  const title = el('h3', {},
    el('a', { href: '/p/' + encodeURIComponent(item.slug) }, item.name),
    Number(item.badge) > 0 ? el('span', { class: 'wall-verified', title: 'Verified site badge' }, check()) : null,
    item.is_founding_maker ? el('span', { class: 'wall-chip is-founder' }, 'Founding Maker') : null,
    subscribed ? el('span', { class: 'wall-chip is-daily' }, 'Always on Today') : null);
  const meta = el('p', { class: 'wall-meta' },
    item.category_slug ? el('span', { class: 'wall-meta-cat' }, CATEGORY[item.category_slug] || item.category_slug) : null,
    el('span', {}, ago(item.created_at)),
    makerChip(item.maker),
    item.rating_count >= 3 ? el('span', {}, '★ ' + Number(item.rating_avg).toFixed(1) + ' (' + number(item.rating_count) + ')') : null,
    el('a', { href: '/p/' + encodeURIComponent(item.slug) }, 'See details'));
  const parts = el('p', { class: 'wall-parts' },
    el('span', { class: 'wall-part' }, el('b', {}, number(item.outbound_clicks)), Number(item.outbound_clicks) === 1 ? ' click' : ' clicks'),
    item.lifetime_points > item.total_points ? el('span', { class: 'wall-part' }, el('b', {}, number(item.lifetime_points)), ' lifetime pts') : null,
    el('span', { class: 'wall-part is-bought' }, el('b', {}, number(item.purchased)), ' bought'),
    Number(item.subscription) ? el('span', { class: 'wall-part is-daily' }, el('b', {}, number(item.subscription)), ' daily') : null,
    el('span', { class: 'wall-part is-earned' }, el('b', {}, number(item.earned)), ' earned', expires ? el('small', {}, ' −' + number(expires) + ' in 7d') : null),
    Number(item.badge) ? el('span', { class: 'wall-part is-bonus' }, el('b', {}, number(item.badge)), ' bonus') : null);

  const score = el('details', { class: 'wall-score' },
    el('summary', { 'aria-label': number(points) + ' points. Show score breakdown.' },
      el('strong', {}, number(points)), el('span', {}, ' pts')),
    el('div', { class: 'wall-pop' }, el('p', {}, 'Score breakdown'), breakdown(item)));
  const paid = Number(item.purchased) * 10;
  // An upvote is one earned point: move this row's own numbers now, the ranks follow on the next refresh.
  const upvote = upvoteButton(item, { onChange: result => {
    item.earned = Number(item.earned) + Number(result.upvotes) - Number(item.upvotes);
    Object.assign(item, result);
    const total = score.querySelector('strong');
    total.textContent = number(value(item));
    total.classList.remove('is-bump'); void total.offsetWidth; total.classList.add('is-bump');
    score.querySelector('summary').setAttribute('aria-label', number(value(item)) + ' points. Show score breakdown.');
    score.querySelector('.wall-breakdown').replaceWith(breakdown(item));
    parts.querySelector('.is-earned b').textContent = number(item.earned);
    line.querySelector('.wall-bar').replaceWith(bar(item, scale));
  } });

  const line = el('li', { class: 'wall-row' + (item.rank <= 3 && mode === 'all' && !category ? ' is-top is-top-' + item.rank : '') + (item.owned ? ' is-own' : '') },
    el('span', { class: 'wall-rank' }, '#' + number(item.rank)),
    icon(item.name, item.logo_url),
    el('div', { class: 'wall-row-body' }, title,
      item.tagline ? el('p', { class: 'wall-tagline' }, item.tagline) : null,
      meta, parts, bar(item, scale)),
    el('div', { class: 'wall-row-side' }, score,
      el('span', { class: 'wall-paid' }, paid ? price(paid) + ' paid' : '$0 paid'),
      commerce(item), upvote),
    expires > 0 ? el('p', { class: 'wall-expiry' },
      el('span', { 'aria-hidden': 'true' }, '◷ '),
      '−' + number(expires) + ' pts expire within 7 days',
      item.owned ? ' · defend to keep your place' : el('span', {}, ' · pass it then for ', el('b', {}, money(pass * 10)), ' (' + money(passNow * 10) + ' now)')) : null);
  return line;
}

function check() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="m5.3 8.2 1.8 1.8 3.6-3.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>';
  return svg;
}

function divider(label) {
  return el('li', { class: 'wall-divider', role: 'presentation' }, el('span', {}, label));
}

function slotInvite() {
  return el('li', { class: 'wall-invite' }, el('a', { href: '#claim' }, el('span', { 'aria-hidden': 'true' }, '+'), ' Your product here · from ', el('b', {}, '$1')));
}

function renderRows(items, append) {
  const scale = Math.max(1, ...items.map(value), ...(append ? [] : [0]));
  const nodes = [];
  for (const item of items) {
    nodes.push(row(item, mode === 'all' ? Math.max(scale, Number(leaders[0]?.total_points) || 0) : scale));
    if (!category) {
      if (item.rank === 3 && items.length > 3) nodes.push(divider('Top 3'));
      if (item.rank === 10) nodes.push(divider('Top 10'), slotInvite());
    }
  }
  if (!append && items.length && items.length < 10) nodes.push(slotInvite());
  if (!append) list.replaceChildren(...nodes);
  else list.append(...nodes);
}

/* ---------- Sponsors ---------- */

function renderSponsors(sponsors) {
  const bySlot = new Map(sponsors.map(sponsor => [Number(sponsor.slot_position), sponsor]));
  get('[data-sponsors]').replaceChildren(...Array.from({ length: 10 }, (_, index) => {
    const sponsor = bySlot.get(index + 1);
    if (!sponsor) {
      const open = el('button', { type: 'button', class: 'wall-sponsor-slot is-open' }, el('span', { 'aria-hidden': 'true' }, '+'), 'Your ad here');
      open.addEventListener('click', bookSponsor);
      return open;
    }
    const destination = webUrl(sponsor.target_url);
    const link = el('a', {
      class: 'wall-sponsor-slot', href: destination || '#', title: sponsor.tagline,
      rel: sponsor.is_dofollow ? 'noopener' : 'sponsored nofollow noopener', target: '_blank',
    }, icon(sponsor.advertiser_name, sponsor.logo_url), el('b', {}, sponsor.advertiser_name), el('small', {}, sponsor.tagline));
    if (destination && sponsor.id) {
      const recordClick = event => {
        if (!event.isTrusted || event.defaultPrevented || event.button > 1) return;
        void fetch('/api/wall?view=sponsor-click', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sponsor: sponsor.id }), keepalive: true,
        }).catch(() => {});
      };
      link.addEventListener('click', recordClick);
      link.addEventListener('auxclick', recordClick);
    }
    return link;
  }));
}

/* ---------- Discovery streak ---------- */

function renderStreak() {
  if (!user) return;
  const streak = user.streak;
  const visited = streak.visited_today_ids || [];
  const rated = streak.rated_today_ids || [];
  const completed = streak.last_completed_date === new Date().toISOString().slice(0, 10);
  const day = completed ? (streak.current_day === 1 ? 30 : streak.current_day - 1) : streak.current_day;
  const area = get('[data-streak-body]');
  get('[data-streak-progress]').replaceChildren(
    el('span', { class: 'wall-streak-day' }, 'Day ' + day + '/30'),
    el('span', { class: 'wall-dots', 'aria-label': visited.length + ' of 5 visited today' },
      ...[0, 1, 2, 3, 4].map(n => el('i', { class: n < visited.length ? 'is-done' : '' }))),
    el('span', {}, visited.length + '/5 today'));
  const feedback = el('p', { class: 'wall-note', role: 'status' });
  const items = user.assigned.map(product => {
    const visitedProduct = visited.includes(product.id);
    const visit = el('a', { href: '/api/ref/' + product.slug, target: '_blank', rel: 'noopener' }, product.name + ' ↗');
    visit.addEventListener('click', async () => {
      try {
        await api('/api/discovery-streak', { auth: true, body: { listing: product.id, mode: 'visit' } });
        user = await accountData({ refresh: true });
        renderStreak();
      } catch (error) { feedback.textContent = error.message; }
    });
    const stars = el('select', { 'aria-label': 'Rate ' + product.name },
      el('option', { value: '' }, 'Rate it · +1 pt'), ...[5, 4, 3, 2, 1].map(n => el('option', { value: n }, '★ ' + n)));
    stars.addEventListener('change', () => busy(stars, feedback, async () => {
      if (!stars.value) return;
      await api('/api/discovery-streak', { auth: true, body: { listing: product.id, mode: 'rating', rating: Number(stars.value) } });
      user = await accountData({ refresh: true });
      renderStreak();
    }));
    return el('li', { class: visitedProduct ? 'is-done' : '' }, el('i', { 'aria-hidden': 'true' }, visitedProduct ? '✓' : ''), visit,
      visitedProduct && (rated.includes(product.id) ? el('small', {}, 'Rated') : stars));
  });
  const freeze = el('button', { class: 'wall-btn', type: 'button', onclick: () => busy(freeze, feedback, () => buy('streak_freeze')) }, 'Freeze 7 days · $0.50');
  area.replaceChildren(
    items.length ? el('ul', {}, items) : el('p', {}, 'Your five daily products appear once other makers have live listings.'),
    el('div', { class: 'wall-streak-foot' },
      el('span', {}, streak.frozen_until ? 'Frozen until ' + streak.frozen_until + ' UTC' : 'Complete 30 days to bank your bonus points.'),
      freeze),
    feedback,
  );
}

/* ---------- Fallback: real launches when live scores are unavailable ---------- */

async function loadDirectory() {
  try {
    const data = await api('/api/projects');
    if (data.items?.length) return data.items;
  } catch { /* Try the public directory mirror. */ }
  return (await api('/api/wall?view=directory')).items ?? [];
}

function directoryRow(item) {
  const href = webUrl(item.pageUrl) || '/projects';
  return el('li', { class: 'wall-row is-directory' },
    el('span', { class: 'wall-rank is-new' }, 'new'),
    icon(item.name, item.image),
    el('div', { class: 'wall-row-body' },
      el('h3', {}, el('a', { href }, item.name)),
      item.description ? el('p', { class: 'wall-tagline' }, item.description) : null,
      el('p', { class: 'wall-meta' },
        item.category ? el('span', { class: 'wall-meta-cat' }, item.category) : null,
        el('span', {}, ago(item.publishedAt || item.date)),
        item.url ? el('span', { class: 'wall-domain' }, domain(item.url)) : null,
        item.creator ? el('span', {}, 'by ' + item.creator) : null)),
    el('div', { class: 'wall-row-side' },
      el('a', { class: 'wall-take is-quiet', href }, 'View ↗')));
}

async function fallback(load) {
  directory = await loadDirectory().catch(() => []);
  if (load !== generation) return;
  renderMini();
  if (!directory.length) {
    setPulse('Totals temporarily unavailable.');
    status.replaceChildren(el('b', {}, 'The Floor is warming up.'), ' Live scores will appear here shortly. ', el('a', { href: '/projects' }, 'Browse the project directory →'));
    return;
  }
  setPulse(directory.length + (directory.length >= 25 ? '+' : '') + ' products listed');
  status.replaceChildren(el('b', {}, 'Live scores are syncing.'), ' Here are the latest launches in the meantime. Claim your place now: the first paid listings take the top spots.');
  const items = directory.slice(0, 20);
  list.replaceChildren(...items.map(directoryRow), slotInvite());
  if (directory.length > 20) list.append(el('li', { class: 'wall-invite is-link' }, el('a', { href: '/projects' }, 'See all ' + number(directory.length) + (directory.length >= 25 ? '+' : '') + ' products →')));
}

function setPulse(listed) {
  const note = get('[data-pulse-listed]');
  note.textContent = listed;
  note.hidden = false;
  get('.wall-pulse-grid').hidden = true;
}

async function refreshTotals(load) {
  const { stats } = await api('/api/wall?view=stats').catch(() => ({}));
  if (load !== generation) return;
  if (![stats?.products, stats?.clicks, stats?.points].every(Number.isSafeInteger)) {
    if (get('.wall-pulse-grid').hidden) setPulse('Totals temporarily unavailable.');
    return;
  }
  get('[data-pulse-listed]').hidden = true;
  get('.wall-pulse-grid').hidden = false;
  document.querySelectorAll('[data-pulse-stat]').forEach((field, index) => {
    const value = number(stats[field.dataset.pulseStat]);
    if (field.textContent === value) return;
    field.textContent = value;
    // Only a number that changed settles into place.
    if (!reduceMotion.matches) field.animate?.([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 900, delay: index * 140, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
  });
}

/* ---------- Loading ---------- */

async function loadLeaders() {
  const [all, today] = await Promise.all([api('/api/wall?mode=all'), api('/api/wall?mode=today').catch(() => ({ listings: [] }))]);
  leaders = all.listings;
  todayLeaders = today.listings;
  leadersFull = leaders.length >= 60;
  boardLive = true;
  const firstAll = price(cents(boostFor(pointsToReach(scoresOf(leaders), 1))));
  const firstToday = price(cents(boostFor((Number(todayLeaders[0]?.today_points) || 0) + 1)));
  get('[data-all-caption]').textContent = number(leaders.length) + (leadersFull ? '+' : '') + ' products · #1 costs ' + firstAll;
  get('[data-today-caption]').textContent = ' · #1 costs ' + firstToday;
  renderCalculator();
}

async function refresh({ append = false, quiet = false } = {}) {
  const load = ++generation;
  if (!append) offset = 0;
  if (!quiet && !append) {
    list.replaceChildren(...Array.from({ length: 4 }, () => el('li', { class: 'wall-row is-skeleton', 'aria-hidden': 'true' }, el('span', { class: 'wall-rank' }), el('span', { class: 'wall-icon' }), el('div', { class: 'wall-row-body' }, el('i'), el('i')))));
    status.hidden = true;
  }
  if (!append) more.hidden = true;
  const query = new URLSearchParams({ mode, category, offset: String(offset) });
  try {
    const [data, current] = await Promise.all([api('/api/wall?' + query, { auth: true }), accountData({ refresh: !append })]);
    if (load !== generation) return;
    user = current;
    own = user?.listings?.filter(item => item.status === 'active').sort((a, b) => value(b) - value(a) || Date.parse(a.created_at) - Date.parse(b.created_at))[0];
    renderStreak();
    renderRows(data.listings, append);
    status.hidden = append || data.listings.length > 0;
    if (!status.hidden) {
      status.replaceChildren(...(mode === 'today'
        ? [el('b', {}, 'Nobody has scored today yet.'), ' The first point after midnight UTC takes #1. ']
        : [el('b', {}, 'The Floor is open.'), ' Be the first product on it. ']),
      el('a', { href: '#claim' }, 'Claim #1 for $1 →'));
    }
    more.hidden = data.listings.length < 60;
    offset += data.listings.length;
    renderSponsors(data.sponsors);
    if (!append) void refreshTotals(load);
    clearTimeout(loadTimer);
    loadTimer = setTimeout(() => {
      if (!document.querySelector('dialog[open], .wall-score[open]') && offset <= 60) void refresh({ quiet: true });
    }, 60000);
  } catch (error) {
    if (load !== generation) return;
    status.hidden = false;
    list.replaceChildren();
    if (error.status !== 503) status.textContent = error.message;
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
if (payment) {
  const toast = el('p', { class: 'wall-toast', role: 'status' }, payment === 'success'
    ? 'Checkout complete. Your listing or wallet updates as soon as the payment is confirmed.'
    : 'Checkout was canceled. Nothing was charged.');
  get('.wall-hero').before(toast);
}

renderCalculator();
void api('/api/wall?view=queue').then(result => {
  quote = result;
  if (quote?.date) get('[data-free-label]').textContent = formatDay(quote.date);
  renderCalculator();
}).catch(() => {});
void loadLeaders().catch(() => { /* The leaderboard request shows the fallback. */ });
void refresh();

/* ---------- Hero: animated walkthrough ----------
   Plays on the "yourproduct.com" preview row only: bonus points pop in, the
   score ticks up and the row overtakes the ones above it. Real rows are never
   changed, and the card resets to the live preview after each loop. */
const motionOk = matchMedia('(prefers-reduced-motion: no-preference)');
const miniCard = get('.wall-mini-card');
const miniSteps = [...document.querySelectorAll('.wall-mini-steps li')];
const miniLead = get('.wall-mini-lead');
const leadText = [
  ['List it.', ' Free in the daily queue, or $1 to go live today.'],
  ['Share your link.', ' Each visitor it brings is +1, and +5 if they make a purchase.'],
  ['Climb.', ' Points stack up and your row overtakes the one above.'],
];
let demoRun = 0, demoVisible = false, demoIdle;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const ptsOf = row => Number((row?.querySelector('.wall-mini-pts')?.textContent || '').replace(/\D/g, '')) || 0;

function demoStep(index) {
  miniSteps.forEach((li, n) => li.classList.toggle('is-active', n === index));
  if (!miniLead) return;
  miniLead.classList.add('is-swapping');
  setTimeout(() => {
    miniLead.replaceChildren(el('b', {}, leadText[index][0]), leadText[index][1]);
    miniLead.classList.remove('is-swapping');
  }, 180);
}

function fly(row, label, kind = '') {
  const chip = el('span', { class: 'wall-chip-fly ' + kind, 'aria-hidden': 'true' }, label);
  chip.addEventListener('animationend', () => chip.remove());
  row.append(chip);
}

function tween(node, from, to, ms) {
  node.classList.remove('is-bump'); void node.offsetWidth; node.classList.add('is-bump');
  return new Promise(resolve => {
    const start = performance.now();
    const frame = now => {
      const t = Math.min(1, (now - start) / ms);
      node.textContent = number(Math.round(from + (to - from) * (1 - (1 - t) ** 3))) + ' pts';
      if (t < 1) requestAnimationFrame(frame); else resolve();
    };
    requestAnimationFrame(frame);
  });
}

// FLIP: swap the preview row with the row above it, then glide both into place.
function overtake(row, above) {
  const rows = [row, above], before = rows.map(r => r.getBoundingClientRect().top);
  row.parentNode.insertBefore(row, above);
  const rankA = row.querySelector('.wall-mini-rank'), rankB = above.querySelector('.wall-mini-rank');
  [rankA.textContent, rankB.textContent] = [rankB.textContent, rankA.textContent];
  rows.forEach((r, i) => { r.classList.remove('is-moving'); r.style.transform = `translateY(${before[i] - r.getBoundingClientRect().top}px)`; });
  void row.offsetWidth;
  rows.forEach(r => { r.classList.add('is-moving'); r.style.transform = ''; });
  setTimeout(() => rows.forEach(r => r.classList.remove('is-moving')), 650);
}

async function playDemo() {
  const run = ++demoRun;
  const alive = () => run === demoRun && demoVisible && motionOk.matches && !document.hidden;
  await pause(1400);
  while (alive()) {
    const row = get('[data-mini-list] .is-ghost');
    const pts = row?.querySelector('.wall-mini-pts');
    if (!row || !pts) { await pause(1500); continue; }
    demoStep(0);
    row.classList.add('is-spot');
    await pause(1700); if (!alive()) break;
    demoStep(1);
    let score = ptsOf(row);
    for (const [gain, label, kind] of [[1, '+1 visitor'], [1, '+1 visitor'], [5, '+5 referred buy', 'is-big'], [2, '+2 review', 'is-review']]) {
      fly(row, label, kind);
      await tween(pts, score, score += gain, 420);
      await pause(520); if (!alive()) break;
    }
    if (!alive()) break;
    demoStep(2);
    for (let climbs = 0; climbs < 2 && alive(); climbs += 1) {
      const above = row.previousElementSibling;
      if (!above || above.classList.contains('is-skeleton') || !above.querySelector('.wall-mini-rank')) break;
      const need = ptsOf(above) + 1 - score;
      if (need > 0) {
        fly(row, `+${number(need)} pts · ${price(need * 10)}`, 'is-bought');
        await tween(pts, score, score += need, 650);
      }
      overtake(row, above);
      await pause(1400);
    }
    await pause(1600); if (!alive()) break;
    row.classList.remove('is-spot');
    renderMini();
    demoStep(1);
    await pause(3200);
  }
  // Left mid-story (scrolled away, tab hidden): put the live preview back.
  if (get('[data-mini-list] .is-ghost.is-spot')) { renderMini(); demoStep(1); }
}

function stopDemo(restart = true) {
  const playing = get('[data-mini-list] .is-ghost.is-spot');
  if (playing) renderMini();
  demoRun += 1;
  if (playing || !miniSteps[1].classList.contains('is-active')) demoStep(1);
  clearTimeout(demoIdle);
  if (restart) demoIdle = setTimeout(() => { if (demoVisible) void playDemo(); }, 8000);
}

if (miniCard && miniSteps.length === 3 && 'IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => {
    const was = demoVisible;
    demoVisible = entry.isIntersecting;
    if (demoVisible && !was) void playDemo();
    if (!demoVisible) demoRun += 1;
  }, { threshold: 0.4 }).observe(miniCard);
  for (const type of ['input', 'focusin', 'pointerdown']) claim.addEventListener(type, () => stopDemo());
  document.addEventListener('visibilitychange', () => { if (!document.hidden && demoVisible) void playDemo(); });
}

/* ---------- Gentle scroll reveals ---------- */
if (motionOk.matches && 'IntersectionObserver' in window) {
  const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add('is-in'); reveal.unobserve(entry.target); }
  }, { rootMargin: '0px 0px -8% 0px' });
  for (const node of document.querySelectorAll('.wall-sponsors, .wall-streak, .wall-board')) {
    if (node.getBoundingClientRect().top > innerHeight) { node.classList.add('wall-reveal'); reveal.observe(node); }
  }
}
