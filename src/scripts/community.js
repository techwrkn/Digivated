// Community: one feed of posts and launches, and the makers behind them.
import { humanError } from '../lib/human-error.mjs';
import { dayOrder, mixFeed, splitPost, titleRepeats } from '../lib/community-feed.mjs';
import { forumBySlug } from '../data/forums.mjs';
import { api, avatar, personName, session, timeAgo } from './discussion.js';
import { rememberForm } from './form-draft.js';
import { act, grow, meter, paintVote, shareLink } from './talk.js';
import { el } from './v2-common.js';
import { aboutOf, addPeople, addProducts, face, follow, hrefOf, isBare, logo, makerCard, makerOf, nameOf, people, productHref, productOf, wants, writeButton } from './community-people.js';

const root = document.querySelector('[data-hub]');
const get = name => root.querySelector(`[data-${name}]`);
const PAGE = 15, MAKERS = 24;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const params = new URLSearchParams(location.search);
const loginHref = () => `/login?next=${encodeURIComponent('/community')}`;

const search = get('hub-search'), topic = get('hub-topic'), reason = get('makers-reason');
const has = (select, value) => [...select.options].some(option => option.value === value);
let view = params.get('view') === 'makers' || params.has('for') ? 'makers' : 'feed';
let query = (params.get('q') || '').trim().slice(0, 80);
search.value = query;
if (has(topic, params.get('forum'))) topic.value = params.get('forum');
if (has(reason, params.get('for'))) reason.value = params.get('for');

const words = () => query.toLowerCase().split(/\s+/).filter(Boolean);
const matches = text => { const hay = text.toLowerCase(); return words().every(word => hay.includes(word)); };
const filters = get('hub-filter'), choices = document.getElementById('hub-options');
const activeSelect = () => view === 'makers' ? reason : topic;
function toggleFilters(open) {
  choices.hidden = !open;
  filters.setAttribute('aria-expanded', String(open));
}
function chooseFilter(index) {
  const select = activeSelect();
  select.selectedIndex = index;
  toggleFilters(false);
  filters.focus({ preventScroll: true });
  select.dispatchEvent(new Event('change'));
}
function renderFilters() {
  const select = activeSelect();
  const label = option => option.text.trim().replace(/^./, c => c.toUpperCase());
  choices.replaceChildren(...Array.from(select.options, (option, i) =>
    el('button', { type: 'button', 'aria-pressed': String(option.selected), onclick: () => chooseFilter(i) }, label(option))));
  const selected = get('hub-selection');
  selected.replaceChildren();
  if (select.selectedIndex > 0) {
    const text = label(select.selectedOptions[0]);
    selected.append(el('button', { type: 'button', 'aria-label': 'Clear filter: ' + text, onclick: () => chooseFilter(0) }, text, el('span', { 'aria-hidden': 'true' }, '×')));
  }
}
filters.addEventListener('click', () => toggleFilters(choices.hidden));
root.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !choices.hidden) {
    toggleFilters(false);
    filters.focus();
  }
});
function remember() {
  renderFilters();
  const next = new URLSearchParams();
  if (view === 'makers') { next.set('view', 'makers'); if (reason.value !== 'all') next.set('for', reason.value); }
  else if (topic.value) next.set('forum', topic.value);
  if (query) next.set('q', query);
  history.replaceState(null, '', location.pathname + (next.size ? '?' + next : ''));
}

/* ---------- Feed ---------- */
let queue = [], turn = 0; // Who to introduce today
const feed = get('feed'), feedStatus = get('feed-status'), feedMore = get('feed-more'), wait = get('feed-wait'), meet = get('meet');
let threads = [], nextThreads = null, launches = [], shown = PAGE, following = null, threadsFailed = false, loaded = false, request = 0;

const time = date => { const node = el('time', { datetime: date, title: new Date(date).toLocaleString() }, timeAgo(date)); return node; };
const item = (kind, id, picture, ...body) => el('li', { class: `talk-item is-thread is-${kind}`, 'data-id': id }, el('div', { class: 'talk-rail' }, picture), el('div', { class: 'talk-item-body' }, ...body));

