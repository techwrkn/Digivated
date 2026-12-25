// Community: makers sorted by the reason you have to talk to them.
// Reads the public profile list; "Get in touch" opens the message sheet (reach-out.js) and Follow uses the shared button.
import { reasonById, wantsLine } from '../lib/reasons.mjs';
import { followButton } from './follow-controls.js';
import { reachOut } from './reach-out.js';
import { roll } from './text-motion.js';
import { el } from './v2-common.js';

const root = document.querySelector('[data-people]');
if (root) {
  const get = name => root.querySelector(`[data-people-${name}]`);
  const list = get('list'), brief = get('brief'), status = get('status'), more = get('more'), reset = get('reset');
  const search = get('search'), sort = get('sort'), reasonPick = get('reason');
  const count = get('count'), floorCount = get('floor'), latest = get('latest');
  const slots = [...get('faces').children];
  const PAGE = 30;
  const TONES = ['#526c89', '#a06936', '#397373', '#715a92', '#2f765c', '#b0562f', '#386981', '#666489'];
  const products = new Map(); // maker address or @handle -> their best-ranked product on The Floor
  let people = [], shown = PAGE, query = '', next = 0, loading = false, failed = false;

  const reason = () => reasonPick.value;
  const roleOf = person => person.role === 'browser' ? 'browser' : 'maker';
  const idHref = person => '/creator?id=' + encodeURIComponent(person.id);
  // Links use the profile's real address; Follow keeps the id form it reads the account from.
  const hrefOf = person => /^\/creator\/[a-z0-9][a-z0-9-]*$/.test(person.path || '') ? person.path : idHref(person);
  const productOf = person => products.get(idHref(person)) || (person.handle && products.get('/@' + person.handle.toLowerCase())) || null;
  // The server fills empty profiles with a neutral line; it says nothing about the person.
  const aboutOf = person => [person.headline, person.bio].find(text => text && !['Community member', 'Part of the Digivated community.'].includes(text)) || '';
  const hasPhoto = person => !!person.logoUrl && person.logoUrl !== '/community-avatar.svg';
  const isBrief = person => !aboutOf(person) && !productOf(person) && !person.reach?.length;
  const toneOf = id => TONES[[...String(id)].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 7) % TONES.length];

  const avatar = (person, className = 'people-avatar') => {
    const face = el('span', { class: className, 'aria-hidden': 'true', style: `--tone:${toneOf(person.id)}` }, String(person.name || 'M').trim().slice(0, 1).toUpperCase());
    if (hasPhoto(person)) face.append(el('img', { src: person.logoUrl, alt: '', loading: 'lazy', decoding: 'async', onerror: event => event.target.remove() }));
    return face;
  };
  const productLine = person => {
    const product = productOf(person);
    if (!product) return null;
    const points = Number(product.total_points) || 0;
    return el('a', { class: 'people-product', href: '/p/' + encodeURIComponent(product.slug) },
      /^(?:\/(?!\/)|https:\/\/)/.test(product.logo_url || '') ? el('img', { src: product.logo_url, alt: '', width: 24, height: 24, loading: 'lazy', decoding: 'async', onerror: event => event.target.remove() }) : null,
      el('b', {}, product.name), ' ', el('span', {}, `#${product.rank}, ${points} ${points === 1 ? 'pt' : 'pts'}`));
  };
  const follow = person => followButton(idHref(person), person.name, { size: 'lg' });

  const card = person => {
    const about = aboutOf(person), wants = wantsLine(person.openTo);
    const actions = el('div', { class: 'people-do' }, person.reach?.length
      ? el('button', { type: 'button', class: 'wall-btn', 'aria-label': `Get in touch with ${person.name}`, onclick: () => reachOut({ ...person, product: productOf(person)?.name || '' }, { reason: reasonById(reason())?.id }) }, 'Get in touch') : null, follow(person));
    return el('li', { class: 'people-card' },
      el('a', { class: 'people-link', href: hrefOf(person) }, avatar(person),
        el('span', { class: 'people-name' }, el('strong', { title: person.name }, person.name),
          roleOf(person) === 'browser' ? el('span', { class: 'people-role' }, 'Early adopter') : null,
          about ? el('span', { class: 'people-about' }, about) : null)),
      el('p', { class: 'people-wants' }, wants ? [el('span', {}, 'Looking for '), wants] : null),
      productLine(person) || el('span', { class: 'people-product is-none' }), actions);
  };
  const briefCard = person => el('li', { class: 'people-card is-brief' },
    el('a', { class: 'people-link', href: hrefOf(person) }, avatar(person), el('span', { class: 'people-name' }, el('strong', { title: person.name }, person.name))), follow(person));

  // Makers with a product on The Floor lead in rank order, then people who filled in their profile.
  const byActivity = items => items.map((person, index) => ({ person, index, rank: productOf(person)?.rank ?? Infinity, filled: (aboutOf(person) ? 1 : 0) + (hasPhoto(person) ? 1 : 0) + (person.reach?.length ? 1 : 0) }))
    .sort((a, b) => (a.rank === b.rank ? 0 : a.rank - b.rank) || b.filled - a.filled || a.index - b.index).map(item => item.person);
  const fits = person => reason() === 'all' || (reason() === 'browser' ? roleOf(person) === 'browser' : !!person.openTo?.includes(reason()));
  const visible = () => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = people.filter(person => fits(person)
      && words.every(word => `${person.name} ${person.headline || ''} ${person.bio || ''} ${person.building || ''} ${(person.skills || []).join(' ')} ${person.path?.split('/').pop() || ''} ${productOf(person)?.name || ''}`.toLowerCase().includes(word)));
    if (sort.value === 'active') return byActivity(matches);
    return sort.value === 'name' ? matches.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })) : matches;
  };

  // The crowd: people who fit stand up, everyone else ducks behind the line.
  const paintCrowd = matches => {
    const pictured = byActivity(people).filter(hasPhoto);
    const fitting = pictured.filter(person => matches.includes(person));
    const line = [...fitting, ...pictured.filter(person => !fitting.includes(person))].slice(0, slots.length);
    // Spread the people who stand up across the row, so a short answer is not a clump on the left.
    const up = line.filter(person => fitting.includes(person)), down = line.filter(person => !fitting.includes(person));
    const every = up.length ? line.length / up.length : 0;
    slots.forEach((slot, index) => {
      const stands = up.length > 0 && Math.floor((index + 1) / every + 1e-6) > Math.floor(index / every + 1e-6) && index < line.length;
      const person = (stands ? up : down).shift() || down.shift() || up.shift();
      const change = () => {
        if (slot.dataset.id !== (person?.id || '')) {
          slot.dataset.id = person?.id || '';
          slot.replaceChildren(...(person ? [el('a', { href: hrefOf(person), tabindex: -1, title: person.name }, avatar(person, 'crowd-photo'))] : []));
        }
        slot.classList.toggle('is-up', !!person && fitting.includes(person));
      };
      if (slot.dataset.id && slot.dataset.id !== person?.id && slot.classList.contains('is-up')) { slot.classList.remove('is-up'); setTimeout(change, 260); }
      else change();
    });
  };

  const render = () => {
    const matches = visible();
    const apart = sort.value === 'active' && !query && reason() === 'all';
    const full = apart ? matches.filter(person => !isBrief(person)) : matches, light = apart ? matches.filter(isBrief) : [];
    const early = !full.length ? light : full.length <= shown ? light : [];
    list.replaceChildren(...full.slice(0, shown).map(card));
    brief.hidden = !early.length;
    brief.querySelector('ul').replaceChildren(...early.map(briefCard));
    paintCrowd(matches);
    reset.hidden = !(query || reason() !== 'all') || matches.length > 0;
    more.hidden = full.length <= shown && next == null;
    more.textContent = failed ? 'Try again' : 'Show more members';
    if (people.length) {
      roll(count, `${people.length}${next != null ? '+' : ''} ${people.length === 1 ? 'person' : 'people'} on Digivated`);
      const listed = people.filter(productOf).length;
      floorCount.hidden = !listed;
      floorCount.textContent = listed ? `, ${listed} on The Floor` : '';
    }
    if (failed) status.textContent = 'Couldn’t load members. Please try again.';
    else if (!people.length) status.textContent = 'No public profiles yet. Be the first.';
    else if (!matches.length && next != null) status.textContent = 'No matches in the loaded members. Load more to keep looking.';
    else if (!matches.length) status.textContent = query ? `No one matches “${query}”.` : 'No one has asked for that yet. Say it on your own profile and be the first.';
    else status.textContent = `${matches.length}${next != null ? '+' : ''} ${matches.length === 1 ? 'person' : 'people'}`;
    status.classList.toggle('is-quiet', apart && !!matches.length && !failed);
  };

  const load = async () => {
    if (loading || next == null) return;
    loading = true; more.disabled = true;
    try {
      const response = await fetch('/api/creator-profile?action=discover' + (next ? `&offset=${next}` : ''), { cache: 'no-store', signal: AbortSignal.timeout(12000) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(data.creators)) throw Error('Invalid directory response');
      failed = false;
      const seen = new Set(people.map(person => person.id));
      for (const person of data.creators) {
        if (!person?.id || !person.name || seen.has(person.id)) continue;
        seen.add(person.id);
        people.push(person);
      }
      next = Number.isInteger(data.next) && data.next > next ? data.next : null;
    } catch { failed = true; }
    finally { loading = false; more.disabled = false; render(); }
  };

  more.addEventListener('click', async () => {
    if (!failed) shown += PAGE;
    if (visible().length < shown && next != null) await load();
    else render();
  });
  sort.addEventListener('change', render);
  reasonPick.addEventListener('change', () => {
    shown = PAGE;
    history.replaceState(null, '', reason() === 'all' ? location.pathname : '?for=' + reason());
    render();
  });
  let typing = 0;
  reset.addEventListener('click', () => {
    clearTimeout(typing);
    query = search.value = '';
    reasonPick.value = 'all';
    history.replaceState(null, '', location.pathname);
    render();
    search.focus();
  });
  search.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { query = search.value.trim().slice(0, 100); shown = PAGE; render(); }, 120); });
  const asked = new URLSearchParams(location.search).get('for');
  if ([...reasonPick.options].some(option => option.value === asked)) reasonPick.value = asked;

  // Live details from the rest of the site. The page works without them.
  const extra = async path => {
    try { const response = await fetch(path, { priority: 'low', signal: AbortSignal.timeout(8000) }); return response.ok ? await response.json() : null; } catch { return null; }
  };
  const loadProducts = async () => {
    const data = await extra('/api/wall?mode=all');
    if (!Array.isArray(data?.listings)) return;
    for (const item of data.listings) {
      const address = String(item?.maker?.url || '');
      const key = address.startsWith('/@') ? address.toLowerCase() : address;
      if (key && item.slug && item.name && Number.isInteger(item.rank) && !(products.get(key)?.rank < item.rank)) products.set(key, item);
    }
    if (people.length) render();
  };
  const loadThreads = async () => {
    const data = await extra('/api/threads?sort=new');
    const threads = (Array.isArray(data?.threads) ? data.threads : []).filter(thread => thread?.title && /^[a-z0-9-]+$/.test(thread.slug || '')).slice(0, 2);
    if (!threads.length) return;
    latest.replaceChildren(...threads.map(thread => {
      const replies = Number(thread.comments) || 0;
      return el('li', {}, el('a', { href: '/threads/' + thread.slug }, el('strong', {}, thread.title),
        el('span', {}, `${thread.author?.name || 'A member'}, ${replies ? `${replies} ${replies === 1 ? 'reply' : 'replies'}` : 'no replies yet'}`)));
    }));
    latest.hidden = false;
  };
  load(); loadProducts(); loadThreads();
}
