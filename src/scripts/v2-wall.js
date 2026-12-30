import { accountData, ago, api, bar, breakdown, BUCKETS, busy, buy, domain, el, icon, metricLabel, money, number, price, webUrl } from './v2-common.js';
import { setRank } from './rank-mark.js';
import { burst } from './burst.js';
import { roll } from './text-motion.js';
import { upvoteButton } from './v2-upvote.js';
import { trackPurchaseFromUrl } from './purchase-tracking.js';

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
const MAX_BOOST = 10000;
const amount = get('[data-amount]');

function typedBoost() {
  const text = amount.value.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{0,2})?$/.test(text)) return null;
  const total = Math.round(Number(text) * 100);
  const extra = (total - LAUNCH_CENTS) / 10;
  return Number.isInteger(extra) && (extra === 0 || (extra >= MIN_BOOST && extra <= MAX_BOOST)) ? extra : null;
}

function syncAmount() {
  amount.value = (cents(boost) / 100).toFixed(2);
  amount.setCustomValidity('');
}

function updateTypedAmount() {
  const extra = typedBoost();
  amount.setCustomValidity(extra === null ? 'Enter $1.00, or $2.00 to $1,001.00 in $0.10 increments.' : '');
  if (extra !== null) {
    boost = extra;
    renderCalculator();
  }
}


let mode = 'all';
let category = '';
const VISIBLE_PAGE_SIZE = 12;
let offset = 0;
let generation = 0;
let user;
let own;
let previousDay;
let unlock = null;
let loadTimer = 0;
let quote;
let leaders = [];        // All-time, uncategorised: powers the calculator.
let todayLeaders = [];
let leadersFull = false; // The first page was full, so ranks past it are unknown.
let boardLive = false;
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

/* Keep existing /#claim links and the pass-a-rank calculator in one flow. */
const rankOptions = claim.querySelector('.rank-options');
const launchTrigger = get('.start-launch');
const pricing = get('.launch-pricing');
pricing.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    pricing.open = false;
    pricing.querySelector('summary').focus();
  }
});
for (const plan of pricing.querySelectorAll('[data-plan]')) {
  plan.addEventListener('click', () => {
    boost = 0;
    rankOptions.open = false;
    claim.elements.launch.value = plan.dataset.plan;
    renderCalculator();
    if (!instant()) void refreshQueue();
    launchTrigger.click();
  });
}
function closeLaunch() {
  claim.hidden = true;
  launchTrigger.setAttribute('aria-expanded', 'false');
  if (location.hash === '#claim') history.replaceState(history.state, '', location.pathname + location.search);
  launchTrigger.focus();
}
claim.querySelector('.close-launch').addEventListener('click', closeLaunch);
claim.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeLaunch();
});
function showLaunch() {
  pricing.open = false;
  if (dialog.open) dialog.close();
  claim.hidden = false;
  launchTrigger.setAttribute('aria-expanded', 'true');
  claim.elements.url.focus({ preventScroll: true });
  claim.scrollIntoView({ block: 'center' });
}
addEventListener('hashchange', () => { if (location.hash === '#claim') showLaunch(); else if (!claim.hidden) closeLaunch(); });
document.addEventListener('click', event => {
  const link = event.target.closest('a[href="#claim"], a[href="/#claim"]');
  if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  link.closest('[popover]:popover-open')?.hidePopover();
  if (location.hash !== '#claim') history.pushState(history.state, '', '#claim');
  showLaunch();
});