/** One upvote for posts and launches. `save` sends it and returns the settled { on, count }. */
function voteButton({ on, count, what, save }) {
  const button = act('upvote'), paint = moved => paintVote(button, { on, count, what, moved });
  paint(false);
  button.addEventListener('click', async () => {
    if (button.getAttribute('aria-busy')) return;
    if (!await session()) { location.href = loginHref(); return; }
    const before = [on, count];
    button.setAttribute('aria-busy', 'true');
    count = Math.max(0, count + (on ? -1 : 1)); on = !on; paint(true);
    try { ({ on, count } = await save(on)); paint(false); }
    catch (error) { [on, count] = before; paint(false); button.title = humanError(error); }
    finally { button.removeAttribute('aria-busy'); }
  });
  return button;
}
const threadVote = thread => voteButton({ on: Boolean(thread.voted), count: thread.votes, what: `“${thread.title}”`,
  save: async () => { const saved = await api('/api/threads', { action: 'vote', id: thread.id }); thread.voted = saved.voted; thread.votes = saved.votes; return { on: saved.voted, count: saved.votes }; } });
/** An upvote on a launch is one point on The Floor. */
function launchVote(product) {
  const button = voteButton({ on: Boolean(product.upvoted), count: Number(product.upvotes) || 0, what: product.name,
    save: async on => { const saved = await api('/api/wall?view=upvote', { listing: product.id, upvote: on }); product.upvoted = saved.upvoted; product.upvotes = Number(saved.upvotes); return { on: product.upvoted, count: product.upvotes }; } });
  if (product.owned) { button.disabled = true; button.title = 'Your own product'; }
  return button;
}
function shareButton(path, title) {
  const button = act('share', { label: 'Share' });
  button.addEventListener('click', async () => { if (!await shareLink(button, { url: location.origin + path, title })) button.querySelector('.talk-act-text').textContent = 'Couldn’t copy'; });
  return button;
}

function threadItem({ thread, id }) {
  const href = '/threads/' + thread.slug, forum = forumBySlug[thread.forum];
  const who = el('p', { class: 'talk-who' }, personName(thread.author, 'span'), time(thread.createdAt));
  if (forum && thread.forum !== 'general') who.append(el('button', { type: 'button', class: 'talk-topic', onclick: () => { topic.value = thread.forum; void changeTopic(); } }, forum.name));
  const twice = titleRepeats(thread.title, thread.excerpt) || thread.title.endsWith('…') && thread.excerpt.startsWith(thread.title.slice(0, 60));
  const reply = act('reply', { tag: 'a', label: thread.comments ? `${thread.comments} ${thread.comments === 1 ? 'reply' : 'replies'}` : 'Reply', text: thread.comments ? String(thread.comments) : 'Be the first to reply' });
  reply.href = href + '#replies';
  return item('post', id, avatar(thread.author, 44), thread.pinned ? el('p', { class: 'talk-pin' }, 'Pinned') : null, who,
    el('h2', { class: twice ? 'is-long' : '' }, el('a', { href }, twice ? thread.excerpt : thread.title)),
    thread.excerpt && !twice ? el('p', { class: 'talk-text' }, thread.excerpt) : null,
    el('div', { class: 'talk-bar' }, reply, threadVote(thread), shareButton(href, thread.title)));
}

function launchItem({ product, id }) {
  const maker = makerOf(product), href = productHref(product), rated = Number(product.rating_count) || 0;
  // A maker known only by a handle is introduced by the product, so the same name is not read twice.
  const named = maker && nameOf(maker) !== product.name;
  const who = el('p', { class: 'talk-who' }, el('a', { class: 'dg-person', href: maker ? hrefOf(maker) : href }, named ? maker.name : product.name), el('span', {}, 'launched'), time(product.created_at));
  const rank = el('span', { class: 'lift-rank', title: 'Rank on The Floor' }, '#' + product.rank);
  if (!named) who.append(rank);
  const card = named ? el('a', { class: 'lift-card', href }, logo(product, 56), el('span', { class: 'lift-words' }, el('strong', {}, product.name), el('span', {}, product.tagline || '')), rank)
    : el('h2', { class: 'is-long' }, el('a', { href }, product.tagline || 'See what it does'));
  const review = act('reply', { tag: 'a', label: `Give ${product.name} feedback`, text: rated ? String(rated) : 'Give feedback' });
  review.href = href + '#reviews';
  return item('launch', id, maker ? face(maker) : logo(product, 44), who, card, el('div', { class: 'talk-bar' }, review, launchVote(product), shareButton(href, product.name)));
}

