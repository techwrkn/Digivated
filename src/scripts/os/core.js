// What every part of the owner's workspace shares: building elements, talking to the server,
// the data that several apps read, short messages and questions.
import { glide } from '../glide.js';

export const $ = (selector, root = document) => root.querySelector(selector);

const PROPERTIES = new Set(['value', 'checked', 'disabled', 'hidden', 'required', 'readOnly', 'indeterminate', 'inert']);
/** el('button', { class: 'act', onclick: run }, 'Save'). Text is always text, never markup. */
export function el(tag, props, ...children) {
  const node = document.createElement(tag);
  const late = [];
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null) continue;
    if (key === 'class') node.className = value;
    else if (key === 'data') Object.assign(node.dataset, value);
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (PROPERTIES.has(key)) late.push([key, value]);
    else if (value !== false) node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter(child => child !== undefined && child !== null && child !== false && child !== ''));
  for (const [key, value] of late) node[key] = value; // A select needs its options before its value.
  return node;
}
export function icon(name, size = 20) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'icon');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#i-' + name);
  svg.append(use);
  return svg;
}
/** A quiet action: a word that underlines. The loud one on a view is solid. */
export const act = (label, run, { loud, bad, ...props } = {}) =>
  el('button', { type: 'button', class: loud ? 'loud' : bad ? 'act is-bad' : 'act', onclick: run, ...props }, label);
export function link(label, href, props = {}) {
  let safe = '';
  try { const url = new URL(href, location.origin); if (['https:', 'http:', 'mailto:'].includes(url.protocol)) safe = url.href; } catch { /* Shown as plain text. */ }
  if (!safe) return el('span', null, label);
  const away = !safe.startsWith('mailto:');
  return el('a', { class: 'act', href: safe, ...(away ? { target: '_blank', rel: 'noopener noreferrer' } : {}), ...props }, label);
}
/** Small facts side by side, set apart by space. */
export const facts = (...items) => el('p', { class: 'facts' }, items.flat().filter(Boolean).map(item => item instanceof Node ? item : el('span', null, item)));
export function face(name, src, size = 40) {
  const node = el('span', { class: 'face', 'aria-hidden': 'true' }, String(name || '?').trim().slice(0, 1).toUpperCase());
  node.style.setProperty('--face', size + 'px');
  if (/^https:\/\//i.test(src || '')) {
    const image = el('img', { alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', width: size, height: size });
    image.onload = () => node.classList.add('has-image');
    image.onerror = () => image.remove();
    image.src = src;
    node.append(image);
  }
  return node;
}
/** Views as words, with the blue line that slides under the chosen one. */
export function words(label, options, current, pick) {
  const group = el('div', { class: 'words', role: 'group', 'aria-label': label });
  const draw = (list, chosen) => group.replaceChildren(...list.map(([value, text, count]) => el('button', {
    type: 'button', 'aria-pressed': String(value === chosen), data: { value }, onclick: () => pick(value),
  }, text, count === undefined ? null : el('small', null, num(count)))));
  draw(options, current);
  requestAnimationFrame(() => glide(group));
  group.redraw = draw;
  return group;
}
export const empty = (title, text) => el('div', { class: 'empty' }, el('b', null, title), text && el('p', null, text));

// Numbers and dates. Launch days are UTC, like the queue; clock times are the owner's own.
export const num = value => Number(value || 0).toLocaleString('en-US');
export const money = cents => (Number(cents || 0) / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents % 100 ? 2 : 0 });
export const plural = (count, one, many = one + 's') => `${num(count)} ${count === 1 ? one : many}`;
export const today = (offset = 0) => new Date(Date.now() + offset * 86400e3).toISOString().slice(0, 10);
export const day = value => {
  if (!value) return '';
  const date = new Date(String(value).slice(0, 10) + 'T12:00:00Z');
  if (value === today()) return 'Today';
  if (value === today(1)) return 'Tomorrow';
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
};
/** The same day inside a sentence: "today", "tomorrow" or "Wed, Dec 30". */
export const onDay = value => day(value).replace(/^To/, 'to');
export const date = value => {
  const time = new Date(value || NaN);
  return Number.isFinite(time.getTime()) ? time.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: time.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) : '';
};
export const moment = value => {
  const time = new Date(value || NaN);
  return Number.isFinite(time.getTime()) ? time.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
};
export function ago(value) {
  const minutes = Math.round((Date.now() - Date.parse(value)) / 60e3);
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 2) return 'Just now';
  if (minutes < 60) return minutes + ' min ago';
  if (minutes < 60 * 24) return plural(Math.round(minutes / 60), 'hour') + ' ago';
  const days = Math.round(minutes / 1440);
  return days < 14 ? plural(days, 'day') + ' ago' : date(value);
}
export const daysUntil = value => Math.ceil((Date.parse(value) - Date.now()) / 86400e3);

