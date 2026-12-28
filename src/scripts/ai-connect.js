// The connect page: one shelf of apps, one card for the chosen one, and a few questions answered with the real cards.
import './copy.js';
import css from '../../server/mcp/view/card.css?raw';
import { h, makeDrawings } from '../../server/mcp/view/draw.js';
import { questions } from '../data/ai-questions.mjs';
import { glide } from './glide.js';

/* ---------- The shelf ---------- */

const shelf = document.querySelector('[data-app-shelf]');
const cards = new Map([...document.querySelectorAll('[data-app-card]')].map(card => [card.id, card]));
const still = matchMedia('(prefers-reduced-motion: reduce)'), EASE = 'cubic-bezier(.2,.8,.2,1)';

function choose(id, { move = false } = {}) {
  if (!cards.has(id)) return;
  shelf.querySelector(`[value="${id}"]`).checked = true;
  for (const [name, card] of cards) card.hidden = name !== id;
  shelf.dispatchEvent(new Event('change'));
  const card = cards.get(id), top = card.getBoundingClientRect().top;
  // On a phone the card sits under the shelf, so the page goes to it.
  if (move && (top < 0 || top > innerHeight * .55)) card.scrollIntoView({ block: 'start', behavior: still.matches ? 'auto' : 'smooth' });
}
const linked = () => { let id; try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; } choose(id, { move: true }); };

glide(shelf);
// A pointer goes to the card. The arrow keys only look around.
let pointed = false;
shelf.addEventListener('pointerdown', () => { pointed = true; });
shelf.addEventListener('keydown', () => { pointed = false; });
shelf.addEventListener('input', event => {
  history.replaceState(history.state, '', '#' + event.target.value);
  choose(event.target.value, { move: pointed });
});
addEventListener('hashchange', linked);
linked();

// A link into an app does nothing when the app is not installed, so the other way opens beside it.
for (const link of document.querySelectorAll('[data-opens]')) {
  link.addEventListener('click', () => setTimeout(() => {
    if (document.hidden || !document.hasFocus()) return;
    const card = link.closest('[data-app-card]'), more = card.querySelector('details');
    card.querySelector('[data-app-status]').textContent = `If ${link.dataset.opens} did not open, ${more ? 'use the lines below' : 'copy the address and add it yourself'}.`;
    if (more) more.open = true;
  }, 1600));
}

/* ---------- The questions ---------- */

const ask = document.querySelector('[data-ask]');
const picks = ask.querySelector('[data-ask-list]'), said = ask.querySelector('[data-ask-said]'), box = ask.querySelector('[data-ask-card]'), about = ask.querySelector('[data-ask-about]');
const sheet = new CSSStyleSheet();
sheet.replaceSync(css);
const room = box.attachShadow({ mode: 'open' });
room.adoptedStyleSheets = [sheet];
const drawings = makeDrawings({ visit: url => { location.href = url.replace(/^https:\/\/digivated\.com(?=\/)/, ''); } });
const body = (...kids) => h('div', { class: 'body' }, kids);
const answers = new Map();
const answerTo = item => {
  if (item.example) return Promise.resolve(item.example());
  if (!answers.has(item.id)) answers.set(item.id, fetch(item.from).then(response => response.ok ? response.json() : Promise.reject(new Error(String(response.status)))).catch(error => { answers.delete(item.id); throw error; }));
  return answers.get(item.id);
};
let turn = 0;
async function reply(id) {
  const item = questions.find(one => one.id === id), mine = ++turn;
  said.textContent = item.ask;
  about.textContent = '';
  box.setAttribute('aria-busy', 'true');
  const wait = setTimeout(() => room.replaceChildren(body(h('div', { class: 'wait' }, h('i'), h('i'), h('i'), h('i')))), 120);
  const data = await answerTo(item).catch(() => null);
  clearTimeout(wait);
  if (mine !== turn) return;
  const before = box.offsetHeight;
  box.removeAttribute('aria-busy');
  room.replaceChildren(body(data ? drawings[item.view](data) : h('p', { class: 'soft' }, 'This could not be loaded. Try again in a minute.')));
  about.textContent = !data ? '' : item.example ? 'An example. Yours shows your own product.' : 'Live from Digivated, right now.';
  if (still.matches) return;
  // The card grows or shrinks to its new answer, so the page below it slides instead of jumping.
  box.animate([{ height: before + 'px' }, { height: box.offsetHeight + 'px' }], { duration: 420, easing: EASE });
  for (const [part, delay] of [[said, 0], [room.firstChild, 60]]) part.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay, easing: EASE, fill: 'backwards' });
}
glide(picks);
picks.addEventListener('change', event => { if (event.target.name === 'question') void reply(event.target.value); });
// Nothing is loaded until the questions come near the screen.
new IntersectionObserver((entries, watcher) => {
  if (!entries.some(entry => entry.isIntersecting)) return;
  watcher.disconnect();
  void reply(picks.querySelector(':checked').value);
}, { rootMargin: '300px' }).observe(ask);
