import { loadDirectoryProjects } from './directory-projects.js';
import { requestCardInteraction } from './card-actions.js';
import { observeProjectViews } from './project-views.js';
import { cardIconMarkup } from '../lib/card-icons.mjs';
import { projectFeedbackHref, projectVisitHref, setProjectLink } from '../lib/project-links.mjs';
import { safeSearchHref } from '../lib/discovery-search.mjs';
import { categoryFromLink } from '../lib/project-taxonomy.mjs';
import { DIRECTORY_SORTS, sortKeys, filterProjects, sortProjects, sectionLabel, categoryCounts, directoryBoost } from '../lib/directory-sort.mjs';
import { projectMarks } from '../lib/project-marks.mjs';
import { projectLogo } from './project-logo.js';
import { showToast } from './motion.js';
import { emptyState } from './empty-state.js';

// /discover: the all-time index. Same rows as the homepage, plus search, sorts,
// category filters, and a project dialog. Visiting a product
// from here counts toward feedback points (visit-feedback.js).
const root = document.querySelector('[data-directory]');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const PAGE = 24;
const DEFAULT_SORT = 'top';
const CACHE_KEY = 'digivated:home-board:v1'; // Shared with the homepage: same feed.
const CACHE_AGE = 60 * 60_000;
const number = new Intl.NumberFormat('en-US');

const el = (tag, text, className) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (className) node.className = className; return node; };

// Membership projects show the Digivated member mark (not a generic "featured").
const memberBadge = () => { const badge = el('span', null, 'dg-badge dg-badge-member'); badge.title = 'Digivated Pro'; badge.append(el('span', null, 'dg-member-mark'), 'Pro'); return badge; };
const markBadge = key => {
  if (key === 'member') return memberBadge();
  const rising = key === 'rising';
  return el('span', rising ? '↗ Rising' : key === 'fresh' ? 'New this week' : 'Spot', rising ? 'dg-badge dg-badge-boost' : 'dg-badge');
};
const appendMarks = (title, project) => { for (const key of projectMarks(project)) title.append(markBadge(key)); };
const icon = name => { const t = document.createElement('template'); t.innerHTML = cardIconMarkup(name); return t.content.firstElementChild; };
const local = value => { const href = safeSearchHref(value); return href && href.startsWith('/') ? href : ''; };
const outbound = projectVisitHref;
const pageOf = p => /^\/projects\/(?:listing\/)?[a-z0-9][a-z0-9-]*$/.test(p.pageUrl || '') ? p.pageUrl : '';
const liked = p => { if (p.liked !== undefined) return p.liked; try { return localStorage.getItem('digivated:liked:project:' + p.id) === '1'; } catch { return false; } };
const pad = n => String(n).padStart(2, '0');

function visitLink(p, className) {
  const href = outbound(p.url);
  if (!href) return null;
  const link = el('a', null, className);
  setProjectLink(link, href);
  link.dataset.visitProject = p.id; link.dataset.visitName = p.name;
  if (local(p.image)) link.dataset.visitImage = local(p.image);
  return link;
}