function askItem({ person, id }) {
  const product = productOf(person), first = person.openTo[0];
  return item('ask', id, face(person),
    el('p', { class: 'talk-who' }, el('a', { class: 'dg-person', href: hrefOf(person) }, person.name)),
    el('p', { class: 'ask-want' }, 'Looking for ', el('b', {}, wants(person)), product && product.name !== person.name ? [' on ', el('a', { href: productHref(product) }, product.name)] : null),
    product?.tagline ? el('p', { class: 'ask-about' }, product.tagline) : null,
    el('div', { class: 'ask-do' }, writeButton(person, { reason: first, label: first === 'feedback' ? 'Offer feedback' : 'Get in touch' }), follow(person)));
}
function shelfItem({ products, at, id }) {
  const day = new Date(at.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  return el('li', { class: 'shelf', 'data-id': id }, el('p', {}, el('b', {}, `${products.length} more`), ` launched on ${day}`),
    el('div', { class: 'shelf-row', tabindex: 0, role: 'group', 'aria-label': `More launches from ${day}` }, products.map(product => el('a', { href: productHref(product), title: product.tagline || '' }, logo(product, 64), el('strong', {}, product.name), el('span', {}, '#' + product.rank)))));
}
const draw = { shelf: shelfItem, thread: threadItem, launch: launchItem, ask: askItem };

const authorId = entry => entry.kind === 'shelf' ? null : entry.kind === 'thread' ? /id=([0-9a-f-]{36})/i.exec(entry.thread.author?.profileUrl || '')?.[1] : makerOf(entry.product)?.id;
function entries() {
  const kind = topic.value, plain = !kind && !query;
  const list = mixFeed({
    threads: kind === 'launches' ? [] : threads,
    launches: forumBySlug[kind] ? [] : launches.filter(product => kind === 'following' ? following?.has(makerOf(product)?.id) : !query || matches(`${product.name} ${product.tagline} ${makerOf(product)?.name || ''}`)),
    // The other end of today's list, so the feed and "Someone to meet" introduce different people.
    asks: plain ? queue.filter(person => person.openTo?.length).reverse() : [],
  });
  return kind === 'following' ? list.filter(entry => following?.has(authorId(entry))) : list;
}
function emptyFeed() {
  if (threadsFailed && !launches.length) return ['Couldn’t load the feed. ', el('button', { type: 'button', class: 'wall-text-btn', onclick: () => void loadFeed() }, 'Try again')];
  if (query) return [`Nothing matches “${query}”.`];
  if (topic.value === 'following') return following === null ? [el('a', { href: loginHref() }, 'Sign in'), ' to see posts and launches from people you follow.'] : ['Nothing from people you follow yet. ', el('a', { href: '/community?view=makers' }, 'Find makers to follow')];
  if (forumBySlug[topic.value]) return [`No one has posted here yet. ${forumBySlug[topic.value].bodyHint}`];
  return ['Nothing here yet. Write the first post.'];
}
function placeMeet() {
  // Beside the feed on a wide screen; inside it, after a few items, on a phone.
  const inline = matchMedia('(max-width:1000px)').matches, slot = feed.querySelector('.meet-slot');
  if (!inline) { if (meet.parentElement !== root.querySelector('.hub-side')) root.querySelector('.hub-side').prepend(meet); slot?.remove(); return; }
  if (topic.value || query || feed.children.length < 4) { slot?.remove(); if (!meet.isConnected) root.querySelector('.hub-side').prepend(meet); return; }
  if (slot) return;
  const row = el('li', { class: 'meet-slot' }, meet);
  feed.children[3].before(row);
}
function paintFeed() {
  if (!loaded) return;
  wait.hidden = true;
  feed.removeAttribute('aria-busy');
  const list = entries(), page = list.slice(0, shown), kept = new Map([...feed.children].map(node => [node.dataset.id, node]));
  if (meet.closest('.meet-slot')) root.querySelector('.hub-side').prepend(meet);
  feed.replaceChildren(...page.map(entry => kept.get(entry.id) || draw[entry.kind](entry)));
  placeMeet();
  feedStatus.hidden = list.length > 0;
  if (!list.length) feedStatus.replaceChildren(...emptyFeed());
  feedMore.hidden = list.length <= shown && nextThreads == null;
}
async function loadThreads(offset = 0) {
  const forum = forumBySlug[topic.value] ? topic.value : '';
  const data = await api('/api/threads?' + new URLSearchParams({ sort: 'new', offset: String(offset), ...(forum ? { forum } : {}), ...(query ? { q: query } : {}) }));
  return { list: Array.isArray(data.threads) ? data.threads.filter(thread => thread?.id && thread.title && /^[a-z0-9-]+$/.test(thread.slug || '')) : [], next: Number.isInteger(data.next) ? data.next : null };
}
async function loadFeed() {
  const mine = ++request;
  feed.setAttribute('aria-busy', 'true');
  try { const page = await loadThreads(); if (mine !== request) return; threads = page.list; nextThreads = page.next; threadsFailed = false; }
  catch { if (mine !== request) return; threads = []; nextThreads = null; threadsFailed = true; }
  if (topic.value === 'following') await loadFollowing();
  if (mine === request) paintFeed();
}
async function loadFollowing() {
  if (following || !await session()) return;
  const ids = people().map(person => person.id), found = new Set();
  try { for (let at = 0; at < ids.length; at += 60) for (const id of (await api('/api/creator-profile?action=follow-status&ids=' + ids.slice(at, at + 60).join(','))).following || []) found.add(id); following = found; }
  catch { following = null; }
}
async function changeTopic() { shown = PAGE; following = null; remember(); await loadFeed(); }
topic.addEventListener('change', () => void changeTopic());
feedMore.addEventListener('click', async () => {
  shown += PAGE;
  if (entries().length < shown && nextThreads != null) {
    feedMore.disabled = true;
    try { const page = await loadThreads(nextThreads), seen = new Set(threads.map(thread => thread.id)); threads.push(...page.list.filter(thread => !seen.has(thread.id))); nextThreads = page.next; }
    catch { /* The button stays, so they can try again. */ }
    feedMore.disabled = false;
  }
  paintFeed();
});

/* ---------- Writing a post ---------- */
const form = get('post'), text = form.elements.text, kind = form.elements.forum, note = get('post-status'), nameField = get('post-name');
const kindButtons = [...form.querySelectorAll('[data-post-kind]')];
const hints = { show: 'What did you ship, and what should people try first?', feedback: 'What should people look at? Add a link.', introductions: 'Who are you, what are you building, and who would you like to meet?' };
const paintKind = () => { for (const button of kindButtons) button.setAttribute('aria-pressed', String(button.dataset.postKind === kind.value)); text.placeholder = hints[kind.value] || 'What are you working on?'; };
const fit = grow(text), count = meter(get('post-meter'), text);
const draft = rememberForm(form, 'digivated:post-draft:v1');
const sync = () => { form.classList.toggle('has-words', !!text.value.trim()); fit(); count(); };
if (forumBySlug[params.get('post')]) kind.value = params.get('post');
paintKind(); sync();
if (text.value.trim() || kind.value) form.classList.add('is-open');
form.addEventListener('focusin', () => form.classList.add('is-open'));
text.addEventListener('input', () => { sync(); note.textContent = ''; });
text.addEventListener('keydown', event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); form.requestSubmit(); } });
for (const button of kindButtons) button.addEventListener('click', () => { kind.value = kind.value === button.dataset.postKind ? '' : button.dataset.postKind; paintKind(); fit(); draft.save(); text.focus(); });

