// People: find makers and members and follow them, like "Who to follow" on X and the
// makers list on Product Hunt. Reads the public profile list (every profile with a name is
// listed as soon as it is saved); Follow uses the shared buttons.
import { followButton } from './follow-controls.js';

const root = document.querySelector('[data-people]');
if (root) {
  const list = root.querySelector('[data-people-list]');
  const status = root.querySelector('[data-people-status]');
  const more = root.querySelector('[data-people-more]');
  const search = root.querySelector('[data-people-search]');
  const filters = [...root.querySelectorAll('[data-people-filter]')];
  const spotlight = root.querySelector('[data-people-spotlight]');
  const spotList = root.querySelector('[data-people-spot-list]');
  const crowd = root.querySelector('[data-people-crowd]');
  const faces = root.querySelector('[data-people-faces]');
  const count = root.querySelector('[data-people-count]');
  const sort = root.querySelector('[data-people-sort]');
  const reset = root.querySelector('[data-people-reset]');
  const rotate = root.querySelector('[data-people-rotate]');
  const PAGE = 24;
  let start = 0, failed = false;
  const TONES = ['#526c89', '#a06936', '#397373', '#715a92', '#2f765c', '#b0562f', '#386981', '#666489'];
  let people = [], shown = PAGE, filter = 'all', query = '', next = 0, loading = false;
  const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node; };
  const roleOf = person => person.role === 'browser' ? 'browser' : 'maker';
  const idHref = person => '/creator?id=' + encodeURIComponent(person.id);
  // Links use the profile's real address; Follow keeps the id form it reads the account from.
  const hrefOf = person => /^\/creator\/[a-z0-9][a-z0-9-]*$/.test(person.path || '') ? person.path : idHref(person);
  const toneOf = id => TONES[[...String(id)].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 7) % TONES.length];

  const avatar = (person, className = 'people-avatar') => {
    const face = el('span', className); face.setAttribute('aria-hidden', 'true');
    face.style.setProperty('--tone', toneOf(person.id));
    face.textContent = String(person.name || 'M').trim().slice(0, 1).toUpperCase();
    if (person.logoUrl) {
      const image = new Image(); image.src = person.logoUrl; image.alt = ''; image.loading = 'lazy'; image.decoding = 'async';
      image.addEventListener('error', () => image.remove(), { once: true }); face.append(image);
    }
    return face;
  };
  const nameLine = person => {
    const name = el('span', 'people-name');
    name.append(el('strong', null, person.name), el('span', `people-role is-${roleOf(person)}`, roleOf(person) === 'browser' ? 'Browser' : 'Maker'));
    return name;
  };

  const card = person => {
    const item = el('li', 'people-card');
    const link = el('a', 'people-link'); link.href = hrefOf(person);
    const copy = el('span', 'people-copy');
    copy.append(nameLine(person));
    const about = person.headline || person.bio;
    if (about) copy.append(el('span', 'people-about', about));
    link.append(avatar(person), copy);
    item.append(link);
    const follow = followButton(idHref(person), person.name, { size: 'lg' });
    if (follow) item.append(follow);
    return item;
  };

  const spotCard = person => {
    const item = el('li', 'people-spot');
    const link = el('a', 'people-spot-link'); link.href = hrefOf(person);
    link.append(avatar(person, 'people-avatar is-large'), nameLine(person), el('span', 'people-about', person.headline || person.bio));
    item.append(link);
    const follow = followButton(idHref(person), person.name, { size: 'lg' });
    if (follow) item.append(follow);
    return item;
  };

  const visible = () => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = people.filter(person => (filter === 'all' || roleOf(person) === filter)
      && words.every(word => `${person.name} ${person.headline || ''} ${person.bio || ''} ${person.path?.split('/').pop() || ''}`.toLowerCase().includes(word)));
    return sort.value === 'name' ? matches.sort((a,b) => a.name.localeCompare(b.name, undefined, { sensitivity:'base' })) : matches;
  };

  // Only feature public makers with context for the reader. Keep the list stable during search.
  const renderSpotlight = () => {
    const names = new Set();
    const spots = people.filter(person => {
      const key = person.name.trim().toLowerCase();
      if (roleOf(person) !== 'maker' || !person.logoUrl || person.logoUrl === '/community-avatar.svg' || !(person.headline || person.bio) || names.has(key)) return false;
      names.add(key);
      return true;
    });
    spotlight.hidden = filter !== 'all' || !!query || spots.length < 3;
    rotate.hidden = spots.length <= 3;
    if (spotlight.hidden) { spotList.replaceChildren(); return; }
    const picks = Array.from({ length:3 }, (_, i) => spots[(start+i) % spots.length]);
    spotList.replaceChildren(...picks.map(spotCard));
  };
  rotate.addEventListener('click', () => { start += 1; renderSpotlight(); });

  const renderCrowd = () => {
    if (!people.length) { crowd.hidden = true; return; }
    const pictured = [...people.filter(person => person.logoUrl), ...people.filter(person => !person.logoUrl)].slice(0, 5);
    faces.replaceChildren(...pictured.map(person => avatar(person, 'people-face')));
    count.textContent = `${people.length}${next != null ? '+' : ''} ${people.length === 1 ? 'person' : 'people'} on Digivated`;
    crowd.hidden = false;
  };

  const render = () => {
    const matches = visible();
    renderSpotlight();
    reset.hidden = !(query || filter !== 'all') || matches.length > 0;
    list.replaceChildren(...matches.slice(0, shown).map(card));
    more.hidden = matches.length <= shown && next == null;
    more.textContent = failed ? 'Try again' : 'Show more members';
    renderCrowd();
    if (failed) status.textContent = 'Couldn’t load members. Please try again.';
    else if (!people.length) status.textContent = 'No public profiles yet. Be the first.';
    else if (!matches.length && next != null) status.textContent = 'No matches in the loaded members. Load more to keep looking.';
    else if (!matches.length) status.textContent = query ? `No one matches “${query}”.` : 'No one here yet.';
    else status.textContent = `${matches.length}${next != null ? '+' : ''} ${matches.length === 1 ? 'person' : 'people'}`;
    status.classList.toggle('is-quiet', !!matches.length && !query && filter === 'all' && !failed);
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
      render();
    } catch {
      failed = true;
      render();
    } finally { loading = false; more.disabled = false; }
  };

  more.addEventListener('click', async () => {
    if (!failed) shown += PAGE;
    if (visible().length < shown && next != null) await load();
    else render();
  });
  sort.addEventListener('change', render);
  reset.addEventListener('click', () => {
    clearTimeout(typing);
    query = search.value = '';
    filters[0].click();
    search.focus();
  });
  let typing = 0;
  search.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { query = search.value.trim().slice(0, 100); shown = PAGE; render(); }, 120); });
  for (const button of filters) button.addEventListener('click', () => {
    filter = button.dataset.peopleFilter; shown = PAGE;
    filters.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    render();
  });
  load();
}