/* Read the same newest-first page as Products, without a second ranking algorithm. */
async function showRecent() {
  try {
    const response = await fetch('/products', { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return;
    const template = document.createElement('template');
    template.innerHTML = await response.text();
    const links = [];
    for (const card of template.content.querySelectorAll('[data-product-results] .product-card')) {
      const name = card.querySelector('h3 a')?.textContent;
      const slug = card.dataset.slug;
      if (!name || !slug) continue;
      const image = card.querySelector('.wall-icon img')?.getAttribute('src');
      links.push(el('a', { href: '/p/' + encodeURIComponent(slug) }, icon(name, image),
        el('span', {}, el('b', {}, name), el('small', {}, card.querySelector('.product-foot a')?.textContent || ''))));
      if (links.length === 5) break;
    }
    if (links.length) get('[data-new-products]').replaceChildren(...links);
  } catch { /* The directory link remains available. */ }
}


function instant() { return claim.elements.launch.value === 'instant'; }

function renderCalculator() {
  const scores = scoresOf(leaders);
  const points = LAUNCH_POINTS + boost;
  const rank = boardLive ? landing(scores, points, leadersFull) : (quote?.instantRank ?? 1);
  const paid = cents(boost);
  const rankText = rank ? '#' + number(rank) : '#' + number(scores.length) + '+';

  if (document.activeElement !== amount && amount.validity.valid) syncAmount();
  // Free launches join the queue, so the tile shows the day they go live instead of a rank.
  const day = !instant() && quote?.date ? formatDay(quote.date) : '';
  get('[data-land-label]').textContent = instant() ? 'Your rank' : 'Launch';
  get('[data-entry-points]').textContent = instant() ? number(points) + ' pts' : 'Free';
  get('[data-land]').textContent = instant() ? rankText : day || 'the next open day';
  get('[data-land-tile]').classList.toggle('is-date', !instant());
  get('[data-land-date]').textContent = day || 'Next slot';
  if (instant()) setRank(get('[data-land-mark]'), rankText);
  climb(instant() ? rank : null, instant() ? rankText : '');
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
    button.addEventListener('click', () => { boost = extra; syncAmount(); renderCalculator(); });
    return button;
  }));

  const cta = get('[data-launch-cta] [data-roll]');
  const cost = get('[data-launch-price]');
  cost.hidden = !instant();
  const summary = get('[data-launch-summary]');
  const foot = get('[data-claim-foot]');
  if (instant()) {
    roll(cta, 'Launch My Product');
    roll(cost, price(paid));
    summary.textContent = number(points) + ' permanent points and a dofollow link.';
    foot.textContent = boost ? '$1 launch + ' + price(boost * 10) + ' for ' + number(boost) + ' extra points.' : '';
  } else {
    roll(cta, 'Join free queue');
    summary.replaceChildren('30 days on The Floor.', el('span', { class: 'wall-claim-perk' },
      el('a', { href: '/badges' }, 'Verify your badge'), ' for a free dofollow link.'));
    foot.textContent = 'Up to 3 active or queued projects free. Additional projects cost $5 each.';
  }
  claim.classList.toggle('is-free', !instant());
}

/* The hero is the logo's own story: a row of Ds, each one a product, and yours lifting off to the rank it would take.
   The levels beside it are the live top of The Floor. Paying more flies it higher, and what it passes makes room below. */
const climbers = new Map();
const stage = get('[data-stage]');
const yourName = () => domain(webUrl(claim.elements.url.value.trim().replace(/^(?!https?:\/\/)/i, 'https://')) || '');
const nameLanding = () => { get('[data-climb-name]').textContent = yourName(); };
function climb(rank, label) {
  nameLanding();
  // Until the board is here there is no rank to show, so the D waits on the ground instead of flying to a guess.
  if (!boardLive) return;
  const first = !stage.classList.contains('is-live');
  if (first) stage.classList.add('is-setting');
  const field = get('[data-climb]');
  const you = get('[data-climb-you]');
  const above = Math.min((rank ?? Infinity) - 1, 4);
  const from = Number(you.style.getPropertyValue('--s'));
  you.style.setProperty('--s', String(4 - above));
  if (label && !stage.classList.contains('is-parked')) fly(you, 4 - above - from);
  const top = leaders.slice(0, 4);
  field.querySelectorAll('[data-climb-rank]').forEach((step, index) => {
    const place = 5 - index, here = index === 4 - above;
    step.parentElement.classList.toggle('is-here', here);
    step.parentElement.style.setProperty('--below', index < 4 - above ? '1' : '0');
    step.textContent = here ? label : top[place - (place > above ? 2 : 1)] ? '#' + place : '';
    step.parentElement.classList.toggle('is-lead', place === 1 && !here);
  });
  for (const [slug, mark] of climbers) if (!top.some(item => item.slug === slug)) { mark.remove(); climbers.delete(slug); }
  top.forEach((item, index) => {
    if (!climbers.has(item.slug)) {
      const mark = el('a', { class: 'wall-climber', href: '/p/' + encodeURIComponent(item.slug) },
        el('span', { class: 'wall-climber-hop', 'aria-hidden': 'true' }, icon(item.name, item.logo_url)),
        el('span', { class: 'wall-climber-name', 'aria-hidden': 'true' }, ...letters(item.name)),
        el('span', { class: 'preview-points', 'aria-hidden': 'true' }));
      climbers.set(item.slug, mark);
      field.append(mark);
      void arrive(mark, 300 + index * 90);
    }
    const passed = index >= above, mark = climbers.get(item.slug);
    mark.querySelector('.preview-points').textContent = number(item.total_points) + ' pts';
    mark.classList.toggle('is-lead', index === 0 && !passed);
    mark.setAttribute('aria-label', item.name + ', #' + (index + 1) + ' on The Floor');
    mark.style.setProperty('--s', String(4 - index - (passed ? 1 : 0)));
    mark.style.setProperty('--below', passed ? '1' : '0');
  });
  if (first) {
    void stage.offsetHeight; // Everything takes its place unseen before the first fade and the liftoff.
    stage.classList.replace('is-setting', 'is-live');
    void liftoff(you);
  }
}
/** The first flight starts once the D has finished coming up out of the ground. */
async function liftoff(you) {
  const rise = you.querySelector('.wall-flight').getAnimations?.().find(motion => motion.animationName === 'stage-up');
  await rise?.finished.catch(() => {});
  stage.classList.remove('is-parked');
  if (instant()) fly(you, 1);
}
/** One span per letter, so the name can ripple when #1 lands. Scripts that join or stack their letters stay whole. */
function letters(name) {
  if (!/^[\u0020-\u024f]+$/.test(name)) return [name];
  return [...name].map((letter, index) => el('i', { style: '--i:' + index }, letter));
}
/** A product appears once its picture is ready, so nobody sees an empty square. */
async function arrive(mark, delay) {
  const img = mark.querySelector('img'), frame = mark.matches('.wall-icon') ? mark : mark.querySelector('.wall-icon');
  const pause = ms => new Promise(done => setTimeout(done, ms));
  if (img) { img.loading = 'eager'; await Promise.race([img.decode().catch(() => {}), pause(2500)]); }
  // decode() can finish just before the load event, so ask the picture itself whether it is there.
  if (frame.classList.contains('is-loading') && !img?.naturalWidth) frame.replaceChildren(frame.dataset.letter);
  if (!reduceMotion.matches) await pause(delay);
  mark.classList.add('is-here');
}
/** Give a changed projected rank a short lift as the tile moves. */
function fly(you, levels) {
  const mark = you.querySelector('[data-land-mark]');
  if (!levels || reduceMotion.matches || !mark?.animate) return;
  mark.animate([
    { transform: 'translateY(0)' },
    { transform: 'translateY(' + (levels > 0 ? -4 : 4) + 'px)', offset: .4 },
    { transform: 'translateY(0)' },
  ], { duration: 440, easing: 'ease-out' });
}
claim.elements.url.addEventListener('input', nameLanding);

