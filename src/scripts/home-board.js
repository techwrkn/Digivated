import { requestCardInteraction } from './card-actions.js';
import { homeLaunchGroups } from '../lib/home-launches.mjs';
import { fairOrder, freeLaunchDay, launchBounds, launchTimestamp } from '../lib/launch-calendar.mjs';
import { api, session } from './discussion.js';
import { boostVotes } from '../lib/feedback-score.mjs';
import { safeSearchHref } from '../lib/discovery-search.mjs';
import { isGoldListing, isHunted } from '../lib/project-marks.mjs';
import { appendMarks, svg, domainOf } from './launch-row-parts.js';
import { categoryPath } from '../lib/public-slug.mjs';
import { projectVisitHref, setProjectLink } from '../lib/project-links.mjs';
import { projectLogo } from './project-logo.js';
import { matchesQuery } from '../lib/directory-sort.mjs';
import { showToast } from './motion.js';

const board = document.querySelector('[data-board]');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const PAGE = 10;
const defaultLimits = { current: PAGE, upcoming: 5, previous: 5, archive: 5, top: PAGE };

const el = (tag, text, className) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (className) node.className = className; return node; };

const local = value => { const href = safeSearchHref(value); return href && href.startsWith('/') ? href : ''; };
const outbound = projectVisitHref;
const liked = p => { if (p.liked !== undefined) return p.liked; try { return localStorage.getItem('digivated:liked:project:' + p.id) === '1'; } catch { return false; } };
const shortDate = value => new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
// Compact age for row meta: "5h ago", "3d ago", "2w ago". Empty for future or invalid times.
const timeAgo = value => {
  const ms = Date.now() - value;
  if (!Number.isFinite(ms) || ms < 0) return '';
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return 'just now';
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return d < 14 ? `${d}d ago` : `${Math.floor(d / 7)}w ago`;
};
const number = new Intl.NumberFormat('en-US');
const canAnimate = () => !reduced.matches && document.documentElement.hasAttribute('data-motion-ready');

function visitAttrs(link, p) {
  setProjectLink(link, outbound(p.url));
  link.dataset.visitProject = p.id; link.dataset.visitName = p.name;
  if (local(p.image)) link.dataset.visitImage = local(p.image);
  return link;
}

// Keep homepage descriptions short. Project pages show the full text.
function launchExcerpt(description) {
  const text = String(description || '').trim().replace(/\s+/g, ' ');
  const characters = Array.from(text);
  if (characters.length <= 80) return text;
  const excerpt = characters.slice(0, 80).join('');
  const wordEnd = excerpt.lastIndexOf(' ');
  return (wordEnd > 54 ? excerpt.slice(0, wordEnd) : excerpt).trimEnd() + '…';
}

/* ---------- Launch lists ---------- */
// This week: ranked by launch score (trust-weighted upvotes, comments from other
// members, feedback points). During fair start the order shuffles hourly and
// counts stay hidden. Last week: frozen final results with the podium.
const state = {
  projects: [], fair: { active: false, endsAt: 0 }, podium: null, upcoming: null,
  limits: { ...defaultLimits }, query: '', category: '', sort: (() => { try { return localStorage.getItem('digivated:board-sort') === 'top' ? 'top' : 'recent'; } catch { return 'recent'; } })(), ready: false,
};
const pendingVotes = new Set();
const pendingWatch = new Set();
const MEDAL = { 1: 'gold', 2: 'silver', 3: 'bronze' };
const UNRANKED = 4;
const localTime = value => new Date(value).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const scoreOf = p => Number.isFinite(Number(p.score)) && p.score !== null ? Number(p.score) : (Number(p.votes?.weekly) || 0) + boostVotes(p.boost);

function groups() {
  const g = homeLaunchGroups(state.projects);
  const now = Date.now();
  if (state.fair.active) g.current = g.current.slice().sort((a, b) => fairOrder(a.id, now) - fairOrder(b.id, now));
  else g.current = g.current.map((p, i) => [p, i]).sort((a, b) => scoreOf(b[0]) - scoreOf(a[0]) || a[1] - b[1]).map(([p]) => p);
  g.upcoming = (state.upcoming?.items || []).slice().sort((a, b) => Date.parse(a.launchAt) - Date.parse(b.launchAt) || b.watchers - a.watchers || a.name.localeCompare(b.name));
  return g;
}