// The server.
export const session = { csrf: '' };
export async function api(query, body, wait = 30000) {
  const headers = body ? { 'Content-Type': 'application/json', 'X-Admin-CSRF': session.csrf } : {};
  if (body?.action === 'login') {
    const { accountSession } = await import('../account-session.js');
    const { session: account } = await accountSession({ optional: true, fresh: true });
    if (account?.access_token) headers.Authorization = 'Bearer ' + account.access_token;
  }
  let response;
  try {
    response = await fetch(query?.startsWith('/') ? query : '/api/admin' + (query ? '?' + new URLSearchParams(query.includes('=') ? query : { action: query }) : ''), {
      method: body ? 'POST' : 'GET', cache: 'no-store', credentials: 'same-origin', headers,
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(wait),
    });
  } catch (error) {
    throw new Error(error.name === 'TimeoutError' ? 'That took too long. Refresh to check whether it went through before trying again.' : 'No connection. Check your internet and try again.', { cause: error });
  }
  const reply = await response.json().catch(() => ({}));
  if (response.ok) return reply;
  if (response.status === 401 && body?.action !== 'login' && session.csrf) document.dispatchEvent(new CustomEvent('os:locked'));
  throw new Error(reply.error || 'That didn’t work. Refresh and try again.');
}

// Data several apps read at once. Loading twice at the same time asks once.
export const data = { roster: null, pulse: null, people: null, failed: {}, at: 0 };
const SOURCES = { roster: 'desk', pulse: 'pulse', people: 'people' };
const watchers = new Set(), pending = {};
export function watch(run) { watchers.add(run); return () => watchers.delete(run); }
export const changed = name => { for (const run of [...watchers]) run(name); };
export function load(...names) {
  return Promise.all(names.map(name => pending[name] ??= api(SOURCES[name]).then(reply => {
    if (!session.csrf) return;
    data[name] = name === 'pulse' ? reply : reply.items;
    data.at = Date.now();
    delete data.failed[name];
  }, error => { data.failed[name] = error.message; }).finally(() => { delete pending[name]; changed(name); })));
}
export function forget() {
  Object.assign(data, { roster: null, pulse: null, people: null, failed: {}, at: 0 });
  watchers.clear();
}
/** Shown instead of a view until its data is here, or when it couldn't be read. */
export function waiting(...names) {
  const failed = names.find(name => !data[name] && data.failed[name]);
  if (failed) return el('div', { class: 'empty' }, el('b', null, 'This didn’t load'), el('p', null, data.failed[failed]), act('Try again', () => load(...names)));
  if (names.some(name => !data[name])) return el('div', { class: 'loading', role: 'status' }, el('span', { class: 'sr' }, 'Loading'), el('i'), el('i'), el('i'));
  return null;
}

// People, as the rest of the workspace names them.
export const makerName = row => row.profile?.name || row.maker || row.name || row.email || 'Someone';
export const accountName = row => row.profile?.name || row.name || row.email || 'Someone';
export const states = { active: 'Live', queued: 'In the queue', paused: 'Paused', deleted: 'Removed' };
/** What a listing still needs before it looks right in public. */
export const missing = row => [
  !row.has_copy && 'no description', !row.logo_url && 'no logo', !row.verified && 'email not confirmed',
].filter(Boolean);
export const missingText = row => missing(row).join(', ').replace(/^./, letter => letter.toUpperCase());

// A line at the foot of the screen after something happened, with one way back.
let quiet;
export function say(text, { undo, bad } = {}) {
  clearTimeout(quiet);
  const box = $('#says');
  const clear = () => box.replaceChildren();
  box.replaceChildren(el('div', { class: bad ? 'say is-bad' : 'say' }, el('span', null, text),
    undo && act('Undo', () => { clear(); undo(); }), el('button', { type: 'button', class: 'plain', 'aria-label': 'Dismiss', onclick: clear }, icon('close', 16))));
  quiet = setTimeout(clear, undo || bad ? 9000 : 5000);
}
/** Runs something that can fail, with the pressed button off while it does. */
export async function busy(button, run) {
  if (button?.disabled) return;
  if (button) button.disabled = true;
  try { return await run(); }
  catch (error) { say(error.message, { bad: true }); }
  finally { if (button) button.disabled = false; }
}

/**
 * Asks before something that is hard to take back, or for the details it needs.
 * Resolves with the values, or null when the owner backs out.
 */
export function ask({ title, text, fields = [], yes = 'Continue', bad = false }) {
  const box = $('#ask');
  if (box.open) return Promise.resolve(null);
  return new Promise(resolve => {
    let answer = null;
    const inputs = fields.map(({ label, note, type = 'text', options, ...props }) => {
      const control = type === 'area' ? el('textarea', { rows: 3, ...props })
        : options ? el('select', props, options.map(([value, name]) => el('option', { value }, name)))
          : el('input', { type, ...props });
      return el('label', { class: type === 'checkbox' ? 'tick' : 'field' }, type === 'checkbox' ? [control, el('span', null, label)] : [el('span', null, label), control], note && el('small', null, note));
    });
    const form = el('form', { method: 'dialog', novalidate: false, onsubmit: event => {
      event.preventDefault();
      answer = Object.fromEntries([...form.elements].filter(input => input.name).map(input => [input.name, input.type === 'checkbox' ? input.checked : input.value.trim()]));
      box.close();
    } }, el('h2', { id: 'ask-title' }, title), text && el('p', null, text), inputs,
    el('div', { class: 'ask-ends' }, el('button', { class: bad ? 'loud is-bad' : 'loud', type: 'submit' }, yes), act('Cancel', () => box.close())));
    box.replaceChildren(form);
    box.addEventListener('close', () => { box.replaceChildren(); resolve(answer); }, { once: true });
    box.showModal();
    (form.querySelector('[autofocus]') || form.querySelector('input,textarea,select') || form.querySelector('.loud')).focus();
  });
}