function formatDay(date) {
  const time = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(time) ? new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : date;
}

// Only the launch type: redrawing when the link field loses focus would swallow the tap that left it.
claim.addEventListener('change', event => { if (event.target.name === 'launch') renderCalculator(); });
let queueRequest = 0;
async function refreshQueue() {
  const request = ++queueRequest;
  let result;
  try {
    result = await withDeadline(api('/api/wall?view=queue'), 6000);
  } catch {
    // A missing estimate should never prevent a free submission.
  }
  if (request !== queueRequest) return;
  const { date, capacity, booked } = result || {};
  const full = Number.isInteger(capacity) && booked >= capacity;
  quote = full ? undefined : result;
  const day = quote?.date ? formatDay(date) : '';
  get('[data-plan-date]').textContent = day;
  get('[data-free-label]').textContent = day || 'queue';
  get('[data-pass-date]').textContent = day || 'Next open day';
  const slots = get('[data-pass-slots]');
  const count = get('[data-pass-count]');
  slots.replaceChildren();
  count.textContent = 'Availability pending';
  if (day && Number.isInteger(capacity) && capacity > 0 && capacity <= 20 &&
      Number.isInteger(booked) && booked >= 0 && booked < capacity) {
    const person = get('[data-pass-icon]').content.firstElementChild;
    slots.replaceChildren(...Array.from({ length: capacity }, (_, index) =>
      el('i', { class: index < booked ? 'is-booked' : '' }, person.cloneNode(true))));
    count.textContent = (capacity - booked) + ' of ' + capacity + ' spots open';
  }
  renderCalculator();
}

claim.addEventListener('change', event => {
  if (event.target.name === 'launch' && !instant()) void refreshQueue();
});

for (const button of document.querySelectorAll('[data-step]')) {
  button.addEventListener('click', () => {
    const direction = Number(button.dataset.step);
    if (direction > 0) boost = boost === 0 ? MIN_BOOST : Math.min(MAX_BOOST, boost + STEP);
    else boost = boost <= MIN_BOOST ? 0 : boost - STEP;
    syncAmount();
    if (!instant()) claim.elements.launch.value = 'instant';
    renderCalculator();
  });
}
amount.addEventListener('input', updateTypedAmount);
amount.addEventListener('blur', () => {
  if (amount.validity.valid) syncAmount();
  else amount.reportValidity();
});

claim.addEventListener('submit', event => {
  if (instant()) {
    if (!amount.validity.valid) rankOptions.open = true;
    updateTypedAmount();
    if (!amount.reportValidity()) {
      event.preventDefault();
      return;
    }
  }
  const field = claim.elements.url;
  const raw = field.value.trim();
  if (raw && !/^https?:\/\//i.test(raw)) field.value = 'https://' + raw;
  if (field.value && !field.checkValidity()) {
    event.preventDefault();
    field.reportValidity();
  }
});

/* ---------- Countdown ---------- */

const fiveClock = get('[data-five-clock]');
function tick() {
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const seconds = Math.ceil((next - now) / 1000);
  count.textContent = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(part => String(part).padStart(2, '0')).join(':');
  fiveClock.textContent = 'Resets in ' + count.textContent.slice(0, 5);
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
      el('a', { class: 'wall-btn wall-primary', href: '/#claim' }, 'Launch a product'),
    ]);
    return;
  }
  const follow = el('input', { type: 'checkbox' });
  openAction(title, [
    el('p', {}, text), picker,
    kind === 'sponsor_slot' ? el('label', { class: 'wall-check' }, follow, ' Add a dofollow link for $2 more a week') : null,
    actionButton('Continue to checkout', () => buy(kind, { listing: picker.value, dofollow: follow.checked })),
  ].filter(Boolean));
}
const bookSponsor = () => listingOffer('Book a sponsor slot', 'sponsor_slot', 'A place above The Floor for $3 a week. Each eligible visitor from your ad earns your project a point for 30 days. Cancel any time in your dashboard.');
get('[data-sponsor]').addEventListener('click', bookSponsor);