function placeOf(id) { return state.podium?.week?.podium?.find(place => place.id === id)?.rank || 0; }

// Link text names the product ("Visit Riff"), so crawlers and screen readers get a descriptive link; sighted users still see "Visit".
const hiddenName = name => { const span = document.createElement('span'); span.className = 'sr-only'; span.textContent = ` ${name}`; span.style.cssText = 'position:absolute!important;width:1px!important;height:1px!important;margin:-1px!important;padding:0!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important'; return span; };
function row(p, key, pool) {
  const period = key === 'current' ? 'weekly' : 'all';
  const fresh = key === 'current' && (p.fresh || state.fair.active);
  const li = el('li', null, 'dg-row dg-project-tile' + (isGoldListing(p) ? ' is-gold' : ''));
  li.dataset.launchId = p.id; li.dataset.project = ''; li.dataset.projectName = p.name;
  const page = local(p.pageUrl) || '/discover';
  const art = el('a', null, 'dg-logo-link'); art.href = page; art.tabIndex = -1; art.setAttribute('aria-hidden', 'true'); art.append(projectLogo(p, 'dg-logo', { reuseFrom: pool }));
  const main = el('div', null, 'dg-main');
  const title = el('h3'); const name = el('a', p.name); name.href = page; title.append(name);
  const votes = Number(p.votes?.[period]) || 0;
  const place = key === 'previous' ? placeOf(p.id) : 0;
  if (place) { const medal = el('span', `★ #${place} of the week`, `dg-badge dg-badge-medal is-${MEDAL[place]}`); title.append(medal); }
  appendMarks(title, p);
  const lift = key === 'current' && !fresh ? boostVotes(p.boost) : 0;
  if (lift) { const b = el('span', '⚡ Boosted', 'dg-badge dg-badge-boost'); b.title = `+${lift} from ${p.boost} feedback points this week`; title.append(b); }
  main.append(title, el('p', launchExcerpt(p.description), 'dg-tagline'));
  const meta = el('p', null, 'dg-meta');
  const category = p.category || 'Project';
  const chip = el('a', null, 'dg-chip'); chip.href = categoryPath(category); chip.append(svg('tag', 12), category);
  meta.append(chip);
  const domain = domainOf(p.url);
  if (domain) { const site = el('span', null, 'dg-meta-site'); site.append(svg('globe', 13), domain); meta.append(site); }
  if (p.creator) {
    const hunted = isHunted(p);
    const by = el('span', null, 'dg-meta-by' + (hunted ? ' is-hunted' : ''));
    const mini = el('span', String(p.creator).trim().slice(0, 1).toUpperCase(), 'mini-avatar'); mini.setAttribute('aria-hidden', 'true');
    by.append(mini, `${hunted ? 'Submitted by' : 'By'} ${p.creator}`);
    meta.append(by);
  }
  const count = Number(p.comments) || 0;
  if (count) {
    const talk = el('a', null, 'dg-meta-comments'); talk.href = `${page}#feedback`;
    talk.setAttribute('aria-label', `Discussion for ${p.name}, ${count} comment${count === 1 ? '' : 's'}`);
    talk.append(svg('comment', 13), String(count)); meta.append(talk);
  }
  if (key === 'archive' && Number.isFinite(launchTimestamp(p))) meta.append(el('span', shortDate(launchTimestamp(p)), 'dg-meta-age'));
  else if (Number.isFinite(launchTimestamp(p)) && timeAgo(launchTimestamp(p))) meta.append(el('span', timeAgo(launchTimestamp(p)), 'dg-meta-age'));
  main.append(meta);
  const actions = el('div', null, 'dg-actions');
  if (outbound(p.url)) {
    const visit = visitAttrs(el('a', null, 'dg-visit'), p);
    visit.append(el('span', 'Visit', 'dg-visit-label'), hiddenName(p.name || 'project'), svg('external', 17, 'ic dg-visit-arrow'));
    visit.setAttribute('aria-label', `Visit ${p.name} (opens in a new tab)`);
    visit.title = `Visit ${domain || p.name}`;
    actions.append(visit);
  }
  const vote = el('button', null, 'dg-vote' + (fresh ? ' is-hidden-count' : '')); vote.type = 'button';
  vote.setAttribute('aria-pressed', String(liked(p)));
  vote.setAttribute('aria-label', fresh
    ? `${liked(p) ? 'Remove upvote for' : 'Upvote'} ${p.name}. Counts are hidden until ${localTime(state.fair.endsAt)}`
    : `${liked(p) ? 'Remove upvote for' : 'Upvote'} ${p.name}, ${votes} upvote${votes === 1 ? '' : 's'}${period === 'weekly' ? ' this week' : ''}`);
  if (pendingVotes.has(p.id)) vote.setAttribute('aria-busy', 'true');
  vote.append(svg('caret', 16, 'ic dg-vote-caret'), el('strong', fresh ? '·' : String(votes)));
  vote.addEventListener('click', () => toggleVote(p, vote, li));
  actions.append(vote);
  li.append(art, main, actions);
  return li;
}