form.addEventListener('submit', async event => {
  event.preventDefault();
  const post = splitPost(text.value), submit = form.querySelector('[type=submit]');
  if (post.problem) { note.textContent = post.problem; text.focus(); return; }
  draft.save();
  submit.disabled = true; submit.setAttribute('aria-busy', 'true'); note.textContent = '';
  try {
    // The words wait on this device while they sign in.
    if (!await session()) { location.href = loginHref(); return; }
    const { thread } = await api('/api/threads', { action: 'create', forum: kind.value || 'general', title: post.title, body: post.body, company: form.elements.company.value, ...(nameField.hidden ? {} : { displayName: form.elements.displayName.value }) });
    draft.clear({ resume: true });
    text.value = kind.value = ''; nameField.hidden = true; paintKind(); sync(); text.blur(); form.classList.remove('is-open');
    if (query || topic.value) { query = search.value = ''; topic.value = ''; remember(); await loadFeed(); }
    if (!threads.some(other => other.id === thread.id)) threads.unshift(thread);
    paintFeed();
    // Yours goes first right now, whatever is pinned.
    const row = [...feed.children].find(node => node.dataset.id === 't-' + thread.id) || threadItem({ thread, id: 't-' + thread.id });
    feed.prepend(row);
    if (!reduced.matches) { row.classList.add('is-new'); form.classList.add('has-sent'); setTimeout(() => form.classList.remove('has-sent'), 900); }
    note.textContent = 'Posted.';
  } catch (error) {
    if (error.data?.needsName) { nameField.hidden = false; form.elements.displayName.focus(); }
    note.textContent = humanError(error);
  } finally { submit.disabled = false; submit.removeAttribute('aria-busy'); }
});

