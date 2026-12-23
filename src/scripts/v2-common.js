import { accountConnection } from './account-session.js';

const get = selector => document.querySelector(selector);
let walletState;
let walletLoad;
let pendingSave = Promise.resolve();

export function el(tag, attrs = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') element.className = value;
    else if (key.startsWith('on') && typeof value === 'function') element.addEventListener(key.slice(2), value);
    else element.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child !== undefined && child !== null && child !== false) element.append(child);
  }
  return element;
}

export const number = value => new Intl.NumberFormat('en-US').format(Number(value) || 0);
export const money = cents => '$' + (cents / 100).toFixed(2);

export function webUrl(value) {
  try {
    const url = new URL(value, location.origin);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function icon(name, url) {
  const href = url ? webUrl(url) : null;
  const letter = (name || '?').trim().slice(0, 1).toUpperCase() || '?';
  const frame = el('span', { class: 'wall-icon', 'aria-hidden': 'true', 'data-letter': letter }, letter);
  if (href) {
    // The image must be in the document while it loads: browsers do not fetch detached lazy images.
    const img = el('img', { src: href, alt: '', loading: 'lazy', decoding: 'async', width: 48, height: 48, referrerpolicy: 'no-referrer' });
    frame.classList.add('is-loading');
    frame.replaceChildren(img);
    img.addEventListener('load', () => frame.classList.remove('is-loading'), { once: true });
    img.addEventListener('error', () => { frame.classList.remove('is-loading'); frame.replaceChildren(letter); }, { once: true });
  }
  return frame;
}

export function domain(value) {
  try { return new URL(value).hostname.replace(/^www\./, ''); } catch { return ''; }
}

export function ago(value) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return '';
  const days = Math.floor((Date.now() - time) / 86400000);
  if (days < 1) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 60) return days + ' days ago';
  return new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Whole dollars when exact, otherwise cents: $1, $1.40, $12. */
export const price = cents => '$' + (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));

export async function api(path, { body, auth = false } = {}) {
  const headers = new Headers();
  if (auth) {
    try {
      const connection = await accountConnection({optional:true});
      const token = connection && (await connection.client.auth.getSession()).data.session?.access_token;
      if (token) headers.set('Authorization', 'Bearer ' + token);
    } catch { /* The endpoint returns the signed-out response when session lookup fails. */ }
  }
  if (body) headers.set('Content-Type', 'application/json');
  const response = await fetch(path, { headers, method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'Please try again in a moment.'), { status: response.status });
  return data;
}

export async function accountData({ refresh = false } = {}) {
  if (refresh) walletLoad = null;
  if (!walletLoad) walletLoad = (async () => {
    try { walletState = await api('/api/wall?view=account', { auth: true }); }
    catch { walletState = null; }
    const label = get('[data-wallet-label]');
    const balance = get('[data-wallet-balance]');
    document.querySelectorAll('[data-wall-signin]').forEach(link => {
      (link.querySelector('span') || link).textContent = walletState ? 'Dashboard' : 'Sign in';
      link.href = walletState ? '/dashboard' : '/login';
    });
    if (label) {
      label.textContent = walletState ? number(walletState.wallet) + ' pts' : 'Wallet';
      if (walletState) {
        const more = document.createElement('span');
        more.className = 'wall-wallet-more';
        more.textContent = ' · Top up';
        label.append(more);
      }
    }
    get('[data-wallet]')?.classList.toggle('is-signed-in', !!walletState);
    if (balance && walletState) balance.textContent = number(walletState.wallet) + ' pts available for one-click overtakes.';
    if (walletState) { void showBell(); pendingSave = savePendingProfile(); }
    return walletState;
  })();
  return walletLoad;
}

/** Resolves once a handle typed at sign-up has been saved (or there was none). */
export const profileSaved = () => pendingSave;

// A handle and socials typed at sign-up are saved once there is a session, unless the account already has a handle.
async function savePendingProfile() {
  try {
    if (!localStorage.getItem('digivated:pending-profile:v1')) return;
    const { applyPending, clearPending } = await import('./handle-fields.js');
    const { profile } = await api('/api/creator-profile', { auth: true });
    if (profile?.handle) return clearPending();
    await applyPending(body => api('/api/creator-profile?action=claim', { auth: true, body }));
  } catch { /* The claim step on the submit page covers anyone this misses. */ }
}

// Signed-in members see a bell with their unread count.
async function showBell() {
  const bell = get('[data-wall-bell]');
  if (!bell) return;
  bell.hidden = false;
  try {
    const { unread = 0 } = await api('/api/notifications?action=summary', { auth: true });
    const count = bell.querySelector('[data-wall-bell-count]');
    count.textContent = unread > 9 ? '9+' : String(unread);
    count.hidden = !unread;
    bell.setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications');
  } catch { /* The bell still links to the notifications page. */ }
}