/* ---------- Leaderboard ---------- */

// The maker's @handle with a small photo, the size of the text beside it. A claimed handle opens that person's profile.
function makerChip(maker) {
  const photo = icon(maker.name || maker.handle, maker.logo_url);
  return maker.url
    ? el('a', { class: 'wall-handle', href: maker.url, title: 'See ' + maker.name + '’s profile' }, photo, '@' + maker.handle)
    : el('span', { class: 'wall-handle' }, photo, '@' + maker.handle);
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
    control.textContent = 'Defend';
    control.classList.add('is-own');
    control.addEventListener('click', () => {
      const points = el('input', { type: 'number', value: 10, min: 10, max: 10000, step: 1, 'aria-label': 'Defense points' });
      const total = el('output', {}, money(100));
      points.addEventListener('input', () => { total.textContent = money(Math.max(10, Number(points.value) || 10) * 10); });
      openAction('Defend ' + item.name, [
        el('p', {}, 'Add permanent points at $0.10 each. Direct boosts start at 10 points.'),
        el('div', { class: 'wall-inline-field' }, points, el('span', {}, 'pts for'), total),
        actionButton('Buy points', () => buy('boost', { listing: item.id, points: Number(points.value) })),
        el('div', { class: 'wall-upsell' },
          el('div', {}, el('b', {}, 'Always on Today'), el('small', {}, '+1 permanent point every day at 00:01 UTC. Cancel any time.')),
          actionButton('$3/month', () => buy('always_on_today', { listing: item.id }), 'wall-btn')),
        !item.is_dofollow ? el('div', { class: 'wall-upsell' },
          el('div', {}, el('b', {}, 'Dofollow link'), el('small', {}, 'Instant Launch adds 10 points and removes the 30-day expiry')),
          actionButton('$1', () => buy('instant_launch', { listing: item.id }), 'wall-btn')) : null,
      ].filter(Boolean));
    });
  } else if (canSnipe) {
    control.textContent = 'Pass for ' + needed + (needed === 1 ? ' pt' : ' pts');
    control.classList.add('is-snipe');
    control.addEventListener('click', () => {
      unlock = crypto.randomUUID();
      openAction('Pass ' + item.name, [
        el('p', {}, 'Spend ' + needed + ' pts from your wallet to move ' + own.name + ' ahead of #' + item.rank + '.'),
        actionButton('Spend ' + needed + ' pts, worth ' + money(needed * 10), async () => {
          await api('/api/wallet/snipe', { auth: true, body: {
            listing: own.id, competitor: item.slug, points: needed, today: mode === 'today', requestId: unlock,
          } });
          window.digivatedTrack?.('boost_used', { boost_type: 'wallet_points' });
          dialog.close();
          await refresh();
        }),
        actionButton('Pay ' + money(directAmount * 10) + ' by card instead', () => buy('boost', { listing: own.id, points: directAmount }), 'wall-btn'),
      ]);
    });
  } else if (alreadyAhead) {
    control.textContent = 'You’re ahead';
    control.classList.add('is-quiet');
    control.addEventListener('click', () => location.assign('/p/' + encodeURIComponent(item.slug)));
  } else {
    const label = own ? money(directAmount * 10) : price(newcomerCents);
    control.textContent = (item.rank === 1 ? 'Take #1 for ' : 'Pass for ') + label;
    control.addEventListener('click', () => {
      if (!own) {
        boost = boostFor(itemValue + 1);
        if (mode !== 'all') boost = boostFor(Number(item.total_points) + 1);
        claim.elements.launch.value = 'instant';
        renderCalculator();
        rankOptions.open = true;
        showLaunch();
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

/** Where a score comes from, on the card itself: a trail of fuel as long as the product has flown towards #1, and the figures in words. */
function fuelTrail(item, peak) {
  const points = key => Math.max(0, Number(item[key]) || 0);
  const sources = BUCKETS.map(([key, label, , tone]) => ({
    key, burn: el('i', { style: `--tone:var(--wall-${tone})` }), figure: el('b'),
    word: el('span', { style: `--tone:var(--wall-${tone})` }), label: label.toLowerCase(),
  }));
  const track = el('span', { class: 'fuel-track', 'aria-hidden': 'true' }, el('span', {}, sources.map(source => source.burn)));
  const node = el('div', { class: 'wall-fuel' }, track, el('p', {}, mode === 'today' ? 'All-time' : null, sources.map(source => source.word)));
  for (const source of sources) source.word.append(source.figure, ' ' + source.label);
  const paint = () => {
    const total = sources.reduce((sum, source) => sum + points(source.key), 0);
    track.firstChild.style.width = total ? Math.max(6, Math.min(100, total / Math.max(peak, total) * 100)).toFixed(1) + '%' : '0';
    for (const { key, burn, figure, word } of sources) {
      burn.style.flexGrow = points(key);
      burn.hidden = !points(key);
      // Bought and earned are always told; daily and bonus only once a product has them.
      word.hidden = !points(key) && (key === 'subscription' || key === 'badge');
      word.classList.toggle('is-none', !points(key));
      if (figure.textContent) roll(figure, number(points(key))); else figure.textContent = number(points(key));
    }
  };
  paint();
  return { node, paint };
}

function row(item, index, peak) {
  const fuel = fuelTrail(item, peak);
  const points = value(item);
  const expires = Number(item.expiring_7d_points) || 0;
  const pass = Math.max(10, Number(item.total_points) - expires - Number(own?.total_points || 0) + (older(own, item) ? 0 : 1));
  const passNow = Math.max(10, Number(item.total_points) - Number(own?.total_points || 0) + (older(own, item) ? 0 : 1));

  const title = el('h3', {},
    el('a', { href: '/p/' + encodeURIComponent(item.slug) }, item.name),
    Number(item.badge) > 0 ? el('span', { class: 'wall-verified', title: 'Verified site badge' }, check()) : null,
    Number(item.subscription) > 0 ? el('span', { class: 'wall-chip is-daily' }, 'Always on') : null);
  const clicks = Number(item.outbound_clicks) || 0;
  const meta = el('p', { class: 'wall-meta' },
    item.category_slug ? el('span', {}, CATEGORY[item.category_slug] || item.category_slug) : null,
    makerChip(item.maker),
    clicks ? el('span', {}, number(clicks) + (clicks === 1 ? ' click' : ' clicks')) : null,
    item.rating_count >= 3 ? el('span', {}, '★ ' + Number(item.rating_avg).toFixed(1) + ' (' + number(item.rating_count) + ')') : null,
    expires > 0 ? el('span', { class: 'wall-expiry' }, number(expires) + (expires === 1 ? ' point expires' : ' points expire') + ' this week') : null);

  const facts = () => el('p', { class: 'wall-facts' }, [
    'Listed ' + ago(item.created_at),
    item.is_founding_maker ? 'Founding Maker' : '',
    item.lifetime_points > item.total_points ? number(item.lifetime_points) + ' lifetime points' : '',
  ].filter(Boolean).join(', ') + '.',
  expires > 0 ? ' ' + number(expires) + ' points expire within 7 days' + (item.owned ? '. Defend to keep your place.'
    : ', so passing costs ' + money(passNow * 10) + ' now or ' + money(pass * 10) + ' then.') : '');
  const score = el('details', { class: 'wall-score' },
    el('summary', { 'aria-label': number(points) + ' points. Show score breakdown.' },
      el('strong', {}, number(points)), el('span', {}, ' pts')),
    el('div', { class: 'wall-pop' }, el('p', {}, 'Where these points come from'), bar(item, Number(item.total_points) || 1), breakdown(item), facts()));
  // An upvote is one earned point: move this row's own numbers now, the ranks follow on the next refresh.
  const upvote = upvoteButton(item, { onChange: result => {
    item.earned = Number(item.earned) + Number(result.upvotes) - Number(item.upvotes);
    Object.assign(item, result);
    const total = score.querySelector('strong');
    total.textContent = number(value(item));
    total.classList.remove('is-bump'); void total.offsetWidth; total.classList.add('is-bump');
    score.querySelector('summary').setAttribute('aria-label', number(value(item)) + ' points. Show score breakdown.');
    score.querySelector('.wall-breakdown').replaceWith(breakdown(item));
    score.querySelector('.wall-bar').replaceWith(bar(item, Number(item.total_points) || 1));
    fuel.paint();
  } });

  return el('li', { class: 'wall-row' + (item.owned ? ' is-own' : ''), style: '--n:' + index, 'data-slug': item.slug },
    el('span', { class: 'wall-rank' + (item.rank === 1 ? ' is-lead' : item.rank <= 3 ? ' is-podium' : '') }, '#' + number(item.rank)),
    icon(item.name, item.logo_url),
    el('div', { class: 'wall-row-body' }, title,
      item.tagline ? el('p', { class: 'wall-tagline' }, item.tagline) : null, meta),
    el('div', { class: 'wall-row-side' }, score, upvote, commerce(item)), fuel.node);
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

function slotInvite() {
  return el('li', { class: 'wall-invite' }, el('a', { href: '#claim' }, 'Your product could be here, from $1', el('span', { 'aria-hidden': 'true' }, '→')));
}

function renderRows(items, append) {
  const nodes = [];
  const peak = Math.max(1, ...[...leaders, ...items].map(item => Number(item.total_points) || 0));
  items.forEach((item, index) => {
    nodes.push(row(item, index, peak));
    if (!category && item.rank === 10) nodes.push(slotInvite());
  });
  if (!append && items.length && items.length < 10) nodes.push(slotInvite());
  if (append) { list.append(...nodes); return; }
  // Products that were already on screen slide from their old place to the new one; new ones fade in.
  const before = new Map([...list.querySelectorAll('[data-slug]')].map(node => [node.dataset.slug, node.getBoundingClientRect().top]));
  list.replaceChildren(...nodes);
  if (!before.size || reduceMotion.matches) return;
  const moves = nodes.filter(node => before.has(node.dataset.slug)).map(node => [node, before.get(node.dataset.slug) - node.getBoundingClientRect().top]);
  for (const [node, distance] of moves) {
    node.classList.add('is-kept');
    if (Math.abs(distance) > 1) node.animate?.([{ transform: `translateY(${distance}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
}

/* ---------- Sponsors ---------- */

const SPONSOR_SLOTS = 10;

function renderSponsors(sponsors) {
  const booked = sponsors.filter(sponsor => Number(sponsor.slot_position) >= 1 && Number(sponsor.slot_position) <= SPONSOR_SLOTS)
    .sort((a, b) => a.slot_position - b.slot_position);
  const open = SPONSOR_SLOTS - booked.length;
  get('[data-sponsor]').hidden = open < 1;
  get('#sponsor-slots').hidden = false;
  get('[data-sponsors]').replaceChildren(...booked.map(sponsor => {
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

function showNextRank(items) {
  const target = get('[data-next-rank]');
  target.hidden = true;
  if (!own || category) return;
  const position = items.findIndex(item => item.slug === own.slug);
  if (position < 0) return;
  const product = items[position];
  const ahead = items[position - 1];
  const need = ahead ? Math.max(1, value(ahead) - value(product) + (older(product, ahead) ? 0 : 1)) : 0;
  const score = value(product);
  const progress = Math.min(100, 100 * score / Math.max(1, score + need));
  target.replaceChildren(
    el('div', { class: 'way-product' }, icon(product.name, product.logo_url),
      el('span', {}, product.name), el('small', {}, mode === 'today' ? 'Today' : 'All-time')),
    el('div', { class: 'way-goal' }, el('strong', {}, '#' + product.rank),
      ahead ? el('span', { class: 'way-track', 'aria-hidden': 'true' },
        el('i', { style: 'width:' + progress + '%' })) : null,
      ahead ? el('strong', {}, '#' + ahead.rank) : el('span', {}, 'Leading the board')),
    ...(ahead ? [el('small', {}, number(need) + (need === 1 ? ' point' : ' points') + ' to move up')] : []));
  target.hidden = false;
}

const streakArea = get('[data-streak-body]');
const streakProgress = get('[data-streak-progress]');
const guestBody = streakArea.innerHTML;
const guestProgress = streakProgress.innerHTML;
function renderStreak() {
  if (!user?.streak) {
    streakArea.innerHTML = guestBody;
    streakProgress.innerHTML = guestProgress;
    return;
  }
  const streak = user.streak;
  const visited = streak.visited_today_ids || [];
  const rated = streak.rated_today_ids || [];
  const today = new Date().toISOString().slice(0, 10);
  const completed = streak.last_completed_date === today;
  if (completed) {
    const key = 'digivated:streak-complete:' + today;
    try {
      if (localStorage.getItem(key) !== '1') {
        localStorage.setItem(key, '1');
        window.digivatedTrack?.('discovery_streak_complete');
      }
    } catch { /* Storage optional. */ }
  }
  const day = completed ? (streak.current_day === 1 ? 30 : streak.current_day - 1) : streak.current_day;
  const area = streakArea;
  const done = completed ? 5 : Math.min(5, visited.length);
  const nextProduct = completed ? null : user.assigned.find(item => !visited.includes(item.id));
  streakProgress.replaceChildren(
    el('span', { class: 'five-total' }, el('b', {}, done), ' / 5'),
    el('span', { class: 'five-day' }, done === 5 ? 'All five visited' : 'Day ' + day + ' of 30'),
    el('span', { class: 'five-meter', 'aria-hidden': 'true' },
      ...Array.from({ length: 5 }, (_, i) => el('i', { class: i < done ? 'filled' : '' }))));
  const feedback = el('p', { class: 'wall-note', role: 'status' });
  const items = user.assigned.map(product => {
    const visitedProduct = visited.includes(product.id);
    const visit = el('a', { href: '/api/ref/' + product.slug, target: '_blank', rel: 'noopener' }, icon(product.name, product.logo_url), el('span', {}, product.name));
    visit.addEventListener('click', async () => {
      try {
        await api('/api/discovery-streak', { auth: true, body: { listing: product.id, mode: 'visit' } });
        user = await accountData({ refresh: true });
        renderStreak();
      } catch (error) { feedback.textContent = error.message; }
    });
    const stars = el('select', { 'aria-label': 'Rate ' + product.name },
      el('option', { value: '' }, 'Rate +1'), ...[5, 4, 3, 2, 1].map(n => el('option', { value: n }, '★ ' + n)));
    stars.addEventListener('change', () => busy(stars, feedback, async () => {
      if (!stars.value) return;
      await api('/api/discovery-streak', { auth: true, body: { listing: product.id, mode: 'rating', rating: Number(stars.value) } });
      user = await accountData({ refresh: true });
      renderStreak();
    }));
    const next = nextProduct?.id === product.id;
    if (!visitedProduct) visit.append(el('b', {}, next ? 'Next ↗' : '↗'));
    return el('li', { class: visitedProduct ? 'is-done' : next ? 'five-next' : '' }, visit,
      visitedProduct && (rated.includes(product.id) ? el('small', {}, '✓ Rated') : stars));
  });
  const freeze = el('button', { class: 'wall-btn', type: 'button', onclick: () => busy(freeze, feedback, () => buy('streak_freeze')) }, 'Freeze 7 days for $0.50');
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
  const href = webUrl(item.pageUrl) || '/products';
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
      el('a', { class: 'wall-take is-quiet', href }, 'View')));
}

async function fallback(load) {
  const directory = await withDeadline(loadDirectory(), 5000).catch(() => []);
  if (load !== generation) return;
  if (!directory.length) {
    setPulse('Totals are unavailable right now.');
    status.replaceChildren(el('b', {}, 'Live scores are unavailable right now.'), ' Try again in a minute, or ', el('a', { href: '/products' }, 'browse every product'), '.');
    return;
  }
  setPulse(directory.length + (directory.length >= 25 ? '+' : '') + ' products listed');
  status.replaceChildren(el('b', {}, 'Live scores are syncing.'), ' Here are the latest launches in the meantime.');
  const items = directory.slice(0, VISIBLE_PAGE_SIZE);
  list.replaceChildren(...items.map(directoryRow), slotInvite());
  if (directory.length > VISIBLE_PAGE_SIZE) list.append(el('li', { class: 'wall-invite is-link' }, el('a', { href: '/products' }, 'See all ' + number(directory.length) + (directory.length >= 25 ? '+' : '') + ' products', el('span', { 'aria-hidden': 'true' }, '→'))));
}

function setPulse(listed) {
  const note = get('[data-pulse-listed]');
  note.textContent = listed;
  note.hidden = false;
  get('.wall-pulse-grid').hidden = true;
}

let statsRequest = 0;
let statsAt = 0;
async function refreshTotals() {
  const request = ++statsRequest;
  statsAt = Date.now();
  const { stats } = await api('/api/wall?view=stats').catch(() => ({}));
  if (request !== statsRequest) return;
  showMakerCount(stats?.registered_makers);
  if (![stats?.products, stats?.clicks, stats?.points].every(Number.isSafeInteger)) {
    if (get('.wall-pulse-grid').hidden) setPulse('Totals are unavailable right now.');
    return;
  }
  get('[data-pulse-listed]').hidden = true;
  get('.wall-pulse-grid').hidden = false;
  document.querySelectorAll('[data-pulse-stat]').forEach(field => roll(field, metricLabel(field, stats[field.dataset.pulseStat])));
}

/* ---------- Loading ---------- */

// Only confirmed registrations determine the count. Board profiles supply avatars.
function showMakerCount(total) {
  const invite = get('[data-maker-invite]');
  if (!invite) return;
  invite.hidden = !Number.isSafeInteger(total) || total <= 0;
  if (!invite.hidden) {
    const label = total.toLocaleString('en-US');
    const field = invite.querySelector('strong');
    if (field.textContent !== label) field.textContent = label;
  }
}
function showMakers(items) {
  const invite = get('[data-maker-invite]');
  if (!invite) return;
  const profiles = new Map();
  for (const { maker } of items) {
    if (maker?.handle && maker.url) profiles.set(maker.handle.toLowerCase(), maker);
  }
  const faces = [...profiles.values()].filter(maker => maker.logo_url).slice(0, 5);
  invite.querySelector('.maker-faces').replaceChildren(...faces.map(maker => icon(maker.handle, maker.logo_url)));
}

async function loadLeaders() {
  const [all, today] = await Promise.all([api('/api/wall?mode=all'), api('/api/wall?mode=today').catch(() => ({ listings: [] }))]);
  leaders = all.listings;
  showMakers(leaders);
  todayLeaders = today.listings;
  leadersFull = leaders.length >= 60;
  boardLive = true;
  get('[data-all-caption]').textContent = 'Ranked by total points';

  renderCalculator();
}

// Bound read-only requests, including the wait for a session.
async function withDeadline(request, ms) {
  let timer;
  try {
    return await Promise.race([request, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Request timed out.')), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

function scheduleRefresh() {
  clearTimeout(loadTimer);
  if (offset > VISIBLE_PAGE_SIZE) return;
  loadTimer = setTimeout(() => {
    if (document.hidden || streakArea.querySelector('select:focus') || document.querySelector('dialog[open], .wall-score[open]')) scheduleRefresh();
    else void refresh({ quiet: true });
  }, 60000);
}

async function refresh({ append = false, quiet = false } = {}) {
  const load = ++generation;
  clearTimeout(loadTimer);
  more.disabled = true;
  if (!append && !quiet) offset = 0;
  list.classList.toggle('is-busy', !quiet && !append);
  if (!quiet && !append && !list.querySelector('[data-slug]')) {
    list.replaceChildren(...Array.from({ length: 4 }, () => el('li', { class: 'wall-row is-skeleton', 'aria-hidden': 'true' }, el('span', { class: 'wall-rank' }), el('span', { class: 'wall-icon' }), el('div', { class: 'wall-row-body' }, el('i'), el('i')))));
    status.hidden = true;
  }
  if (!append && !quiet) more.hidden = true;
  list.classList.toggle('is-quiet', quiet);
  const query = new URLSearchParams({ mode, category, offset: String(append ? offset : 0) });
  try {
    const [data, current] = await withDeadline(Promise.all([api('/api/wall?' + query, { auth: true }), accountData({ refresh: !append })]), 8000);
    if (load !== generation) return;
    list.classList.remove('is-busy');
    user = current;
    own = user?.listings?.filter(item => item.status === 'active').sort((a, b) => value(b) - value(a) || Date.parse(a.created_at) - Date.parse(b.created_at))[0];
    renderStreak();
    if (!append) showNextRank(data.listings);
    const visible = data.listings.slice(0, VISIBLE_PAGE_SIZE);
    renderRows(visible, append);
    status.hidden = append || data.listings.length > 0;
    if (!status.hidden && category) {
      status.textContent = 'No products in ' + CATEGORY[category] + (mode === 'today' ? ' today.' : '.') + ' Try another category.';
    } else if (!status.hidden) {
      status.replaceChildren(...(mode === 'today'
        ? [el('b', {}, 'Nobody has scored today yet.'), ' The first point takes #1. ']
        : [el('b', {}, 'The Floor is open.'), ' Be the first product on it. ']),
      el('a', { href: '#claim' }, 'Claim #1 for $1'));
    }
    more.hidden = data.listings.length <= VISIBLE_PAGE_SIZE;
    offset = (append ? offset : 0) + visible.length;
    renderSponsors(data.sponsors);
    if (!append) void refreshTotals();
    scheduleRefresh();
  } catch {
    if (load !== generation) return;
    list.classList.remove('is-busy');
    status.hidden = false;
    if ((append || quiet) && list.querySelector('[data-slug]')) {
      status.textContent = append ? 'Could not load more products. Select Show more to retry.' : 'Showing previous rankings. Retrying in a minute.';
      if (quiet) scheduleRefresh();
      return;
    }
    list.replaceChildren();
    status.textContent = 'Live scores are unavailable. Checking the directory…';
    void fallback(load);
  } finally {
    if (load === generation) more.disabled = false;
  }
}

for (const button of document.querySelectorAll('[data-mode]')) {
  button.addEventListener('click', () => {
    mode = button.dataset.mode;
    for (const tab of document.querySelectorAll('[data-mode]')) tab.setAttribute('aria-pressed', String(tab === button));
    get('[data-all-caption]').hidden = mode !== 'all';
    get('[data-today-caption]').hidden = mode === 'all';
    void refresh();
  });
}
const compactTopics = get('.compact-topics');
compactTopics.addEventListener('change', () => {
  categoryButtons.find(button => button.dataset.category === compactTopics.value)?.click();
});
compactTopics.parentElement.classList.add('has-picker');
for (const button of categoryButtons) {
  button.addEventListener('click', () => {
    category = button.dataset.category;
    compactTopics.value = category;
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
  if (payment === 'success') { burst(toast); void trackPurchaseFromUrl(api); }
}

if (location.hash === '#claim') showLaunch();
renderCalculator();
void showRecent();
void refreshQueue();
void loadLeaders().catch(() => { /* The leaderboard request shows the fallback. */ });
void refresh();

// The product's icon travels with the click: it becomes the icon on the product page.
list.addEventListener('click', event => {
  const link = event.target.closest('h3 a');
  if (link && !event.metaKey && !event.ctrlKey) link.closest('.wall-row').querySelector('.wall-icon').style.viewTransitionName = 'floor-product';
});
addEventListener('pageshow', event => { if (event.persisted) for (const mark of list.querySelectorAll('.wall-icon')) mark.style.viewTransitionName = ''; });

function refreshVisibleStats() {
  if (!document.hidden && Date.now() - statsAt >= 30000) void refreshTotals();
}
document.addEventListener('visibilitychange', refreshVisibleStats);
setInterval(refreshVisibleStats, 30000);