if (root) {
  const params = new URLSearchParams(location.search);
  const state = {
    projects: [], loaded: false, failed: false,
    query: (params.get('q') || '').trim().slice(0, 120), category: categoryFromLink(params.get('category') || ''),
    // A link's own sort wins; otherwise reopen the directory the way the visitor last left it.
    sort: sortKeys.includes(params.get('sort')) ? params.get('sort') : (() => { try { const saved = localStorage.getItem('digivated:directory-sort'); return sortKeys.includes(saved) ? saved : DEFAULT_SORT; } catch { return DEFAULT_SORT; } })(),
    featured: params.get('view') === 'featured',
    limit: PAGE, selected: null,
  };
  const pending = new Set();
  const $ = selector => root.querySelector(selector);
  const list = $('[data-dir-list]'), status = $('[data-dir-status]'), more = $('[data-dir-more]'), shown = $('[data-dir-shown]');
  const category = $('[data-dir-chips]'), sort = $('[data-dir-sorts]'), search = $('[data-dir-search]');
  search.value = state.query;

  // ---------- URL state ----------
  function syncUrl() {
    const url = new URL(location.href);
    const set = (key, value) => value ? url.searchParams.set(key, value) : url.searchParams.delete(key);
    set('q', state.query);
    set('view', state.featured ? 'featured' : ''); set('category', state.category); set('sort', state.sort === DEFAULT_SORT ? '' : state.sort);
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }

  // ---------- Controls ----------
  for (const [key, label] of DIRECTORY_SORTS) sort.add(new Option(label, key));
  sort.addEventListener('change', () => {
    state.sort = sort.value;
    try { localStorage.setItem('digivated:directory-sort', state.sort); } catch { /* optional */ }
    state.limit = PAGE;
    syncUrl();
    render();
  });
  category.addEventListener('change', () => {
    state.category = category.value;
    state.limit = PAGE;
    syncUrl();
    render();
  });
  root.querySelectorAll('[data-dir-collection]').forEach(button => button.addEventListener('click', () => {
    state.featured = button.dataset.dirCollection === 'featured'; state.limit = PAGE; syncUrl(); render();
  }));
  let typing = 0;
  search.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { state.query = search.value.trim().slice(0, 120); state.limit = PAGE; syncUrl(); render(); }, 120); });
  search.addEventListener('keydown', event => { if (event.key === 'Escape' && search.value) { clearTimeout(typing); search.value = ''; state.query = ''; syncUrl(); render(); } });
  more.addEventListener('click', () => {
    const next = list.querySelectorAll('.dg-row').length;
    state.limit += PAGE; render(false);
    list.querySelectorAll('.dg-row')[next]?.querySelector('.dg-dir-open')?.focus({ preventScroll: true });
  });
  $('[data-dir-surprise]')?.addEventListener('click', () => {
    const pool = filterProjects(state.projects, state);
    const pick = (pool.length ? pool : state.projects)[Math.floor(Math.random() * (pool.length || state.projects.length))];
    if (!pick) return;
    const page = pageOf(pick);
    if (page) location.href = page; else openProject(pick.id);
  });

  // ---------- Rows ----------
  function row(p, index, rank) {
    const li = el('li', null, 'dg-row dg-dir-row dg-project-tile');
    li.dataset.project = ''; li.dataset.projectId = p.id; li.dataset.projectName = p.name; li.dataset.projectViewsTotal = String(Number(p.views) || 0);
    li.id = 'project-' + p.id;
    li.style.setProperty('--i', String(Math.min(index, 12)));
    const rankBox = el('span', rank ? pad(rank) : '', 'dg-dir-rank'); rankBox.setAttribute('aria-hidden', 'true');
    const art = el('span', null, 'dg-logo-link'); art.setAttribute('aria-hidden', 'true'); art.append(projectLogo(p, 'dg-logo', { reuseFrom: list }));
    const main = el('div', null, 'dg-main');
    const title = el('h3');
    const page = pageOf(p);
    const open = el(page ? 'a' : 'button', p.name, 'dg-dir-open');
    if (page) open.href = page; else { open.type = 'button'; open.addEventListener('click', () => openProject(p.id, open)); }
    open.setAttribute('aria-label', `Open ${p.name}`);
    title.append(open);
    appendMarks(title, p);
    main.append(title, el('p', p.description || 'Explore this project and meet its maker.', 'dg-tagline'));
    const meta = el('p', null, 'dg-meta');
    meta.append(el('span', p.category || 'Project'));
    const boost = state.sort === 'top' ? directoryBoost(p) : 0;
    if (boost) {
      const info = el('a', `+${boost} feedback boost`, 'dg-dir-boost');
      info.href = '/points';
      info.setAttribute('aria-label', `+${boost} to directory rank from feedback points. Learn how boosts work.`);
      meta.append(info);
    }
    if (p.creator) meta.append(el('span', 'By ' + p.creator));
    if (p.reputation) {
      const status = el('a', `${p.reputation.emblem} ${p.reputation.status}`, 'dg-dir-boost');
      status.href = '/points#reputation-statuses';
      if (p.reputation.label) status.title = p.reputation.label;
      meta.append(status);
    }
    main.append(meta);
    li.append(rankBox, art, main, actions(p));
    return li;
  }
  // Link text names the product for crawlers and screen readers; sighted users still see "Visit".
  const hiddenName = name => { const span = document.createElement('span'); span.className = 'sr-only'; span.textContent = ` ${name}`; span.style.cssText = 'position:absolute!important;width:1px!important;height:1px!important;margin:-1px!important;padding:0!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important'; return span; };
  function actions(p) {
    const box = el('div', null, 'dg-actions');
    const visit = visitLink(p, 'dg-visit dg-dir-visit');
    if (visit) {
      const arrow = icon('external');
      arrow.classList.add('dg-visit-arrow');
      visit.append(el('span', 'Visit'), hiddenName(p.name || 'project'), arrow, el('span', '✦', 'dg-dir-visit-pts'));
      visit.setAttribute('aria-label', `Visit ${p.name} (opens in a new tab). Leave specific feedback when you’re back to earn points.`);
      visit.title = 'Visit, then leave specific feedback to earn points';
      box.append(visit);
    }
    const comments = el('a', null, 'dg-comments'); comments.href = projectFeedbackHref(p.id, p.pageUrl);
    const count = Number(p.comments) || 0;
    comments.setAttribute('aria-label', `Discussion for ${p.name}, ${count} comment${count === 1 ? '' : 's'}`);
    comments.append(icon('comment'), el('span', String(count)));
    box.append(comments, vote(p));
    return box;
  }
  function vote(p) {
    // During a fresh week's first hours, this week's launches hide their counts.
    const hidden = !!p.fresh;
    const votes = Number(p.votes?.all) || 0;
    const button = el('button', null, 'dg-vote' + (hidden ? ' is-hidden-count' : ''));
    button.type = 'button'; button.dataset.voteId = p.id;
    button.setAttribute('aria-pressed', String(liked(p)));
    button.setAttribute('aria-label', hidden ? `${liked(p) ? 'Remove upvote for' : 'Upvote'} ${p.name}` : `${liked(p) ? 'Remove upvote for' : 'Upvote'} ${p.name}, ${votes} upvote${votes === 1 ? '' : 's'}`);
    if (pending.has(p.id)) button.setAttribute('aria-busy', 'true');
    button.append(el('span', '▲', 'dg-vote-caret'), el('strong', hidden ? '·' : String(votes)));
    button.addEventListener('click', () => toggleVote(p, button));
    return button;
  }
  function paintVote(p, pop) {
    const hidden = !!p.fresh;
    const votes = Number(p.votes?.all) || 0;
    const on = liked(p);
    for (const button of document.querySelectorAll(`[data-vote-id="${CSS.escape(p.id)}"]`)) {
      button.classList.toggle('is-hidden-count', hidden);
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('aria-label', hidden ? `${on ? 'Remove upvote for' : 'Upvote'} ${p.name}` : `${on ? 'Remove upvote for' : 'Upvote'} ${p.name}, ${votes} upvote${votes === 1 ? '' : 's'}`);
      const strong = button.querySelector('strong');
      if (strong) strong.textContent = hidden ? '·' : String(votes);
      if (pop) button.setAttribute('data-vote-changed', '');
    }
  }
  async function toggleVote(p, button) {
    if (pending.has(p.id)) return;
    const wasLiked = liked(p);
    const nextLiked = !wasLiked;
    const previous = { liked: p.liked, votes: p.votes, fresh: p.fresh };
    p.liked = nextLiked;
    if (!p.fresh && p.votes) p.votes = { ...p.votes, all: Math.max(0, (Number(p.votes.all) || 0) + (nextLiked ? 1 : -1)) };
    try { localStorage.setItem('digivated:liked:project:' + p.id, nextLiked ? '1' : '0'); } catch { /* optional */ }
    paintVote(p, true);
    pending.add(p.id);
    try {
      const result = await requestCardInteraction('project', p.id, { action: wasLiked ? 'remove-upvote' : 'upvote', includePeriods: true });
      const optimisticAll = Number(p.votes?.all) || 0;
      p.liked = result.liked;
      if (result.fresh) p.fresh = true; else if (result.votes) p.votes = result.votes;
      try { localStorage.setItem('digivated:liked:project:' + p.id, result.liked ? '1' : '0'); } catch { /* optional */ }
      const drifted = result.liked !== nextLiked || !!result.fresh || (result.votes && (Number(result.votes.all) || 0) !== optimisticAll);
      if (drifted) paintVote(p, false);
    } catch (error) {
      p.liked = previous.liked; p.votes = previous.votes; p.fresh = previous.fresh;
      try { localStorage.setItem('digivated:liked:project:' + p.id, wasLiked ? '1' : '0'); } catch { /* optional */ }
      paintVote(p, false);
      showToast(error.message || 'Could not save that upvote.');
      say(error.message || 'Could not save that upvote.');
    } finally { pending.delete(p.id); }
  }
  const live = $('[data-dir-live]');
  const say = text => { live.textContent = ''; requestAnimationFrame(() => { live.textContent = text; }); };

  function renderCategories() {
    const matching = filterProjects(state.projects, { featured: state.featured });
    const counts = categoryCounts(matching);
    if (state.category && !counts.some(([name]) => name === state.category)) counts.push([state.category, 0]);
    category.replaceChildren(
      new Option(`All categories (${number.format(matching.length)})`, ''),
      ...counts.map(([name, count]) => new Option(`${name} (${number.format(count)})`, name)),
    );
    category.value = state.category;
  }

  function syncChips() {
    root.querySelectorAll('[data-chip-sort]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.chipSort === state.sort)));
    const box = root.querySelector('[data-dir-chip-categories]');
    if (!box) return;
    box.replaceChildren();
    for (const option of category.options) {
      if (!option.value) continue;
      const button = el('button', option.value, null);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(option.value === state.category));
      button.addEventListener('click', () => { category.value = option.value; category.dispatchEvent(new Event('change')); });
      box.append(button);
    }
  }
  root.querySelectorAll('[data-chip-sort]').forEach(button => button.addEventListener('click', () => { sort.value = button.dataset.chipSort; sort.dispatchEvent(new Event('change')); }));
  root.querySelector('[data-chip-clear]')?.addEventListener('click', () => {
    state.query = ''; search.value = ''; state.category = ''; state.featured = false; state.sort = DEFAULT_SORT; state.limit = PAGE;
    try { localStorage.setItem('digivated:directory-sort', DEFAULT_SORT); } catch { /* optional */ }
    syncUrl(); render();
  });

  // ---------- Render ----------
  function render(animate = true) {
    sort.value = state.sort;
    root.querySelectorAll('[data-dir-collection]').forEach(button => button.setAttribute('aria-pressed', String((button.dataset.dirCollection === 'featured') === state.featured)));
    root.dataset.sort = state.sort;
    renderCategories();
    syncChips();
    $('[data-dir-needs]').hidden = state.sort !== 'needs';
    $('[data-dir-top-note]').hidden = state.sort !== 'top';
    if (!state.loaded) return;
    const items = sortProjects(filterProjects(state.projects, state), state.sort);
    const visible = items.slice(0, state.limit);
    const ranked = state.sort === 'top' && !state.query;
    const nodes = []; let last = null;
    visible.forEach((p, i) => {
      const label = sectionLabel(p, state.sort);
      if (label && label !== last) { const divider = el('li', null, 'dg-dir-divider'); divider.setAttribute('role', 'presentation'); divider.append(el('span', label)); nodes.push(divider); last = label; }
      nodes.push(row(p, i, ranked ? i + 1 : 0));
    });
    if (!items.length) {
      const empty = el('li', null, 'dg-row dg-row-empty');
      if (state.featured && !state.query && !state.category) empty.append(emptyState({ kind: 'filter', title: 'No featured projects yet', description: 'Featured projects show up here after they are picked.' }));
      else {
        empty.append(emptyState({ kind: 'filter', title: 'No projects match', description: 'Try another word, or clear the filters to see the full directory.' }));
        const reset = el('button', 'Clear filters', 'dg-link-button'); reset.type = 'button'; reset.addEventListener('click', () => { state.query = ''; search.value = ''; state.category = ''; state.featured = false; syncUrl(); render(); }); empty.append(reset);
      }
      nodes.push(empty);
    }
    list.classList.toggle('is-entering', animate && !reduced.matches);
    list.replaceChildren(...nodes);
    shown.textContent = items.length ? `Showing ${number.format(visible.length)} of ${number.format(items.length)}` : '';
    more.hidden = items.length <= visible.length;
    more.textContent = `Show ${Math.min(PAGE, items.length - visible.length)} more`;
    status.hidden = true;
    observeProjectViews();
  }
  // ---------- Dialog (projects without a page, and #project-<id> links) ----------
  let dialog = null, returnFocus = null, selectedList = [];
  function closeProject() {
    if (!dialog) return;
    dialog.remove(); dialog = null; state.selected = null;
    document.body.classList.remove('wall-modal-open');
    document.removeEventListener('keydown', dialogKeys);
    if (location.hash.startsWith('#project-')) history.replaceState(history.state, '', location.pathname + location.search);
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  }
  function dialogKeys(event) {
    if (!dialog || document.querySelector('.dg-review:not([hidden])')?.contains(event.target)) return;
    if (event.key === 'Escape') { event.preventDefault(); closeProject(); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); step(1); }
    else if (event.key === 'Tab') {
      const focusable = [...dialog.querySelector('.wall-focus-panel').querySelectorAll('button,a[href]')].filter(n => !n.disabled && n.getClientRects().length);
      if (!focusable.length) return;
      const first = focusable[0], lastNode = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); lastNode.focus(); }
      else if (!event.shiftKey && document.activeElement === lastNode) { event.preventDefault(); first.focus(); }
    }
  }
  function step(direction) {
    const index = selectedList.findIndex(p => p.id === state.selected);
    const next = selectedList[index + direction];
    if (next) fillDialog(next);
  }
  function fillDialog(p) {
    state.selected = p.id;
    const index = selectedList.findIndex(item => item.id === p.id);
    const panel = dialog.querySelector('.wall-focus-panel');
    const controls = el('div', null, 'wall-focus-controls');
    const prev = el('button', null); prev.type = 'button'; prev.append(icon('arrow-left')); prev.setAttribute('aria-label', 'Previous project'); prev.disabled = index <= 0; prev.addEventListener('click', () => step(-1));
    const next = el('button', null); next.type = 'button'; next.append(icon('arrow')); next.setAttribute('aria-label', 'Next project'); next.disabled = index < 0 || index >= selectedList.length - 1; next.addEventListener('click', () => step(1));
    const close = el('button', null, 'wall-focus-close'); close.type = 'button'; close.append(icon('close')); close.setAttribute('aria-label', 'Close project'); close.addEventListener('click', closeProject);
    controls.append(prev, next, close);
    const heading = el('h2', p.name); heading.id = 'wall-focus-title';
    const art = el('div', null, 'wall-focus-art');
    const image = local(p.image);
    if (image) { const img = el('img'); img.loading = 'lazy'; img.decoding = 'async'; img.src = image; img.alt = `${p.name} preview`; img.addEventListener('error', () => img.replaceWith(el('span', p.name.slice(0, 2).toUpperCase(), 'wall-art-monogram')), { once: true }); art.append(img); }
    else art.append(el('span', p.name.slice(0, 2).toUpperCase(), 'wall-art-monogram'));
    const links = el('div', null, 'wall-focus-actions');
    const visit = visitLink(p, ''); if (visit) { visit.textContent = 'Visit website ↗'; links.append(visit); }
    const page = pageOf(p); if (page) { const a = el('a', 'View project page ↗'); a.href = page; links.append(a); }
    const feedback = el('a', 'Leave feedback →'); feedback.href = projectFeedbackHref(p.id, p.pageUrl); links.append(feedback);
    const voteRow = el('div', null, 'dg-dir-dialog-vote'); voteRow.append(vote(p));
    panel.dataset.projectName = p.name;
    panel.replaceChildren(controls, el('p', p.category || 'Project', 'wall-focus-category'), heading, art, el('p', `BY ${p.creator || 'AN INDEPENDENT BUILDER'}`, 'wall-focus-maker'), el('p', p.description || 'Explore this project and meet its maker.', 'wall-focus-description'), voteRow, links, el('p', '✦ Visit it, come back, and leave specific feedback to earn points.', 'dg-dir-dialog-hint'));
    panel.scrollTo?.({ top: 0, behavior: 'instant' });
    close.focus({ preventScroll: true });
  }
  function openProject(id, from) {
    const project = state.projects.find(p => p.id === id);
    if (!project) return;
    returnFocus = from || document.activeElement;
    const visible = sortProjects(filterProjects(state.projects, state), state.sort);
    selectedList = visible.some(p => p.id === id) ? visible : sortProjects(state.projects, state.sort);
    if (!dialog) {
      dialog = el('div', null, 'wall-focus dg-dir-dialog');
      dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-labelledby', 'wall-focus-title');
      const backdrop = el('button', null, 'wall-focus-backdrop'); backdrop.type = 'button'; backdrop.setAttribute('aria-label', 'Close project'); backdrop.tabIndex = -1; backdrop.addEventListener('click', closeProject);
      const panel = el('div', null, 'wall-focus-panel'); panel.dataset.project = ''; panel.tabIndex = -1;
      dialog.append(backdrop, panel);
      document.body.append(dialog);
      document.body.classList.add('wall-modal-open');
      document.addEventListener('keydown', dialogKeys);
    }
    fillDialog(project);
  }
  function openFromHash() {
    let id = null;
    try { id = location.hash.startsWith('#project-') ? decodeURIComponent(location.hash.slice(9)) : null; } catch { return; }
    if (!id) { if (dialog) closeProject(); return; }
    if (state.projects.some(p => p.id === id)) { state.featured = false; state.query = ''; search.value = ''; syncUrl(); render(); openProject(id); }
  }
  addEventListener('hashchange', openFromHash);

  // ---------- Data ----------
  function readCache() {
    try { const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); return saved && Array.isArray(saved.projects) && saved.projects.length && Date.now() - saved.at < CACHE_AGE ? saved.projects : null; } catch { return null; }
  }
  function writeCache(projects) {
    try { const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') || {}; localStorage.setItem(CACHE_KEY, JSON.stringify({ ...saved, at: Date.now(), projects: projects.map(({ liked: _liked, ...p }) => p) })); } catch { /* optional */ }
  }
  function accept(projects) {
    state.projects = projects; state.loaded = true;
    render(!root.dataset.painted); root.dataset.painted = 'true';
  }

  const feedbackTarget = params.get('feedback');
  render();
  const cached = readCache();
  if (cached && !feedbackTarget) accept(cached);
  loadDirectoryProjects({ boosts: true }).then(({ projects, fair }) => {
    if (feedbackTarget) { const target = projects.find(p => p.id === feedbackTarget); if (target) { location.replace(projectFeedbackHref(target.id, target.pageUrl)); return; } }
    accept(projects);
    if (projects.length) {
      writeCache(projects);
      if (fair) try { const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); localStorage.setItem(CACHE_KEY, JSON.stringify({ ...saved, fair: { active: !!fair.active, endsAt: Number(fair.endsAt) || 0 } })); } catch { /* optional */ }
    }
    if (!projects.length) { status.hidden = false; status.textContent = 'No projects yet. '; const a = el('a', 'Be the first →'); a.href = '/launch'; status.append(a); }
    openFromHash();
  }).catch(() => {
    if (state.loaded) return; // Keep showing the saved copy.
    list.replaceChildren(el('li', null, 'dg-row dg-row-empty'));
    list.firstElementChild.append(emptyState({ kind: 'error', title: 'Projects are temporarily unavailable', description: 'The directory could not be loaded. Try again in a moment.', actions: [{ label: 'Try again', href: '/discover', className: 'button' }] }));
    status.hidden = false; status.textContent = 'Projects are temporarily unavailable. ';
    const retry = el('a', 'Try again →'); retry.href = '/discover'; status.append(retry);
  });
  if (cached && !feedbackTarget) openFromHash();
}