// A scheduled free launch shows its logo and a "Notify me" button.
function upcomingRow(item) {
  const li = el('li', null, 'dg-row dg-row-upcoming dg-project-tile');
  li.dataset.upcomingId = item.id;
  const art = el('span', null, 'dg-logo-link'); art.setAttribute('aria-hidden', 'true'); art.append(projectLogo(item, 'dg-logo'));
  const main = el('div', null, 'dg-main');
  const title = el('h3');
  title.append(el('span', item.name, 'dg-upcoming-name'));
  if (Number.isFinite(Date.parse(item.launchAt))) title.append(el('span', freeLaunchDay(item.launchAt), 'dg-badge dg-badge-date'));
  main.append(title, el('p', launchExcerpt(item.description), 'dg-tagline'));
  const meta = el('p', null, 'dg-meta');
  const chip = el('span', null, 'dg-chip'); chip.append(svg('tag', 12), item.category || 'Project'); meta.append(chip);
  if (item.creator) {
    const by = el('span', null, 'dg-meta-by' + (isHunted(item) ? ' is-hunted' : ''));
    const mini = el('span', String(item.creator).trim().slice(0, 1).toUpperCase(), 'mini-avatar'); mini.setAttribute('aria-hidden', 'true');
    by.append(mini, `${isHunted(item) ? 'Submitted by' : 'By'} ${item.creator}`); meta.append(by);
  }
  main.append(meta);
  const actions = el('div', null, 'dg-actions');
  const watch = el('button', null, 'dg-watch'); watch.type = 'button';
  watch.setAttribute('aria-pressed', String(!!item.watching));
  watch.setAttribute('aria-label', item.watching ? `Stop notifications for ${item.name}` : `Notify me when ${item.name} launches`);
  if (pendingWatch.has(item.id)) watch.setAttribute('aria-busy', 'true');
  watch.append(svg(item.watching ? 'check' : 'bell', 15, 'ic dg-watch-icon'), el('span', item.watching ? 'Notifying' : 'Notify me'), el('small', String(item.watchers || 0)));
  watch.addEventListener('click', () => toggleWatch(item, watch));
  actions.append(watch);
  li.append(art, main, actions);
  return li;
}

async function toggleWatch(item, button) {
  if (pendingWatch.has(item.id)) return;
  const section = button.closest('[data-board-section]');
  const token = await session();
  if (!token) { location.href = '/login?mode=signup&next=' + encodeURIComponent('/#launching-next'); return; }
  pendingWatch.add(item.id); button.setAttribute('aria-busy', 'true');
  let failure = '';
  let alertsEnabled = true;
  try {
    const result = await api('/api/launches', { action: item.watching ? 'unwatch' : 'watch', id: item.id });
    item.watching = result.watching; item.watchers = result.watchers;
    alertsEnabled = result.alertsEnabled !== false;
  } catch (error) { failure = error.message || 'Couldn’t update your launch reminder. Try again.'; }
  finally {
    pendingWatch.delete(item.id);
    const focused = document.activeElement === button;
    render();
    const note = section.querySelector('[data-section-note]');
    if (failure) note.textContent = failure;
    else if (item.watching && !alertsEnabled) {
      const settings = el('a', 'Notification settings');
      settings.href = '/notifications#notification-preferences';
      note.replaceChildren('Reminder saved. Turn on launch alerts in ', settings, '.');
    } else if (item.watching) note.textContent = `We’ll notify you when ${item.name} goes live.`;
    if (focused) section.querySelector(`[data-upcoming-id="${CSS.escape(item.id)}"] .dg-watch`)?.focus({ preventScroll: true });
  }
}

