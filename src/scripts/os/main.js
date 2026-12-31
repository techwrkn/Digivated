// The workspace itself: signing in, the dock, the bar at the top, and which app is on the sheet.
import '../d-eyes.js';
import '../pick.js';
import '../theme-switch.js';
import { $, api, data, el, forget, load, num, say, session, watch } from './core.js';
import { APP_LIST, OLD_NAMES } from './apps.js';
import { finder } from './finder.js';
import { needs, open as home } from './apps/home.js';
import { open as launches } from './apps/launches.js';
import { open as library } from './apps/library.js';
import { open as moneyApp } from './apps/money.js';
import { open as news } from './apps/news.js';
import { open as numbers } from './apps/numbers.js';
import { open as people } from './apps/people.js';
import { open as settings } from './apps/settings.js';
import { open as talk } from './apps/talk.js';
import { pref } from './prefs.js';
import { closeAll, closeTop, windowCount } from './windows.js';

import { open as directories } from './apps/directories.js';

const apps = { home, launches, people, money: moneyApp, talk, news, numbers, library, settings, directories };
const names = Object.fromEntries(APP_LIST);
const lock = $('#lock'), os = $('#os'), sheet = $('#sheet'), form = $('#lock-form'), password = $('#lock-password'), note = $('#lock-note');
let now = '', stop = null, find = null;

function route() {
  const asked = location.hash.slice(1), name = OLD_NAMES[asked] || asked;
  return Object.hasOwn(apps, name) ? name : pref('start', 'home');
}
function go(name, params, { quiet } = {}) {
  if (!Object.hasOwn(apps, name)) name = 'home';
  if (!quiet && location.hash !== '#' + name) history.pushState(null, '', '#' + name);
  const again = now === name && !params;
  now = name;
  document.title = `${names[name]} | Digivated`;
  for (const button of document.querySelectorAll('[data-app]')) button.dataset.app === name ? button.setAttribute('aria-current', 'page') : button.removeAttribute('aria-current');
  $('#more').classList.toggle('is-on', !$(`.phone-bar [data-app="${name}"]`));
  if (again) { sheet.scrollTo({ top: 0, behavior: 'instant' }); return; }
  stop?.();
  stop = null;
  sheet.replaceChildren(el('div', { class: 'app', data: { name } }));
  sheet.scrollTop = 0;
  stop = apps[name](sheet.firstElementChild, { go, params: params || {}, leave }) || null;
  if (!quiet) $('h1', sheet)?.focus({ preventScroll: true });
}

const refresh = async () => { $('#refresh').disabled = true; await load('roster', 'pulse', 'people'); $('#refresh').disabled = false; const failed = Object.values(data.failed)[0]; say(failed || 'Up to date.', { bad: Boolean(failed) }); };
/** Numbers beside the apps that have something waiting. */
function counts() {
  const waiting = { talk: data.pulse?.commentsWaiting || 0, news: data.pulse?.news?.review || 0, home: data.roster && data.pulse ? needs(go).length : 0 };
  for (const [name, count] of Object.entries(waiting)) for (const button of document.querySelectorAll(`[data-app="${name}"]`)) {
    const mark = $('.count', button);
    mark.textContent = count ? num(count) : '';
    button.setAttribute('aria-label', count ? `${names[name]}, ${num(count)} waiting` : names[name]);
  }
}
function clock() {
  const at = new Date();
  $('#lock-time').textContent = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/, '');
  $('#lock-date').textContent = at.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const next = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate() + 1, 0, 2) - at, hours = Math.floor(next / 3600e3), minutes = Math.floor(next / 60e3) % 60;
  $('#next').textContent = `${hours ? hours + 'h ' : ''}${minutes}m`;
}

function signedIn(csrf) {
  session.csrf = csrf;
  password.value = '';
  lock.hidden = true;
  os.hidden = false;
  document.body.classList.add('is-in');
  watch(counts);
  now = '';
  go(route(), undefined, { quiet: true });
  load('roster', 'pulse', 'people');
}
function signedOut(text = '') {
  const was = Boolean(session.csrf);
  session.csrf = '';
  stop?.();
  stop = null;
  closeAll();
  forget();
  for (const box of document.querySelectorAll('dialog[open]')) box.close();
  sheet.replaceChildren();
  $('#says').replaceChildren();
  os.hidden = true;
  lock.hidden = false;
  document.body.classList.remove('is-in');
  document.title = 'Owner dashboard | Digivated';
  note.textContent = text;
  if (was) password.focus();
}
async function leave() {
  try { await api('', { action: 'logout' }); signedOut('You’re signed out.'); }
  catch (error) { say(error.message, { bad: true }); }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('button', form);
  button.disabled = true;
  note.textContent = 'Signing in';
  try { signedIn((await api('', { action: 'login', password: password.value })).csrf); note.textContent = ''; }
  catch (error) { note.textContent = error.message; password.select(); lock.classList.remove('is-wrong'); requestAnimationFrame(() => lock.classList.add('is-wrong')); }
  button.disabled = false;
});
document.addEventListener('os:locked', () => signedOut('Your session ended. Sign in again.'));

find = finder({ go, refresh, leave });
for (const button of document.querySelectorAll('[data-app]')) button.addEventListener('click', () => { $('#all-apps').close(); go(button.dataset.app); });
$('#open-finder').addEventListener('click', () => find());
$('#open-finder-phone').addEventListener('click', () => find());
$('#refresh').addEventListener('click', refresh);
$('#more').addEventListener('click', () => $('#all-apps').showModal());
$('#all-apps').addEventListener('click', event => { if (event.target === event.currentTarget) event.currentTarget.close(); });
addEventListener('popstate', () => { if (session.csrf && !closeTop()) go(route(), undefined, { quiet: true }); });
document.addEventListener('keydown', event => {
  if (!session.csrf) return;
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); find(); return; }
  if (event.metaKey || event.ctrlKey || event.altKey || $('dialog[open]') || event.target.closest('input,textarea,select,[role=slider],[popover]')) return;
  if (event.key === '/') { const field = $('[data-search]', sheet); event.preventDefault(); field ? field.focus() : find(); }
  else if (/^[1-9]$/.test(event.key) && !windowCount()) go(APP_LIST[event.key - 1][0]);
  else if (event.key.toLowerCase() === 'r') refresh();
});

// Fresh numbers while the workspace is in view, but never under something the owner is in the middle of.
const idle = () => session.csrf && !document.hidden && !$('dialog[open]') && !$('.is-dragging') && !$(':popover-open');
setInterval(() => { clock(); if (idle() && Date.now() - data.at > 90e3) load('roster', 'pulse'); }, 15e3);
document.addEventListener('visibilitychange', () => { if (idle() && Date.now() - data.at > 30e3) load('roster', 'pulse'); });
clock();
api('session').then(reply => signedIn(reply.csrf)).catch(error => signedOut(/sign in/i.test(error.message) ? '' : error.message));
