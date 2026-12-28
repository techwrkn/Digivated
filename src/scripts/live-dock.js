// The live dock: tap an icon to open its list, tap another to move there, or slide a finger along the icons.
// All six lists come from one answer (/api/wall?view=live) that every visitor shares for a minute.
import { el, icon, number } from './v2-common.js';
import { roll } from './text-motion.js';

const dock = document.querySelector('[data-live-dock]');
if (dock) start();

function start() {
  const part = name => dock.querySelector(`[data-live-${name}]`);
  const [panel, title, say, body, glyph, keyRow, totals, now, here] =
    ['panel', 'title', 'say', 'body', 'glyph', 'keys', 'totals', 'now', 'here'].map(part);
  const keys = [...dock.querySelectorAll('[data-live]')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const FRESH = 60000;
  let view = '';
  let data = null;
  let loading = null;
  let stamp = 0;
  let failed = false;

  /* ---------- What each list says ---------- */
  const REASONS = {
    referral_visit: ['visitor', 'visitors'], referral_buyer: ['buyer', 'buyers'], upvote: ['upvote', 'upvotes'],
    feedback: ['review', 'reviews'], badge_bonus: ['badge', 'badges'], daily_sub: ['daily point', 'daily points'],
    streak_bonus: ['streak bonus', 'streak bonus'], base: ['at launch', 'at launch'], bought: ['bought', 'bought'], wallet_spend: ['bought', 'bought'],
  };
  // Visitors and upvotes are one point each, so their own number is the point total. The rest name the reason once.
  const reason = ({ bucket, value }) => (REASONS[bucket] || ['points', 'points'])[Number(value) > 1 && ['referral_visit', 'upvote'].includes(bucket) ? 1 : 0];
  const span = ms => {
    const minutes = Math.max(0, Math.floor(ms / 60000));
    if (minutes < 1) return 'now';
    if (minutes < 60) return minutes + 'm';
    if (minutes < 1440) return Math.floor(minutes / 60) + 'h';
    return Math.floor(minutes / 1440) + 'd';
  };
  const age = at => el('time', { datetime: at }, span(Date.now() - Date.parse(at)));
  const daysLeft = at => {
    const days = Math.ceil((Date.parse(at) - Date.now()) / 86400000);
    return el('time', { datetime: at }, days <= 1 ? 'in 1 day' : 'in ' + days + ' days');
  };
  const count = (value, one, many) => [el('b', {}, number(value)), ' ' + (Number(value) === 1 ? one : many)];
  const VIEWS = {
    activity: { say: () => 'Points as they land on The Floor', none: 'Nothing yet. The first point shows up here.',
      worth: item => [el('b', {}, '+' + number(item.value)), ' ' + reason(item), age(item.at)] },
    today: { ranked: true, say: () => 'Points gained since 00:00 UTC', none: 'Nobody has scored today yet. The first point takes #1.',
      worth: item => count(item.value, 'pt', 'pts') },
    fresh: { say: () => data?.fresh_today > 0 ? number(data.fresh_today) + ' launched since 00:00 UTC' : 'Nothing new yet today. These came last.', none: 'No launches yet.',
      worth: item => [age(item.at)] },
    upvoted: { ranked: true, say: () => 'Every upvote so far', none: 'No upvotes yet.',
      worth: item => count(item.value, 'upvote', 'upvotes') },
    clicked: { ranked: true, say: () => 'People sent to products in the last 30 days', none: 'No clicks in the last 30 days.',
      worth: item => count(item.value, 'click', 'clicks') },
    expiring: { say: () => 'The next earned points to run out', none: 'No points run out in the next 30 days.',
      worth: item => [el('b', {}, '−' + number(item.value)), daysLeft(item.at)] },
  };

  function row(item, index, { ranked, worth }) {
    return el('li', { style: '--n:' + index }, el('a', { href: '/p/' + encodeURIComponent(item.slug) },
      ranked ? el('span', { class: 'live-rank' }, String(index + 1)) : null,
      icon(item.name, item.logo_url),
      el('span', { class: 'live-title' }, item.name),
      el('span', { class: 'live-worth' }, ...worth(item))));
  }

  function content() {
    const shown = VIEWS[view];
    if (!data) {
      return failed
        ? el('p', { class: 'live-none' }, 'Live numbers are unavailable right now. ', el('button', { type: 'button', onclick: () => { failed = false; draw(); void load(); } }, 'Try again'))
        : el('div', { class: 'live-wait', 'aria-label': 'Loading' }, ...Array.from({ length: 6 }, (_, i) => el('i', { style: '--n:' + i })));
    }
    const items = data[view];
    if (!items.length) return el('p', { class: 'live-none' }, shown.none);
    return el('ol', { class: 'live-rows' + (shown.ranked ? ' is-ranked' : '') }, ...items.map((item, i) => row(item, i, shown)));
  }

  /** Draws the open list. The panel eases to its new height instead of jumping. */
  function draw() {
    const from = panel.offsetHeight;
    say.textContent = VIEWS[view].say();
    body.replaceChildren(content());
    body.scrollTop = 0;
    if (data) {
      totals.hidden = false;
      for (const field of totals.querySelectorAll('[data-live-total]')) field.textContent = number(data[field.dataset.liveTotal]);
    }
    const to = panel.offsetHeight;
    if (dock.classList.contains('is-open') && from !== to && !still.matches) {
      panel.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }

  /* ---------- Opening and closing ---------- */
  function measure() { dock.style.setProperty('--step', keyRow.clientWidth / keys.length + 'px'); }

  function open(next) {
    if (view === next) return;
    const key = keys.find(item => item.dataset.live === next);
    const opening = !view;
    view = next;
    measure();
    dock.style.setProperty('--at', keys.indexOf(key));
    dock.dataset.view = next;
    for (const item of keys) item.setAttribute('aria-expanded', String(item === key));
    glyph.replaceChildren(key.querySelector('svg').cloneNode(true));
    const label = key.getAttribute('aria-label');
    if (opening) title.textContent = label; else roll(title, label);
    panel.inert = false;
    if (next === 'activity') now.hidden = true;
    draw();
    dock.classList.add('is-open');
    void load();
  }

  function close({ refocus = false } = {}) {
    if (!view) return;
    const key = keys.find(item => item.dataset.live === view);
    view = '';
    dock.classList.remove('is-open');
    panel.inert = true;
    for (const item of keys) item.setAttribute('aria-expanded', 'false');
    if (refocus) key.focus({ preventScroll: true });
  }

  /* ---------- Reading the numbers ---------- */
  const valid = answer => ['activity', 'today', 'fresh', 'upvoted', 'clicked', 'expiring'].every(name => Array.isArray(answer?.[name]));

  function load() {
    if (loading || (data && Date.now() - stamp < FRESH)) return loading;
    loading = fetch('/api/wall?view=live', { signal: AbortSignal.timeout(8000) })
      .then(response => response.ok ? response.json() : null)
      .then(answer => {
        if (!valid(answer)) throw new Error('Unavailable');
        const same = JSON.stringify(answer) === JSON.stringify(data);
        data = answer;
        failed = false;
        stamp = Date.now();
        // A green light only when something really landed in the last hour.
        const newest = Date.parse(data.activity[0]?.at);
        if (view !== 'activity') now.hidden = !(Date.now() - newest < 3600000);
        return !same;
      }, () => { throw new Error('Unavailable'); })
      .catch(() => { failed = true; return !data; })
      .then(changed => {
        loading = null;
        // Never pull a row out from under someone who is on it.
        if (view && changed && !body.contains(document.activeElement)) draw();
      });
    return loading;
  }

  /* ---------- Taps, slides and keys ---------- */
  let slid = false;
  keyRow.addEventListener('pointerdown', () => { slid = false; });
  keyRow.addEventListener('pointermove', event => {
    if (event.pointerType === 'mouse' || !event.buttons) return;
    const key = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-live]');
    if (!key || !dock.contains(key) || key.dataset.live === view) return;
    if (!slid && event.target.closest('[data-live]') === key) return; // still on the icon it landed on
    slid = true;
    open(key.dataset.live);
  });
  for (const key of keys) {
    key.addEventListener('click', event => {
      if (slid && event.detail) { slid = false; return; }
      if (view === key.dataset.live) close(); else open(key.dataset.live);
    });
  }
  part('close').addEventListener('click', () => close({ refocus: true }));
  document.addEventListener('pointerdown', event => { if (view && !dock.contains(event.target)) close(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && view) close({ refocus: true }); });
  new ResizeObserver(measure).observe(keyRow);

  // The visitor count arrives from /site-activity.js on digivated.com. Without it the space stays closed.
  here.querySelector('dd').addEventListener('digivated:metric', event => { here.hidden = !/^\d/.test(String(event.detail)); });

  setInterval(() => { if (view && !document.hidden) void load(); }, FRESH);
  const idle = window.requestIdleCallback || (run => setTimeout(run, 1500));
  const visible = () => dock.offsetWidth > 0;
  const warm = () => idle(() => { if (visible()) void load(); });
  if (document.readyState === 'complete') warm(); else addEventListener('load', warm, { once: true });
}