export async function buy(kind, values = {}) {
  const result = await api('/api/checkout', { auth: true, body: { kind, requestId: crypto.randomUUID(), ...values } });
  if (new URL(result.url).origin !== 'https://checkout.stripe.com') throw Error('Checkout is unavailable.');
  location.assign(result.url);
}

export async function busy(button, message, task) {
  button.disabled = true;
  message.textContent = '';
  try { await task(); }
  catch (error) {
    message.textContent = error.message;
    if (error.status === 401) message.append(' ', el('a', { href: '/login' }, 'Sign in →'));
  } finally { button.disabled = false; }
}

export function queuedLaunchAction(item) {
  const message = el('small', { class: 'wall-launch-message', role: 'status' });
  const button = el('button', {
    type: 'button',
    class: 'wall-btn wall-primary',
    'aria-label': 'Launch now for $1 · ' + item.name,
  }, 'Launch now · $1');
  button.addEventListener('click', () => busy(button, message, async () => {
    button.textContent = 'Opening checkout…';
    try { await buy('instant_launch', { listing: item.id }); }
    finally { button.textContent = 'Launch now · $1'; }
  }));
  return el('div', { class: 'wall-launch-action' }, button, message);
}

export const BUCKETS = [
  ['purchased', 'Bought', 'Launch, boosts and wallet snipes', 'bought'],
  ['subscription', 'Daily', 'Always on Today, +1 a day', 'daily'],
  ['earned', 'Earned', 'Upvotes, visitors, reviews, streaks', 'earned'],
  ['badge', 'Bonus', 'Verified site badge', 'bonus'],
];

export function breakdown(item) {
  const total = BUCKETS.reduce((sum, [key]) => sum + Math.max(0, Number(item[key]) || 0), 0);
  return el('dl', { class: 'wall-breakdown' }, BUCKETS.map(([key, label, hint, tone], index) => el('div', {
    class: 'wall-score-source',
    style: '--share:' + (total ? Math.max(0, Number(item[key]) || 0) / total * 100 : 0) + '%;--tone:var(--wall-' + tone + ');--delay:' + index * 80 + 'ms',
  },
    el('dt', {}, el('i', { class: 'wall-swatch is-' + tone, 'aria-hidden': 'true' }), el('span', {}, label, el('small', {}, hint))),
    el('dd', {}, number(item[key]) + ' pts'))),
  el('div', { class: 'wall-breakdown-total' }, el('dt', {}, 'Total'), el('dd', {}, number(total) + ' pts')));
}

/** A stacked bar of the four point buckets. */
export function bar(item, scale) {
  const parts = BUCKETS.map(([key, , , tone]) => [tone, Math.max(0, Number(item[key]) || 0)]);
  const total = parts.reduce((sum, [, value]) => sum + value, 0);
  const width = scale > 0 ? Math.min(100, (total / scale) * 100) : 0;
  return el('span', { class: 'wall-bar', 'aria-hidden': 'true' },
    el('span', { style: 'width:' + width.toFixed(2) + '%' },
      ...parts.filter(([, value]) => value > 0).map(([tone, value]) => el('i', { class: 'is-' + tone, style: 'flex-grow:' + value }))));
}

export async function copyField(field, button, label) {
  try {
    await navigator.clipboard.writeText(field.value);
    button.textContent = 'Copied';
  } catch {
    field.focus();
    field.select();
    button.textContent = 'Select and copy';
  }
  setTimeout(() => { button.textContent = label; }, 1800);
}

get('[data-wallet]')?.addEventListener('click', () => get('#wall-wallet')?.showModal());
for (const button of document.querySelectorAll('[data-pack]')) {
  button.addEventListener('click', () => busy(button, get('[data-wallet-message]'), () => buy('wallet_topup', { amount: Number(button.dataset.pack) })));
}
if (get('[data-wallet]')) void accountData();

// Live site numbers from /site-activity.js. The pill stays hidden until real
// numbers arrive, then counts up to them.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
function countTo(node, target) {
  const from = Number(node.dataset.value || 0);
  node.dataset.value = String(target);
  if (calm || from === target) { node.textContent = number(target); return; }
  const start = performance.now(), span = Math.min(900, 300 + Math.abs(target - from));
  const step = now => {
    const t = Math.min(1, (now - start) / span), eased = 1 - (1 - t) ** 3;
    node.textContent = number(Math.round(from + (target - from) * eased));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
for (const pill of document.querySelectorAll('[data-wall-live]')) {
  for (const node of pill.querySelectorAll('[data-site-online], [data-site-visits]')) {
    node.addEventListener('digivated:metric', event => {
      event.preventDefault();
      const value = Number(String(event.detail).replace(/,/g, ''));
      if (!Number.isSafeInteger(value)) return;
      pill.hidden = false;
      countTo(node, value);
    });
  }
}