async function toggleVote(p, button, li) {
  if (pendingVotes.has(p.id)) return;
  const section = li.closest('[data-board-section]');
  const wasLiked = liked(p);
  const nextLiked = !wasLiked;
  const targets = new Set([p, state.projects.find(item => item.id === p.id)].filter(Boolean));
  const snapshots = [...targets].map(target => ({ target, liked: target.liked, votes: target.votes, score: target.score, fresh: target.fresh }));
  for (const target of targets) {
    target.liked = nextLiked;
    if (!target.fresh && target.votes) target.votes = { ...target.votes, all: Math.max(0, (Number(target.votes.all) || 0) + (nextLiked ? 1 : -1)) };
  }
  try { localStorage.setItem('digivated:liked:project:' + p.id, nextLiked ? '1' : '0'); } catch { /* optional */ }
  const wasFocused = document.activeElement === button;
  const focusVote = () => {
    const next = section.querySelector(`[data-launch-id="${CSS.escape(p.id)}"] .dg-vote`);
    next?.setAttribute('data-vote-changed', '');
    if (wasFocused) next?.focus({ preventScroll: true });
  };
  render();
  focusVote();
  pendingVotes.add(p.id);
  try {
    const result = await requestCardInteraction('project', p.id, { action: wasLiked ? 'remove-upvote' : 'upvote', includePeriods: true });
    let drifted = result.liked !== nextLiked;
    for (const target of targets) {
      const optimisticAll = Number(target.votes?.all) || 0;
      target.liked = result.liked;
      if (result.fresh) { target.fresh = true; drifted = true; }
      else if (result.votes) {
        if (Number.isFinite(Number(target.score))) target.score = Math.max(0, Number(target.score) + (Number(result.votes.weekly) || 0) - (Number(target.votes?.weekly) || 0));
        if ((Number(result.votes.all) || 0) !== optimisticAll) drifted = true;
        target.votes = result.votes;
      }
    }
    try { localStorage.setItem('digivated:liked:project:' + p.id, result.liked ? '1' : '0'); } catch { /* optional */ }
    if (drifted) { render(); focusVote(); }
  } catch (error) {
    for (const snap of snapshots) Object.assign(snap.target, { liked: snap.liked, votes: snap.votes, score: snap.score, fresh: snap.fresh });
    try { localStorage.setItem('digivated:liked:project:' + p.id, wasLiked ? '1' : '0'); } catch { /* optional */ }
    render();
    focusVote();
    showToast(error.message || 'Could not save that upvote.');
  } finally {
    pendingVotes.delete(p.id);
  }
}

function sectionNote(key, items) {
  if (key === 'archive') return [];
  if (key === 'top') return state.fair.active ? ['This week’s launches join the ranking when voting counts are revealed.'] : [];
  if (key === 'upcoming') {
    if (!Number.isFinite(Date.parse(items[0].launchAt))) return [];
    const date = el('time', freeLaunchDay(items[0].launchAt));
    date.dateTime = items[0].launchAt;
    return [date, ' · 9:00 AM Eastern'];
  }
  const bounds = launchBounds(key);
  const dates = `${shortDate(bounds.start)} – ${shortDate(bounds.end - 86_400_000)}`;
  if (key === 'current' && state.fair.active) {
    return [`${dates} · launches rotate hourly. Upvote counts appear ${localTime(state.fair.endsAt)}.`];
  }
  return [dates];
}

function renderRising() {
  const box = board.querySelector('[data-rising]');
  if (!box) return;
  const items = state.projects.filter(p => Number(p.rising) > 0 && !p.fresh && local(p.pageUrl)).sort((a, b) => b.rising - a.rising || launchTimestamp(b) - launchTimestamp(a)).slice(0, 4);
  box.hidden = items.length < 2;
  if (box.hidden) return;
  const top = Math.max(...items.map(p => Number(p.rising) || 0)) || 1;
  box.querySelector('[data-rising-list]').replaceChildren(...items.map((p, i) => {
    const li = el('li'); const a = el('a', null, 'dg-rising-item'); a.href = local(p.pageUrl);
    const filled = Math.max(1, Math.round((Number(p.rising) / top) * 6));
    const meter = el('span', '▮'.repeat(filled) + '▯'.repeat(6 - filled), 'dg-rising-meter'); meter.setAttribute('aria-hidden', 'true');
    const rank = el('span', `#${i + 1}`, 'dg-rising-rank'); rank.setAttribute('aria-hidden', 'true');
    const text = el('span', null, 'dg-rising-text'); text.append(el('strong', p.name), el('small', p.category || 'Project'));
    a.append(rank, projectLogo(p, 'dg-rising-logo'), text, meter);
    a.setAttribute('aria-label', `${p.name}, number ${i + 1} rising in the last 24 hours`);
    li.append(a); return li;
  }));
}