export const categories = { ai: 'AI', 'developer-tools': 'Developer tools', productivity: 'Productivity', design: 'Design', marketing: 'Marketing', business: 'Business', other: 'Other' };

/** A short list of actions under the button that opened it. */
export function menu(button, items) {
  const box = el('div', { class: 'menu', popover: 'auto', role: 'menu' }, items.filter(Boolean).map(({ label, run, bad }) =>
    el('button', { type: 'button', role: 'menuitem', class: bad ? 'is-bad' : null, onclick: () => { box.hidePopover(); run(); } }, label)));
  box.addEventListener('toggle', event => { if (event.newState === 'closed') { box.remove(); button.removeAttribute('aria-expanded'); } });
  box.addEventListener('keydown', event => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const all = [...box.children];
    all[(all.indexOf(document.activeElement) + by + all.length) % all.length].focus();
  });
  document.body.append(box);
  button.setAttribute('aria-expanded', 'true');
  box.showPopover();
  const at = button.getBoundingClientRect(), up = at.bottom + box.offsetHeight + 16 > innerHeight && at.top > box.offsetHeight;
  box.style.left = Math.max(8, Math.min(at.right - box.offsetWidth, innerWidth - box.offsetWidth - 8)) + 'px';
  box.style.top = (up ? at.top - box.offsetHeight - 6 : at.bottom + 6) + 'px';
  box.firstElementChild?.focus();
}

/** Replaces a list without losing the keyboard's place in it. */
export function refill(container, ...nodes) {
  const key = container.contains(document.activeElement) ? document.activeElement.closest('[data-key]')?.dataset.key : null;
  const name = key && document.activeElement.dataset.do;
  container.replaceChildren(...nodes.flat(Infinity).filter(Boolean));
  if (!key) return;
  const row = container.querySelector(`[data-key="${CSS.escape(key)}"]`);
  (name && row?.querySelector(`[data-do="${CSS.escape(name)}"]`) || row?.querySelector('button,a,input'))?.focus({ preventScroll: true });
}

/** The top of every app: its name, one line about now, and what can be started from here. */
export const head = (title, line, ...ends) => el('header', { class: 'head' },
  el('div', null, el('h1', { tabindex: '-1' }, title), line && el('p', null, line)), ends.length > 0 && el('div', { class: 'head-ends' }, ends));
export const panel = (title, ...children) => el('section', { class: 'panel' }, title && el('h2', null, title), children);
export const figure = (label, value, note, extra) => el('div', { class: 'figure' }, el('span', null, label), el('b', null, value), note && el('small', null, note), extra);
export function search(label, value, run) {
  let wait;
  return el('label', { class: 'search' }, icon('search', 18), el('span', { class: 'sr' }, label),
    el('input', { type: 'search', placeholder: label, value, autocomplete: 'off', spellcheck: 'false', data: { search: '' }, oninput: event => { clearTimeout(wait); wait = setTimeout(() => run(event.target.value.trim().toLowerCase()), 90); } }));
}

const parts = { name: 'name', tagline: 'tagline', description: 'description', category_slug: 'category', url: 'website', logo_url: 'logo' };
const removed = detail => detail?.points ? plural(detail.points, 'point') : 'points';
/** One line of the change log, in words. */
export function told({ command, detail = {} }) {
  const note = detail.note ? `: ${detail.note}` : '';
  return {
    edited: `Edited the ${new Intl.ListFormat('en').format((detail.changed || []).map(name => parts[name] || name))}`,
    remove: 'Removed', pause: 'Paused', restore: 'Brought back', launch: 'Launched ahead of its day', extend: 'Given 30 more days',
    schedule: detail.date ? `Moved from ${onDay(detail.date)}` : 'Moved', gift: 'Given a permanent launch', ungift: 'Permanent launch taken back', revive: 'Put live again',
    points_taken: `Took off ${removed(detail)}${note}`, points_returned: `Put back ${removed(detail)}`,
    wallet_given: `Given ${removed(detail)} for the wallet${note}`, wallet_taken: `Took back ${removed(detail)} from the wallet${note}`,
    founder_on: 'Made a founding maker', founder_off: 'No longer a founding maker', review_hidden: 'Hid a review', review_shown: 'Showed a review again',
    sponsor_place: `Placed ${detail.name} in slot ${detail.slot}`, sponsor_edit: `Edited ${detail.name} in slot ${detail.slot}`,
    sponsor_extend: `Extended ${detail.name} in slot ${detail.slot}`, sponsor_stop: `Stopped ${detail.name} in slot ${detail.slot}`,
  }[command] || command;
}
