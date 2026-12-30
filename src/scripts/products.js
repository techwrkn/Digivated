// The product list on /products and /categories/. The server draws every state of it, so searching,
// sorting and filtering ask for the same address a link would and swap in the answer.
import { accountData, api, number } from './v2-common.js';
import { upvoteButton } from './v2-upvote.js';

const root = document.querySelector('[data-products]');
const find = (selector, from = root) => from.querySelector(selector);
let asking;
let typing;

/* ---------- Cards ---------- */
function fixLogo(image) {
  const frame = image.parentElement;
  const letter = () => frame.replaceChildren(frame.dataset.letter);
  if (image.complete && !image.naturalWidth && image.currentSrc) letter();
  else image.addEventListener('error', letter, { once: true });
}

async function wakeCards(cards) {
  const places = new Map();
  for (const card of cards) {
    for (const image of card.querySelectorAll('.wall-icon img')) fixLogo(image);
    const place = card.querySelector('[data-upvote]');
    const item = { id: place.dataset.upvote, name: place.dataset.name, upvotes: Number(place.dataset.votes) };
    places.set(item.id, { place, item });
    place.replaceChildren(upvoteButton(item));
  }
  // Members see what they already upvoted, and their own product can't be.
  if (!places.size || !await accountData()) return;
  try {
    const { upvoted, owned } = await api('/api/wall?view=votes&ids=' + [...places.keys()].join(','), { auth: true });
    for (const id of new Set([...upvoted, ...owned])) {
      const { place, item } = places.get(id) || {};
      if (!place || place.contains(document.activeElement) || find('[aria-pressed=true]', place)) continue;
      place.replaceChildren(upvoteButton({ ...item, upvoted: upvoted.includes(id), owned: owned.includes(id) }));
    }
  } catch { /* An upvote still answers with the saved state. */ }
}

/* ---------- Moving through the list ---------- */
/** The address the controls describe. Defaults stay out of it, so a plain list keeps its plain address. */
function wanted(path = location.pathname) {
  const params = new URLSearchParams();
  const q = find('#product-q').value.replace(/\s+/g, ' ').trim();
  const sort = find('[data-product-sort]').value;
  if (q) params.set('q', q);
  if (sort !== 'match' && !(sort === 'newest' && !q)) params.set('sort', sort);
  return path + (params.size ? '?' + params : '');
}

async function read(url) {
  asking?.abort();
  const mine = asking = new AbortController();
  const results = find('[data-product-results]');
  const slow = setTimeout(() => results.setAttribute('aria-busy', 'true'), 140);
  try {
    const answer = await fetch(url, { signal: mine.signal, headers: { Accept: 'text/html' } });
    const next = new DOMParser().parseFromString(await answer.text(), 'text/html');
    if (!find('[data-product-results]', next)) throw new Error('No list came back.');
    return next;
  } finally {
    clearTimeout(slow);
    if (asking === mine) results.removeAttribute('aria-busy');
  }
}

async function go(url, { keep = 'push', typed = false } = {}) {
  clearTimeout(typing);
  let next;
  try { next = await read(url); } catch (error) {
    if (error.name !== 'AbortError') location.assign(url);
    return;
  }
  if (keep !== 'none') history[keep + 'State'](null, '', url);
  document.title = next.title;
  const canonical = document.querySelector('link[rel=canonical]');
  if (canonical) canonical.href = next.querySelector('link[rel=canonical]').href;
  const sort = find('[data-product-sort] [selected]', next).value;
  for (const part of ['h1', '[data-products-intro]', '[data-product-count]', '[data-product-sort]', '[data-product-results]', '[data-products-foot]']) {
    find(part).replaceChildren(...find(part, next).childNodes);
  }
  find('[data-product-sort]').value = sort;
  // The words and the field stay in place: the blue line slides, and nobody loses their cursor.
  const words = [...root.querySelectorAll('.product-topics a')];
  for (const link of next.querySelectorAll('.product-topics a')) {
    const old = words.find(word => new URL(word.href).pathname === new URL(link.href, location.origin).pathname);
    if (!old) continue;
    old.href = link.getAttribute('href');
    old.replaceChildren(...link.childNodes);
    if (link.hasAttribute('aria-current')) old.setAttribute('aria-current', 'page'); else old.removeAttribute('aria-current');
  }
  find('[data-product-search]').action = find('[data-product-search]', next).getAttribute('action');
  if (!typed) find('#product-q').value = find('#product-q', next).value;
  const clear = find('[data-product-clear]'), fresh = find('[data-product-clear]', next);
  clear.hidden = fresh.hidden; clear.href = fresh.getAttribute('href');
  showWord();
  void wakeCards(root.querySelectorAll('.product-card'));
}