function revealRows(rows) {
  if (!canAnimate() || document.hidden) return;
  for (const [index, item] of rows.slice(0, 5).entries()) {
    if (item.contains(document.activeElement)) continue;
    item.animate([{ opacity: .78, translate: '0 5px' }, { opacity: 1, translate: '0 0' }], {
      duration: 260, delay: index * 24, fill: 'backwards', easing: 'cubic-bezier(.22,1,.36,1)',
    });
  }
}

// Launches run in weeks, so Earlier is grouped by week, using the same Monday-to-Sunday
// (UTC) weeks as the This week and Last week sections.
const weekLabelFormat = new Intl.DateTimeFormat('en-US', { month:'short', day:'numeric', year:'numeric', timeZone:'UTC' });
export function boardWeek(stamp) {
  const monday = launchBounds('current', stamp).start;
  return 'Week of ' + weekLabelFormat.format(monday).replace(`, ${new Date().getFullYear()}`, '');
}

function render({ animateSearch = false, only = null } = {}) {
  const g = groups();
  const searching = Boolean(state.query || state.category);
  const top = state.sort === 'top';
  const activeGroups = top ? {
    top: [...(state.fair.active ? [] : g.current.filter(project => !project.fresh)), ...g.previous, ...g.archive]
      .sort((a, b) => (Number(b.votes?.all) || 0) - (Number(a.votes?.all) || 0)
        || launchTimestamp(b) - launchTimestamp(a) || a.id.localeCompare(b.id)),
  } : g;
  const categories = document.querySelector('[data-board-categories]');
  if (categories) {
    const activeItems = Object.values(activeGroups).flat();
    const counts = new Map();
    for (const item of activeItems) {
      if (item.category) counts.set(item.category, (counts.get(item.category) || 0) + 1);
    }
    const names = ['', ...[...counts.keys()].sort((a,b) => counts.get(b) - counts.get(a) || a.localeCompare(b))];
    if (state.category && !counts.has(state.category)) names.push(state.category);
    // Keep the actual buttons during filtering so the keyboard focus stays put.
    if (categories.dataset.names !== JSON.stringify(names)) {
      categories.dataset.names = JSON.stringify(names);
      categories.replaceChildren(...names.map(name => {
        const button = el('button', name || 'All');
        button.type = 'button';
        button.dataset.boardCategory = name;
        const count = el('span', null, 'board-category-count');
        count.setAttribute('aria-hidden', 'true');
        button.append(count);
        return button;
      }));
    }
    for (const button of categories.children) {
      const name = button.dataset.boardCategory;
      button.setAttribute('aria-pressed', String(name === state.category));
      button.lastElementChild.textContent = number.format(name ? counts.get(name) || 0 : activeItems.length);
    }
    const filters = categories.closest('[data-board-filters]');
    for (const button of filters.querySelectorAll('[data-board-sort]')) button.setAttribute('aria-pressed', String(button.dataset.boardSort === state.sort));
    filters.hidden = false;
  }
  const total = Object.values(activeGroups).reduce((sum, items) => sum + items.length, 0);
  if (!only) {
    const rising = board.querySelector('[data-rising]');
    if ((searching || top) && rising) rising.hidden = true;
    else renderRising();
  }
  let matches = 0;
  const searchRows = [];
  for (const section of board.querySelectorAll('[data-board-section]')) {
    const key = section.dataset.boardSection, all = activeGroups[key] || [], limit = state.limits[key];
    const items = all.filter(project => (!state.category || project.category === state.category) && (!state.query || matchesQuery(project, state.query)));
    if (state.sort === 'recent' && key !== 'upcoming' && !(key === 'current' && state.fair.active)) {
      items.sort((a, b) => {
        const rank = key === 'previous' ? (placeOf(a.id) || UNRANKED) - (placeOf(b.id) || UNRANKED) : 0;
        return rank || launchTimestamp(b) - launchTimestamp(a);
      });
    }
    matches += items.length;
    if (only && key !== only) continue;
    section.hidden = !Object.hasOwn(activeGroups, key) || (!items.length && (searching || key === 'upcoming'));
    if (section.hidden) continue;
    const count = section.querySelector('[data-section-count]');
    const note = section.querySelector('[data-section-note]');
    count.textContent = key === 'archive' ? `${items.length} ${items.length === 1 ? 'project' : 'projects'}` : key === 'upcoming' ? `${items.length} scheduled` : `${items.length} ${items.length === 1 ? 'launch' : 'launches'}`;
    note.replaceChildren(...sectionNote(key, items));
    const list = section.querySelector('[data-section-list]');
    const rows = items.slice(0, limit).map(p => key === 'upcoming' ? upcomingRow(p) : row(p, key, list));
    const ordered = [];
    let lastDay = '';
    // This week and last week are already one week each, so only Earlier gets week headers.
    const grouped = state.sort === 'recent' && key === 'archive';
    const dayOf = index => { const stamp = launchTimestamp(items[index]); return Number.isFinite(stamp) ? boardWeek(stamp) : ''; };
    const perDay = new Map();
    if (grouped) items.forEach((_, index) => { const day = dayOf(index); if (day) perDay.set(day, (perDay.get(day) || 0) + 1); });
    for (const [index, node] of rows.entries()) {
      if (grouped) {
        const day = dayOf(index);
        if (day && day !== lastDay) {
          // Week header: the week on the left, how many launches that week on the right.
          const divider = el('li', null, 'board-date-divider');
          const total = perDay.get(day) || 0;
          divider.append(el('span', day, 'board-date-label'), el('span', `${total} ${total === 1 ? 'launch' : 'launches'}`, 'board-date-count'));
          ordered.push(divider);
        }
        lastDay = day;
      }
      ordered.push(node);
    }
    list.replaceChildren(...ordered);
    if (animateSearch) searchRows.push(...rows.slice(0, Math.max(0, 5 - searchRows.length)));
    if (!items.length) {
      const empty = el('li', null, 'dg-row dg-row-empty');
      if (key === 'current') { const cta = el('a', 'Submit a product for this week'); cta.href = '/launch'; empty.append(cta); }
      else empty.textContent = 'No launches here yet.';
      list.append(empty);
    }
    const more = section.querySelector('[data-section-more]');
    more.hidden = items.length <= limit;
    const rest = items.length - limit;
    more.onclick = event => {
      state.limits[key] += PAGE;
      render();
      const revealed = Array.from(list.querySelectorAll(':scope > .dg-row')).slice(limit);
      if (event.detail === 0) revealed[0]?.querySelector('h3 a, button')?.focus();
      revealRows(revealed);
    };
    if (rest > 0) more.textContent = `View ${Math.min(PAGE, rest)} more`;
  }
  const results = document.querySelector('[data-board-results]');
  if (results) results.textContent = `${number.format(matches)} ${matches === 1 ? 'launch' : 'launches'}`;
  if (animateSearch) revealRows(searchRows);
  const searchStatus = document.querySelector('[data-launch-search-status]');
  if (searchStatus) {
    searchStatus.hidden = !searching;
    searchStatus.textContent = !searching ? '' : matches
      ? `${number.format(matches)} of ${number.format(total)} launches`
      : 'No launches match your search.';
  }
  if (only) return;
  const upvotes = state.projects.reduce((sum, p) => sum + (Number(p.votes?.all) || 0), 0);
  document.querySelectorAll('[data-stat-upvotes]').forEach(node => { node.textContent = number.format(upvotes); });
  document.querySelectorAll('[data-stat-products]').forEach(node => { const value = number.format(state.projects.length); if (node.dispatchEvent(new CustomEvent('digivated:metric', {detail:value, cancelable:true}))) node.textContent = value; });
}