/* ---------- One person at a time ---------- */
function paintMeet(moved = false) {
  if (!queue.length) { meet.hidden = true; return; }
  const person = queue[turn % queue.length], product = productOf(person), looking = wants(person);
  const card = el('div', { class: 'meet-card' }, el('a', { class: 'meet-who', href: hrefOf(person) }, face(person, 'is-big'), el('strong', {}, person.name), aboutOf(person) ? el('span', {}, aboutOf(person)) : null),
    looking ? el('p', {}, 'Looking for ', el('b', {}, looking)) : product ? el('p', {}, product.tagline) : null,
    el('div', { class: 'meet-do' }, writeButton(person, { reason: person.openTo?.[0], label: 'Say hello', className: 'wall-btn wall-primary' }), follow(person)));
  const old = meet.querySelector('.meet-card');
  const place = () => { meet.querySelector('.meet-stage').replaceChildren(card); if (moved && !reduced.matches) card.classList.add('is-in'); };
  if (!meet.firstChild) meet.append(el('header', {}, el('h2', {}, 'Someone to meet'), el('button', { type: 'button', onclick: () => { turn++; paintMeet(true); } }, 'Next')), el('div', { class: 'meet-stage' }));
  meet.hidden = false;
  if (moved && old && !reduced.matches) { old.classList.add('is-out'); setTimeout(place, 240); } else place();
}

/* ---------- Makers ---------- */
const makers = get('makers'), makersStatus = get('makers-status'), makersMore = get('makers-more'), rest = get('makers-rest'), tally = get('hub-count');
let makersShown = MAKERS, nextPeople = 0, peopleFailed = false;
const fits = person => reason.value === 'all' || (reason.value === 'browser' ? person.role === 'browser' : !!person.openTo?.includes(reason.value));
const says = person => `${person.name} ${person.handle || ''} ${person.headline || ''} ${person.bio || ''} ${person.building || ''} ${(person.skills || []).join(' ')} ${productOf(person)?.name || ''} ${productOf(person)?.tagline || ''}`;
/** People you can write to come first, then by rank on The Floor. */
const order = list => list.map((person, index) => ({ person, index, open: person.reach?.length && aboutOf(person) ? 0 : 1, rank: productOf(person)?.rank ?? 1e6 })).sort((a, b) => a.open - b.open || a.rank - b.rank || a.index - b.index).map(entry => entry.person);
function paintMakers() {
  makersStatus.classList.toggle('sr-only', !query && reason.value === 'all' && !peopleFailed && people().length > 0); // The tab already counts everyone
  const all = people(), known = all.filter(person => !isBare(person));
  tally.textContent = known.length ? String(known.length) : '';
  // Someone who has not said a word about themselves is still findable by name.
  const list = order((query ? all : known).filter(person => fits(person) && (!query || matches(says(person)))));
  makers.replaceChildren(...list.slice(0, makersShown).map(person => makerCard(person, { reason: reason.value })));
  makersMore.hidden = list.length <= makersShown && nextPeople == null;
  const bare = all.length - known.length;
  rest.hidden = !(bare && !query && reason.value === 'all' && list.length <= makersShown);
  rest.textContent = `${bare} more ${bare === 1 ? 'person has' : 'people have'} joined and not introduced themselves yet. You can find them by name.`;
  if (peopleFailed) makersStatus.replaceChildren('Couldn’t load makers. ', el('button', { type: 'button', class: 'wall-text-btn', onclick: () => void loadPeople().then(paintAll) }, 'Try again'));
  else if (!all.length) makersStatus.textContent = 'No public profiles yet. Be the first.';
  else if (!list.length) makersStatus.textContent = query ? `No one matches “${query}”.` : 'No one has asked for that yet. Say it on your own profile and be the first.';
  else makersStatus.textContent = `${list.length} ${list.length === 1 ? 'person' : 'people'}`;
}
async function loadPeople() {
  try {
    // Two pages at most here; the button below the list asks for more.
    const data = await fetch('/api/creator-profile?action=discover' + (nextPeople ? '&offset=' + nextPeople : ''), { cache: 'no-store', signal: AbortSignal.timeout(12000) }).then(response => response.ok ? response.json() : Promise.reject(Error('')));
    if (!Array.isArray(data.creators)) throw Error('Invalid directory response');
    addPeople(data.creators);
    nextPeople = Number.isInteger(data.next) && data.next > (nextPeople || 0) ? data.next : null;
    peopleFailed = false;
  } catch { peopleFailed = true; }
}
reason.addEventListener('change', () => { makersShown = MAKERS; remember(); paintMakers(); });
makersMore.addEventListener('click', async () => { makersShown += MAKERS; if (nextPeople != null) { makersMore.disabled = true; await loadPeople(); makersMore.disabled = false; } paintMakers(); });