/** On a phone the words scroll sideways; the chosen one is brought into view. */
function showWord() {
  const row = find('.product-topics'), on = find('[aria-current]', row);
  if (!on) return;
  let picker = find('.compact-topics');
  if (!picker) {
    picker = document.createElement('select');
    picker.className = 'compact-topics';
    picker.setAttribute('aria-label', 'Product category');
    picker.setAttribute('data-native-touch-picker', '');
    picker.addEventListener('change', () => void go(wanted(picker.value)));
    find('.product-bar').prepend(picker);
    row.classList.add('has-picker');
  }
  picker.replaceChildren(...Array.from(row.querySelectorAll('a'), link => {
    const label = link.firstChild.textContent.trim();
    return new Option(label === 'All' ? 'All categories' : label, new URL(link.href).pathname, link === on, link === on);
  }));
  if (row.scrollWidth <= row.clientWidth) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  row.scrollTo({ left: on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2, behavior: calm ? 'auto' : 'smooth' });
}

async function more(link, byKey) {
  if (link.getAttribute('aria-disabled')) return;
  link.setAttribute('aria-disabled', 'true');
  let next;
  try { next = await read(link.href); } catch (error) {
    link.removeAttribute('aria-disabled');
    if (error.name !== 'AbortError') location.assign(link.href);
    return;
  }
  const shown = new Set([...root.querySelectorAll('.product-card')].map(card => card.dataset.slug));
  // A launch since this page opened moves everything down one, so skip what is already here.
  const cards = [...next.querySelectorAll('.product-card')].filter(card => !shown.has(card.dataset.slug));
  find('.product-grid').append(...cards);
  const { first } = find('.product-more p').dataset;
  find('.product-more').replaceChildren(...find('.product-more', next).childNodes);
  const line = find('.product-more p'), { last, total } = line.dataset;
  line.dataset.first = first;
  line.textContent = `Showing ${first === '1' ? '' : number(first) + ' to '}${number(last)} of ${number(total)}`;
  if (byKey) find('h3 a', cards[0] || root)?.focus({ preventScroll: true });
  void wakeCards(cards);
}

/* ---------- Hands ---------- */
if (root && find('[data-product-results]')) {
  const plain = event => !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.button;
  root.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link) return;
    const card = link.closest('.product-card');
    if (link.matches('.product-visit')) {
      window.digivatedTrack?.('project_site_visit', { placement: 'directory' });
      // A direct link skips the redirect that counts visits, so count it here.
      if (link.hasAttribute('data-direct')) void fetch('/api/ref/' + card.dataset.slug, { redirect: 'manual', keepalive: true }).catch(() => {});
      return;
    }
    if (!plain(event)) return;
    if (link.matches('h3 a') && card) {
      // The icon travels with the click and becomes the icon on the product page.
      find('.wall-icon', card).style.viewTransitionName = 'floor-product';
      return;
    }
    if (link.matches('[data-more]')) { event.preventDefault(); void more(link, event.detail === 0); return; }
    if (link.matches('.product-more ol a')) {
      event.preventDefault();
      void go(link.href).then(() => { find('.product-bar').scrollIntoView({ block: 'start' }); if (!event.detail) find('.product-card h3 a')?.focus({ preventScroll: true }); });
      return;
    }
    if (link.matches('[data-product-clear]')) { event.preventDefault(); find('#product-q').value = ''; find('#product-q').focus(); void go(link.href); return; }
    if (link.matches('.product-topics a')) { event.preventDefault(); void go(wanted(new URL(link.href).pathname)); }
  });
  find('[data-product-search]').addEventListener('submit', event => { event.preventDefault(); void go(wanted(), { typed: true }); find('#product-q').blur(); });
  find('#product-q').addEventListener('input', () => {
    clearTimeout(typing);
    typing = setTimeout(() => {
      const select = find('[data-product-sort]');
      // A first search leads with the closest names, not with the order the full list was in.
      if (!new URLSearchParams(location.search).get('q') && select.value === 'newest') select.prepend(new Option('Best match', 'match', true, true));
      void go(wanted(), { keep: 'replace', typed: true });
    }, 260);
  });
  root.addEventListener('change', event => { if (event.target.matches('[data-product-sort]')) void go(wanted()); });
  addEventListener('popstate', () => { if (!location.hash) void go(location.pathname + location.search, { keep: 'none' }); });
  addEventListener('pageshow', event => { if (event.persisted) for (const mark of root.querySelectorAll('.wall-icon')) mark.style.viewTransitionName = ''; });
  showWord();
  void wakeCards(root.querySelectorAll('.product-card'));
}