async function loadCatalogue() {
  const items = [], offsets = new Set(); let offset = 0;
  do {
    if (offsets.has(offset)) throw Error('Could not load the launch feed. Please refresh.');
    offsets.add(offset);
    const response = await fetch('/api/projects?ranking=1&offset=' + offset, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw Error('Launches are temporarily unavailable. Please try again.');
    const page = await response.json();
    if (page.fairStart && offsets.size === 1) state.fair = { active: !!page.fairStart.active, endsAt: Number(page.fairStart.endsAt) || 0 };
    items.push(...(page.items || []));
    offset = page.next;
  } while (offset != null);
  return [...new Map(items.filter(p => p?.id && p.name).map(p => [p.id, p])).values()];
}
async function loadLaunches(view) {
  try {
    const token = view === 'upcoming' ? await session() : '';
    const response = await fetch('/api/launches?view=' + view, { cache: 'no-store', credentials:'same-origin', headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(15000) });
    return response.ok ? await response.json() : null;
  } catch { return null; }
}
// The last good feed is kept on this device so a return visit paints at once;
// fresh data replaces it quietly a moment later.
const CACHE_KEY = 'digivated:home-board:v1';
const CACHE_AGE = 60 * 60_000;
function readCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (!saved || !Array.isArray(saved.projects) || !saved.projects.length || !(Date.now() - saved.at < CACHE_AGE)) return null;
    return saved;
  } catch { return null; }
}
function writeCache(patch) {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') || {};
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...saved, ...patch }));
  } catch { /* Storage is optional. */ }
}
if (board) {
  document.querySelector('[data-board-filters]')?.addEventListener('click', event => {
    // The count inside a chip is its own element, so look up to the button.
    const field = event.target.closest('[data-board-sort], [data-board-category]');
    if (!field) return;
    if (field.matches('[data-board-sort]')) { state.sort = field.dataset.boardSort; try { localStorage.setItem('digivated:board-sort', state.sort); } catch { /* optional */ } }
    else if (field.matches('[data-board-category]')) state.category = field.dataset.boardCategory;
    else return;
    state.limits = { ...defaultLimits };
    render();
  });
  const searchForm = document.querySelector('[data-launch-search]');
  const searchField = searchForm?.querySelector('input[type="search"]');
  const clearButton = searchForm?.querySelector('[data-clear-launch-search]');
  if (searchField && clearButton) {
    searchForm.setAttribute('data-search-enhanced', '');
    const updateClear = () => { clearButton.hidden = !searchField.value; };
    updateClear();
    let timer = 0;
    const applyQuery = () => {
      const query = searchField.value.trim().slice(0, 120);
      if (query === state.query) return;
      state.query = query;
      state.limits = { ...defaultLimits };
      if (state.ready) render({ animateSearch: !!query });
    };
    const clearQuery = () => {
      clearTimeout(timer);
      searchField.value = '';
      updateClear();
      applyQuery();
      searchField.focus();
    };
    clearButton.addEventListener('click', clearQuery);
    searchForm.addEventListener('submit', event => {
      if (!state.ready) return; // The directory remains a fallback while the board loads or is unavailable.
      event.preventDefault();
      clearTimeout(timer);
      applyQuery();
    });
    searchField.addEventListener('input', event => {
      updateClear();
      clearTimeout(timer);
      if (!event.isComposing) timer = setTimeout(applyQuery, 100);
    });
    searchField.addEventListener('compositionend', applyQuery);
    searchField.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'Escape' && searchField.value) {
        event.preventDefault();
        clearQuery();
      }
      if (event.key === 'ArrowDown' && searchField.value.trim() && state.ready) {
        clearTimeout(timer);
        applyQuery();
        const firstResult = board.querySelector('[data-board-section]:not([hidden]) .dg-row:not(.dg-row-empty) :is(h3 a,.dg-watch)');
        if (firstResult) {
          event.preventDefault();
          firstResult.focus();
        }
      }
    });
  }
  const cached = readCache();
  if (cached) {
    state.projects = cached.projects;
    state.ready = true;
    state.fair = cached.fair || state.fair;
    if (cached.podium?.order) state.podium = cached.podium;
    render();
  }
  const catalogue = loadCatalogue();
  // Refresh just the section a late response affects.
  loadLaunches('podium').then(data => { if (!data?.order) return; state.podium = data; writeCache({ podium: data }); if (state.ready) render({ only: 'previous' }); });
  loadLaunches('upcoming').then(data => { if (!data?.items) return; state.upcoming = data; if (state.ready) render({ only: 'upcoming' }); });
  catalogue.then(projects => {
    state.projects = projects;
    state.ready = true;
    render();
    writeCache({ at: Date.now(), projects: projects.map(({ liked, ...p }) => p), fair: state.fair });
  }).catch(error => {
    if (cached) return; // Keep showing the saved launches.
    board.querySelectorAll('[data-board-section]').forEach(section => {
      section.querySelector('[data-section-list]').replaceChildren();
      section.querySelector('[data-section-note]').replaceChildren(error.message + ' ', Object.assign(el('a', 'Browse the directory →'), { href: '/discover' }));
    });
  });
}