/* ---------- Views and search ---------- */
function show(next, push = false) {
  view = next;
  root.dataset.view = view;
  for (const panel of root.querySelectorAll('[data-hub-panel]')) panel.hidden = panel.dataset.hubPanel !== view;
  for (const tab of root.querySelectorAll('[data-hub-tab]')) tab.dataset.hubTab === view ? tab.setAttribute('aria-current', 'page') : tab.removeAttribute('aria-current');
  search.placeholder = view === 'makers' ? 'Search makers, products or skills' : 'Search posts and launches';
  toggleFilters(false);
  if (!push) renderFilters();
  if (push) remember();
}
root.addEventListener('click', event => {
  const link = event.target.closest?.('a[data-hub-tab],a[href="/community?view=makers"]');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
  event.preventDefault();
  const from = view;
  show(link.dataset.hubTab || 'makers', true);
  if (from !== view && query) { if (view === 'feed') void loadFeed(); paintMakers(); }
});
let typing = 0;
search.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { query = search.value.trim().slice(0, 80); shown = PAGE; makersShown = MAKERS; remember(); paintMakers(); void loadFeed(); }, 220); });

/** Your own three steps, ticked as you do them. */
async function paintCorner() {
  if (!await session()) return;
  const { profile } = await api('/api/creator-profile');
  if (!profile) return;
  const photo = profile.logoUrl || (profile.hasLogo ? `/api/creator-profile?logo=${profile.id}` : '');
  if (profile.name) get('post-face').replaceChildren(avatar({ name: profile.name, avatar: photo }, 44));
  const mine = people().find(person => person.id === profile.id);
  const done = [Boolean(photo) && photo !== '/community-avatar.svg', Boolean((profile.openTo || mine?.openTo)?.length), Boolean(mine?.reach?.length || profile.social || profile.website)];
  [...get('corner-steps').children].forEach((step, index) => { step.classList.toggle('is-done', done[index]); if (done[index]) step.append(el('span', { class: 'sr-only' }, ' (done)')); });
  get('corner').hidden = done.every(Boolean);
}

function paintAll() { paintFeed(); paintMakers(); }
matchMedia('(max-width:1000px)').addEventListener('change', placeMeet);
show(view);
// Signed in, this also says which launches you already upvoted and which are yours.
const board = api('/api/wall?mode=all').catch(() => null).then(data => { launches = (Array.isArray(data?.listings) ? data.listings : []).filter(product => product?.id && product.slug && product.name); addProducts(launches); });
// Everyone and every product first, so nobody is drawn as a blank and then changes.
Promise.all([loadFeed(), board, loadPeople()]).then(async () => {
  if (topic.value === 'following') await loadFollowing();
  loaded = true;
  // People who said what they want lead: there is something to write to them about.
  queue = dayOrder(people().filter(person => person.reach?.length && aboutOf(person) && person.logoUrl && person.logoUrl !== '/community-avatar.svg')).sort((a, b) => Number(!a.openTo?.length) - Number(!b.openTo?.length));
  paintMeet();
  paintAll();
  paintCorner().catch(() => {});
});
