import { accountConnection } from './account-session.js';

const get = selector => document.querySelector(selector);
let walletState;
let walletLoad;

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
  const frame = el('span', { class: 'wall-icon', 'aria-hidden': 'true' }, (name || '?').slice(0,1).toUpperCase());
  if (href) {
    const img = el('img', { src: href, alt: '', loading: 'lazy', width: 36, height: 36, referrerpolicy: 'no-referrer' });
    img.addEventListener('load', () => frame.replaceChildren(img), { once: true });
  }
  return frame;
}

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
    const button = get('[data-wallet]');
    const balance = get('[data-wallet-balance]');
    document.querySelectorAll('[data-wall-signin]').forEach(link => {
      link.textContent = walletState ? 'Dashboard' : 'Sign in';
      link.href = walletState ? '/dashboard' : '/login';
    });
    if (button) button.textContent = walletState ? number(walletState.wallet) + ' pts · Top up' : 'Wallet';
    if (balance && walletState) balance.textContent = number(walletState.wallet) + ' pts available for one-click overtakes.';
    return walletState;
  })();
  return walletLoad;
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

export function breakdown(item) {
  return el('dl', {}, [
    ['Launch, boosts & wallet', item.purchased],
    ['Daily subscription', item.subscription],
    ['Earned & expiring', item.earned],
    ['Verified badge', item.badge],
  ].map(([label, points]) => el('div', {}, el('dt', {}, label), el('dd', {}, number(points) + ' pts'))));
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
