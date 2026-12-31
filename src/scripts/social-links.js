// "Your socials" on both profile forms (src/components/SocialLinks.astro).
// Some open that network and come back linked, through /connect. The others take a name. The server says which are which.
import { brandFor, brandSvg } from '../lib/social-brands.mjs';
import { ONE_TAP, OWN_PAGE, SOCIALS, dropSocial, networkName, prefixOf, putSocial, readSocials, socialLink, socialName } from '../lib/profile-networks.mjs';
import { humanError } from '../lib/human-error.mjs';
import { accountConnection } from './account-session.js';
import { api, el } from './v2-common.js';

/** Where /connect leaves its answer for the page it returns to. */
export const ARRIVED = 'digivated:linked';
const FIELDS = ['social', 'github', 'linkedin'];

/**
 *   back      'dashboard' or 'creator': where to return after signing in at a network
 *   live      true once a profile is saved. Links then go on it at once; before that they wait for the form's own save
 *   onChange  called with { fields, connected, saved } after a link changes. When saved, `fields` is what the profile now holds
 *   onLeave   called just before leaving for a network and again on return, to bring a kept draft up to date
 */
export function socialLinks(form, { back = 'dashboard', live = () => false, onChange = () => {}, onLeave = () => {} } = {}) {
  const root = form.querySelector('[data-socials]');
  const grid = root.querySelector('[data-socials-grid]');
  const status = root.querySelector('[data-socials-status]');
  const more = root.querySelector('[data-socials-more]');
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tiles = new Map([...grid.querySelectorAll('[data-social]')].map(tile => [tile.dataset.social, tile]));
  const f = form.elements;
  let links = [], connected = {}, oneTap = ONE_TAP, open = null, busy = false;

  const fields = () => ({ ...Object.fromEntries(FIELDS.map(name => [name, f[name].value.trim()])), socialLinks: links });
  const say = (text = '') => { status.textContent = text; };
  const proven = (network, href) => Boolean(href) && connected[network]?.url === href;
  const nameOf = (network, href) => proven(network, href) && connected[network].name || socialName(href);

  function put(next) {
    for (const name of FIELDS) f[name].value = next[name];
    links = [...next.socialLinks];
  }

  /* ---------- Tiles ---------- */
  function paintTile(tile, network, href) {
    tile.classList.toggle('is-linked', Boolean(href));
    tile.classList.toggle('is-proven', proven(network, href));
    tile.querySelector('.social-handle').textContent = href ? nameOf(network, href) : '';
    tile.querySelector('.social-do').textContent = href ? 'Edit' : oneTap.includes(network) ? 'Connect' : 'Add';
  }
  function paint() {
    const { byNetwork, extra } = readSocials(fields());
    for (const [network, tile] of tiles) paintTile(tile, network, byNetwork[network]);
    grid.querySelectorAll('[data-extra]').forEach(node => node.remove());
    for (const href of extra) {
      const brand = brandFor(href);
      const mark = el('span', { class: 'social-d' });
      mark.innerHTML = brand ? brandSvg(brand.id, 20) : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17"/></svg>';
      const tile = el('button', { type: 'button', class: 'social is-linked', 'data-brand': brand?.id || '', 'aria-expanded': 'false', onclick: () => toggle(tile, { href }) },
        mark, el('span', { class: 'social-name' }, brand?.name || 'Link'), el('span', { class: 'social-handle' }, socialName(href)), el('span', { class: 'social-do' }, 'Edit'));
      grid.append(el('li', { 'data-extra': '' }, tile));
    }
  }

  /** The less used networks. One that is linked always shows. */
  function showAll(on) {
    if (grid.classList.contains('is-all') === on) return;
    if (!on) close();
    const from = grid.offsetHeight, hidden = [...grid.querySelectorAll('[data-more]')].filter(item => !item.offsetHeight);
    grid.classList.toggle('is-all', on);
    more.setAttribute('aria-expanded', String(on));
    more.textContent = on ? 'Show fewer' : `Show all ${SOCIALS.length}`;
    if (calm()) return;
    const easing = 'cubic-bezier(.22,1,.36,1)';
    grid.animate([{ height: from + 'px' }, { height: grid.offsetHeight + 'px' }], { duration: 380, easing });
    if (on) hidden.forEach((item, at) => item.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 340, delay: 30 + at * 26, easing, fill: 'backwards' }));
  }

  /** The colour rises into the tile and the name turns over. Plays only for a link that was just made. */
  function celebrate(network) {
    const tile = tiles.get(network);
    if (!tile) return;
    tile.classList.remove('is-new');
    void tile.offsetWidth;
    tile.classList.add('is-new');
    setTimeout(() => tile.classList.remove('is-new'), 1600);
  }

  /* ---------- The drawer under a row ---------- */
  function close({ focus = false } = {}) {
    if (!open) return;
    const { drawer, tile } = open;
    open = null;
    tile.setAttribute('aria-expanded', 'false');
    drawer.classList.remove('is-open');
    drawer.inert = true;
    const gone = () => drawer.remove();
    if (calm()) gone();
    else { drawer.addEventListener('transitionend', gone, { once: true }); setTimeout(gone, 400); }
    if (focus) tile.focus();
  }

  function place(drawer, tile) {
    const row = [...grid.children].filter(node => node !== drawer && !node.matches('.social-drawer') && node.offsetHeight && node.offsetTop === tile.parentElement.offsetTop);
    row.at(-1).after(drawer);
    drawer.style.setProperty('--at', tile.parentElement.offsetLeft + 38 + 'px');
  }

  function toggle(tile, { network = '', href = '', typing = false, note = '' } = {}) {
    const same = open?.tile === tile;
    close();
    if (!tile.offsetHeight) showAll(true);
    if (same && !typing) return;
    const inner = el('div', { class: 'social-drawer-in' });
    const drawer = el('li', { class: 'social-drawer' }, el('div', {}, inner));
    drawer.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close({ focus: true }); } });
    // What is typed here is not part of the form's draft until it becomes a link.
    drawer.addEventListener('input', event => event.stopPropagation());
    open = { drawer, tile, network, input: null };
    if (href && !typing) showLink(inner, network, href, tile);
    else showField(inner, network, href, note);
    place(drawer, tile);
    tile.setAttribute('aria-expanded', 'true');
    void drawer.offsetWidth;
    drawer.classList.add('is-open');
    open.input?.focus({ preventScroll: true });
    setTimeout(() => { if (open?.drawer === drawer) drawer.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); }, 260);
  }

  function showLink(inner, network, href, tile) {
    const text = (label, fn) => el('button', { type: 'button', class: 'wall-text-btn', onclick: fn }, label);
    inner.append(
      el('a', { class: 'social-address', href, target: '_blank', rel: 'noopener noreferrer' }, href.replace(/^https?:\/\/(?:www\.)?/, '').replace(/\/$/, '')),
      ...(proven(network, href) ? [el('p', {}, `Linked from your own ${networkName(network)} account.`)] : []),
      el('div', { class: 'social-actions' },
        oneTap.includes(network) && !proven(network, href) && text(`Link it from ${networkName(network)}`, () => connect(network)),
        network && text('Change', () => toggle(tile, { network, href, typing: true })),
        text('Remove', () => remove(href, network, tile))));
  }

  function showField(inner, network, href, note) {
    const name = networkName(network), prefix = prefixOf(network), id = `${form.id}-social-${network}`;
    const input = el('input', { id, type: 'text', inputmode: prefix ? 'text' : 'url', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', maxlength: '300', placeholder: prefix ? 'yourname' : 'discord.gg/yourserver' });
    if (href) input.value = prefix && href.includes(prefix) ? href.slice(href.indexOf(prefix) + prefix.length).replace(/\/$/, '') : href;
    input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); void add(); } });
    open.input = input;
    open.error = el('p', { class: 'social-error', role: 'alert' });
    inner.append(...(note ? [el('p', {}, note)] : []),
      el('label', { for: id }, `Your ${name}`),
      el('div', { class: 'social-field' }, prefix && el('span', { 'aria-hidden': 'true' }, prefix), input, el('button', { type: 'button', onclick: () => void add() }, href ? 'Change' : 'Add')),
      open.error,
      ...(OWN_PAGE[network] ? [el('p', {}, 'Not sure? ', el('a', { href: OWN_PAGE[network], target: '_blank', rel: 'noopener noreferrer' }, `Open your ${name} page`), ' and copy its address.')] : []));
  }

  /* ---------- Changing a link ---------- */
  /** Shows a change at once and puts it on the live profile. If that fails, the tile goes back. */
  async function change(next, body, done) {
    const before = fields();
    put(next);
    paint();
    if (!live()) { onChange({ fields: fields(), connected, saved: false }); say(done.waiting); return true; }
    try {
      busy = true;
      const answer = await api('/api/creator-profile?action=social', { auth: true, body });
      if (answer.connected) connected = answer.connected;
      paint();
      onChange({ fields: answer.profile || fields(), connected, saved: Boolean(answer.profile) });
      say(answer.profile ? done.saved : done.waiting);
      return true;
    } catch (error) {
      put(before);
      paint();
      say(humanError(error));
      return false;
    } finally { busy = false; }
  }

  async function add() {
    if (!open?.input || busy) return false;
    const { network, input, tile } = open, name = networkName(network), href = socialLink(network, input.value);
    if (!href) {
      open.error.textContent = input.value.trim() ? `That doesn’t look like a ${name} name or link.` : `Type your ${name} name first.`;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return false;
    }
    close();
    tile.focus({ preventScroll: true });
    celebrate(network);
    return change(putSocial(fields(), network, href), { network, value: href }, { saved: `${name} is on your profile.`, waiting: `${name} added. It goes live when you save your profile.` });
  }

  async function remove(href, network, tile) {
    if (busy) return;
    const name = networkName(brandFor(href)?.id) || 'That link';
    close();
    if (tile.closest('[data-more]')) showAll(true);
    (network ? tile : tiles.get(SOCIALS[0])).focus({ preventScroll: true });
    await change(dropSocial(fields(), href), { remove: href }, { saved: `${name} is off your profile.`, waiting: `${name} removed.` });
  }

  /* ---------- One tap ---------- */
  async function connect(network) {
    if (busy) return;
    busy = true;
    close();
    const tile = tiles.get(network), name = networkName(network);
    tile.classList.add('is-going');
    tile.querySelector('.social-do').textContent = 'Opening';
    say(`Opening ${name}…`);
    try {
      const answer = await api('/api/creator-profile?action=connect', { auth: true, body: { network, back } });
      if (answer.connected) { linked(network, answer); return; }
      let { url } = answer;
      if (!url) {
        const { client } = await accountConnection();
        const { data, error } = await client.auth.linkIdentity({ provider: network, options: { redirectTo: `${location.origin}/connect?with=${network}&back=${back}`, skipBrowserRedirect: true } });
        if (error) throw error;
        url = data?.url;
      }
      if (!/^https:\/\//.test(url || '')) throw Error();
      onLeave();
      location.assign(url);
      // Coming back with the browser's Back button finds the page as it was left.
      addEventListener('pageshow', () => { tile.classList.remove('is-going'); busy = false; say(); paint(); }, { once: true });
      return;
    } catch {
      busy = false;
      say();
      toggle(tile, { network, href: readSocials(fields()).byNetwork[network], typing: true, note: `${name} can’t link by itself right now. Type your name and it’s done.` });
    }
    tile.classList.remove('is-going');
    paint();
  }

  function linked(network, answer) {
    connected = answer.connected;
    put(putSocial(fields(), network, connected[network].url));
    tiles.get(network).classList.remove('is-going');
    paint();
    celebrate(network);
    busy = false;
    onChange({ fields: answer.profile || fields(), connected, saved: Boolean(answer.profile) });
    say(`Linked as ${connected[network].name}.` + (answer.profile ? '' : ' It goes live when you save your profile.'));
  }

  for (const [network, tile] of tiles) tile.addEventListener('click', () => {
    const href = readSocials(fields()).byNetwork[network];
    say();
    if (!href && oneTap.includes(network)) void connect(network);
    else toggle(tile, { network, href });
  });
  more.addEventListener('click', () => showAll(!grid.classList.contains('is-all')));
  addEventListener('resize', () => { if (open) place(open.drawer, open.tile); });

  return {
    links: () => links,
    pending: () => open?.input?.value.trim() || '',
    commit: () => { if (!open?.input?.value.trim()) return true; const { network, input } = open; const href = socialLink(network, input.value); if (!href) { void add(); return false; } put(putSocial(fields(), network, href)); close(); paint(); return true; },
    setLinks(next) { links = Array.isArray(next) ? [...next] : []; paint(); },
    paint,
    /** The saved profile, the links proven at a network, and the networks that link in one tap. Without a profile yet, those are filled in. */
    load(profile, proof, able) {
      if (proof) connected = proof;
      if (Array.isArray(able)) oneTap = able;
      links = Array.isArray(profile?.socialLinks) ? [...profile.socialLinks] : [];
      if (!live()) for (const [network, item] of Object.entries(connected)) put(putSocial(fields(), network, item.url));
      close();
      say();
      paint();
    },
    /** Back from a network: finish what /connect started. Returns true when there was something to finish. */
    arrived() {
      let news;
      try { news = JSON.parse(sessionStorage.getItem(ARRIVED)); sessionStorage.removeItem(ARRIVED); } catch { return false; }
      if (!news || Date.now() - news.at > 5 * 60_000 || !tiles.has(news.network)) return false;
      const tile = tiles.get(news.network);
      root.closest('[data-links-option]')?.setAttribute('open', '');
      requestAnimationFrame(() => root.scrollIntoView({ block: 'center' }));
      if (news.ok && connected[news.network]) {
        // A draft kept from before leaving does not know about the new link yet.
        put(putSocial(fields(), news.network, connected[news.network].url));
        paint();
        setTimeout(() => celebrate(news.network), 350);
        onLeave();
        say(`Linked as ${connected[news.network].name}.` + (live() ? '' : ' It goes live when you save your profile.'));
        tile.focus({ preventScroll: true, focusVisible: false });
      } else if (news.type) toggle(tile, { network: news.network, href: readSocials(fields()).byNetwork[news.network], typing: true, note: news.message });
      else say(news.message);
      return true;
    },
  };
}
