// Threads: one thread, and writing a new one. The list is the Community feed (community.js).
import { humanError } from '../lib/human-error.mjs';
import { forumBySlug, forums, starterById, THREAD_TITLE_MAX } from '../data/forums.mjs';
import { titleRepeats } from '../lib/community-feed.mjs';
import { discussPath, threadPageTitle } from '../lib/threads-ui.mjs';
import { accountSession } from './account-session.js';
import { takeDraft } from './helper.js';
import { api, avatar, mountDiscussion, personName, session, signInPrompt, timeAgo } from './discussion.js';
import { act, grow, meter, paintVote, shareLink } from './talk.js';
import { followButton } from './follow-controls.js';
import { rememberForm } from './form-draft.js';

const page = document.querySelector('[data-threads-page]')?.dataset.threadsPage;
const el = (tag, text, className) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (className) node.className = className; return node; };
const link = (href, text, className) => { const node = el('a', text, className); node.href = href; return node; };
const $ = selector => document.querySelector(selector);
const validNewsId = id => /^[a-f0-9]{24}$/.test(id || '');
const setSkeleton = (on, selector = '[data-forum-skeleton]') => { const node = $(selector); if (node) node.hidden = !on; };
const kindLabel = { ask: 'Ask DG', show: 'Show DG' };
const replies = count => count === 1 ? '1 reply' : `${count} replies`;
const when = date => { const time = el('time', timeAgo(date)); time.dateTime = date; time.title = new Date(date).toLocaleString(); return time; };

function voteButton(thread) {
  const button = act('upvote'), what = `“${thread.title}”`;
  const paint = moved => paintVote(button, { on: Boolean(thread.voted), count: thread.votes, what, moved });
  paint(false);
  button.addEventListener('click', async () => {
    if (button.getAttribute('aria-busy')) return;
    if (!await session()) { location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`; return; }
    const before = { voted: thread.voted, votes: thread.votes };
    button.setAttribute('aria-busy', 'true');
    thread.votes = Math.max(0, thread.votes + (thread.voted ? -1 : 1)); thread.voted = !thread.voted; paint(true);
    try { const r = await api('/api/threads', { action: 'vote', id: thread.id }); thread.voted = r.voted; thread.votes = r.votes; paint(false); }
    catch (error) { Object.assign(thread, before); paint(false); button.title = humanError(error); }
    finally { button.removeAttribute('aria-busy'); }
  });
  return button;
}

function shareButton(thread, text = '') {
  const button = act('share', { label: text ? '' : 'Share', text });
  const url = `${location.origin}/threads/${thread.slug}`;
  button.addEventListener('click', async () => {
    if (!await shareLink(button, { url, title: thread.title })) button.querySelector('.talk-act-text').textContent = 'Couldn’t copy';
  });
  return button;
}

/** Useful, Learned, Shipped: three words readers can add to a thread. */
function reactions(thread) {
  return [['useful', 'Useful'], ['learned', 'Learned'], ['shipped', 'Shipped']].map(([kind, label]) => {
    const button = el('button', null, 'talk-word'); button.type = 'button';
    const paint = () => {
      const count = Number(thread.reactions?.[kind]) || 0, mine = Boolean(thread.reacted?.[kind]);
      button.setAttribute('aria-pressed', String(mine));
      button.setAttribute('aria-label', `${mine ? 'Remove' : 'Add'} ${label}${count ? `, ${count}` : ''}`);
      button.replaceChildren(label, ...(count ? [' ', el('b', String(count))] : []));
    };
    paint();
    button.addEventListener('click', async () => {
      if (!await session()) { location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`; return; }
      button.setAttribute('aria-busy', 'true');
      try {
        const result = await api('/api/threads', { action: 'react', id: thread.id, kind });
        thread.reactions = { ...thread.reactions, [kind]: result.count };
        thread.reacted = { ...thread.reacted, [kind]: result.reacted };
        paint();
      } catch (error) { button.title = humanError(error); }
      finally { button.removeAttribute('aria-busy'); }
    });
    return button;
  });
}

function retryButton(action) {
  const button = el('button', 'Try again', 'wall-text-btn');
  button.type = 'button';
  button.addEventListener('click', () => { button.disabled = true; action(); }, { once: true });
  return button;
}

/** Puts the visitor's own photo where they are about to write. */
async function showMe() {
  const slot = $('[data-open-face]');
  if (!slot || !await session()) return null;
  const { profile } = await api('/api/creator-profile');
  if (profile?.name && (profile.logoUrl || profile.hasLogo)) slot.replaceChildren(avatar({ name: profile.name, avatar: profile.logoUrl || `/api/creator-profile?logo=${profile.id}` }, 44));
  return profile || null;
}

/** The story a thread is about, as one line above it. */
async function showStory(slot, newsId, label) {
  if (!slot || !validNewsId(newsId)) return null;
  try {
    const response = await fetch(`/api/news?id=${newsId}`, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
    const story = response.ok ? (await response.json()).story : null;
    if (!story?.headline) return null;
    const node = link(`/news/${story.id}`, null, 'talk-story');
    node.append(el('small', story.sourceName ? `${label}, ${story.sourceName}` : label), el('span', story.headline));
    slot.replaceChildren(node);
    slot.hidden = false;
    return story;
  } catch { return null; /* The thread still reads without the story. */ }
}

/* ---------- Thread page ---------- */
async function threadPage() {
  const slug = location.pathname.replace(/\/+$/, '').split('/').pop();
  const status = $('[data-thread-status]');
  const lost = message => { setSkeleton(false, '[data-thread-skeleton]'); status.textContent = `${message} `; status.append(link('/community', 'Back to Community')); };
  if (!/^[a-z0-9-]{1,100}$/.test(slug) || slug === 'thread') return lost('This thread could not be found.');
  let thread;
  try { ({ thread } = await api(`/api/threads?slug=${encodeURIComponent(slug)}`)); }
  catch (error) { return lost(humanError(error)); }
  document.title = threadPageTitle(thread.title);
  document.querySelector('link[rel=canonical]')?.setAttribute('href', `${location.origin}/threads/${thread.slug}`);
  const forum = forumBySlug[thread.forum], forumHref = `/community?forum=${thread.forum}`, forumName = forum?.name || thread.forumName;
  const back = $('[data-thread-back]'); back.href = forumHref; back.querySelector('span').textContent = forumName;
  $('[data-thread-start]').href = `/threads/new?forum=${thread.forum}`;
  const title = $('[data-thread-title]');
  title.textContent = thread.title;
  if (kindLabel[thread.kind]) title.prepend(el('span', kindLabel[thread.kind] + ' ', 'talk-kind'));
  const byline = $('[data-thread-byline]'), who = el('p', null, 'talk-who');
  who.append(personName(thread.author, 'span'), when(thread.createdAt));
  byline.append(avatar(thread.author, 48), who);
  const follow = followButton(thread.author?.profileUrl, thread.author?.name, { size: 'lg' });
  if (follow) byline.append(follow);
  // A long post keeps its words in one place: the cut title stays for screen readers and search.
  if (titleRepeats(thread.title, thread.body)) title.classList.add('sr-only');
  $('[data-thread-body]').replaceChildren(...thread.body.split(/\n{2,}/).filter(Boolean).map(paragraph => el('p', paragraph)));
  const stamp = $('[data-thread-when]');
  stamp.append(new Date(thread.createdAt).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' }), ' in ', link(forumHref, forumName));
  showStory($('[data-thread-news]'), thread.newsId, 'From the news');
  const actions = $('[data-thread-actions]');
  const reply = act('reply', { tag: 'a', text: 'Reply' }); reply.href = '#replies';
  reply.addEventListener('click', () => setTimeout(() => $('[data-thread-discussion] textarea')?.focus({ preventScroll: true }), 60));
  const words = el('div', null, 'talk-words'); words.append(...reactions(thread));
  actions.append(reply, voteButton(thread), shareButton(thread, 'Share'), words);
  if (thread.mine) {
    const remove = act('remove', { label: 'Delete thread' });
    remove.addEventListener('click', async () => { if (!confirm('Delete this thread and its replies?')) return; remove.disabled = true; try { await api('/api/threads', { action: 'delete', id: thread.id }); location.href = '/community'; } catch (error) { remove.disabled = false; status.hidden = false; status.textContent = humanError(error); } });
    actions.append(remove);
  }
  status.hidden = true; setSkeleton(false, '[data-thread-skeleton]'); $('[data-thread-root]').hidden = false;
  const discussion = $('[data-thread-discussion]'); discussion.hidden = false; discussion.id = 'replies';
  mountDiscussion(discussion, {
    type: 'thread', id: thread.id,
    ...(thread.forum === 'feedback' && (thread.mine || thread.helpfulCommentId) ? { helpful: { commentId: thread.helpfulCommentId || '', canMark: Boolean(thread.mine), threadId: thread.id } } : {}),
  });
  api('/api/threads?sort=trending&offset=0').then(data => {
    const others = (data.threads || []).filter(other => other.id !== thread.id).slice(0, 4), box = $('[data-thread-more]');
    if (!others.length) return;
    box.hidden = false;
    box.append(el('h2', 'More to read'), ...others.map(other => { const node = link(`/threads/${other.slug}`, null, 'talk-today'); node.append(el('span', other.title), el('small', replies(other.comments))); return node; }));
  }).catch(() => {});
}

/* ---------- New thread ---------- */
async function newPage() {
  const gate = $('[data-new-gate]'), form = $('[data-new-thread]'), status = $('[data-new-status]');
  const params = new URLSearchParams(location.search);
  const newsId = validNewsId(params.get('news')) ? params.get('news') : '';
  const field = form.elements;
  field.newsId.value = newsId;
  const linkedPreview = newsId ? showStory($('[data-new-news]'), newsId, 'Discussing') : null;
  if (newsId && discussPath(newsId)) {
    try {
      const linked = await api(`/api/threads?news=${newsId}`);
      if (linked.thread?.slug) { location.replace(`/threads/${linked.thread.slug}`); return; }
    } catch { /* The composer can still start the discussion. */ }
  }
  const story = await linkedPreview;
  if (!await session()) { gate.replaceChildren(signInPrompt(newsId ? 'Sign in to discuss this story. Anyone can read Threads without an account.' : 'Sign in to start a thread. Anyone can read Threads without an account.')); return; }
  const starter = starterById(params.get('starter'));
  const preset = starter?.forum || params.get('forum');
  field.forum.value = forumBySlug[preset] ? preset : '';
  field.title.value = starter?.title || (params.get('title') || '').slice(0, THREAD_TITLE_MAX);
  if (story) {
    const headline = String(story.headline).replace(/\s+/g, ' ').trim().slice(0, THREAD_TITLE_MAX);
    if (headline.length >= 8 && !field.title.value) field.title.value = headline;
    if (!field.body.value) field.body.value = 'From the news story. What do you think?';
  }
  const nameField = $('[data-new-name]');
  try { const me = await showMe(); nameField.hidden = Boolean(me?.name); } catch { nameField.hidden = false; }
  gate.hidden = true; form.hidden = false;
  const pilotOwner = params.get('from') === 'pilot' ? (await accountSession()).session?.user?.id : null;
  const draftKey = 'digivated:thread-draft:v1' + (newsId ? ':' + newsId : params.get('from') === 'pilot' ? ':pilot:' + pilotOwner : starter ? ':' + starter.id : preset || params.get('title') ? ':' + location.search : '');
  const presetTitle = field.title.value;
  field.title.value = '';
  const draft = rememberForm(form, draftKey, { skip: ['company', 'newsId'] });
  if (!field.title.value) field.title.value = presetTitle;
  const written = pilotOwner && takeDraft('thread', pilotOwner);
  if (written) {
    if (forumBySlug[written.forum]) field.forum.value = written.forum;
    field.title.value = String(written.title || '').slice(0, THREAD_TITLE_MAX);
    field.body.value = String(written.body || '');
    form.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (!forumBySlug[field.forum.value]) field.forum.value = 'general';
  const topics = $('[data-topics]');
  const buttons = [...topics.querySelectorAll('[data-topic]')];
  const closeTopics = () => { topics.open = false; topics.querySelector('summary').focus(); };
  for (const button of buttons) button.onclick = () => {
    field.forum.value = button.dataset.topic;
    field.forum.dispatchEvent(new Event('change', { bubbles: true }));
    closeTopics();
  };
  document.addEventListener('pointerdown', event => { if (!topics.contains(event.target)) topics.open = false; });
  topics.addEventListener('keydown',event => {
    if (event.key === 'Escape') closeTopics();
    if (!['ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    topics.open = true;
    const index = buttons.indexOf(document.activeElement);
    buttons[index < 0 ? Math.max(0,buttons.findIndex(b=>b.dataset.topic===field.forum.value)) : (index + (event.key==='ArrowDown'?1:-1) + buttons.length) % buttons.length].focus();
  });
  const hints = () => {
    const forum = forumBySlug[field.forum.value] || forums[0];
    $('[data-topic-label]').textContent = forum.name;
    buttons.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.topic === forum.slug)));
    field.title.placeholder = forum.titleHint; field.body.placeholder = forum.bodyHint;
    $('[data-new-topic-note]').textContent = forum.description;
  };
  hints();
  field.forum.addEventListener('change', hints);

  const fits = [field.title, field.body].map(area => { const fit = grow(area), count = meter($(`[data-count-for=${area.name}]`), area); return () => { fit(); count(); }; });
  field.title.focus({ preventScroll: true });
  field.title.setSelectionRange(field.title.value.length, field.title.value.length);

  const tidy = $('[data-new-tidy]'), undo = $('[data-new-undo]');
  let before = null;
  const put = (title, body) => { field.title.value = title; field.body.value = body; fits.forEach(fit => fit()); form.dispatchEvent(new Event('input', { bubbles: true })); };
  const proof = $('[data-proof]');
  const apply = $('[data-proof-apply]');
  const snapshot = () => JSON.stringify([field.title.value, field.body.value, field.forum.value]);
  const questions = {
    feedback: 'What’s the first thing you would change, and why?',
    introductions: 'Who else is working on something similar?',
    show: 'What would you try first?',
    help: 'Which step should I check next?',
    general: 'What worked for you in a similar situation?',
  };
  function preview(title, body, label, editable = true) {
    const source = snapshot();
    $('[data-proof-title]').textContent = title;
    $('[data-proof-body]').textContent = body;
    $('[data-proof-label]').textContent = label;
    proof.hidden = false;
    apply.hidden = !editable || title.length > field.title.maxLength || body.length > field.body.maxLength;
    apply.onclick = () => {
      if (source !== snapshot()) return;
      before = [field.title.value, field.body.value];
      put(title, body);
      proof.hidden = true;
      undo.hidden = false;
      status.textContent = 'Draft updated. Review before posting.';
    };
    proof.scrollIntoView({block:'nearest'});
  }
  form.addEventListener('input', () => { proof.hidden = true; });
  field.forum.addEventListener('change', () => { proof.hidden = true; });
  $('[data-proof-close]').onclick = () => { proof.hidden = true; };
  $('[data-preview-thread]').onclick = () => preview(field.title.value || 'Untitled', field.body.value || 'Add some details first.', forumBySlug[field.forum.value].name, false);
  $('[data-add-question]').onclick = () => {
    const question = questions[field.forum.value];
    if (field.body.value.includes(question)) { field.body.focus(); return; }
    const body = [field.body.value.trim(),question].filter(Boolean).join('\n\n');
    if (body.length > field.body.maxLength) { status.textContent = 'Shorten the details before adding a question.'; return; }
    before = [field.title.value, field.body.value];
    put(field.title.value,body);
    undo.hidden = false;
    field.body.focus();
  };
  const project = $('[data-use-project]');
  function offerProject(name, description, url) {
    if (!name || !url || newsId) return;
    project.hidden = false;
    project.textContent = 'Use ' + name;
    project.onclick = () => {
      const titles = { feedback: 'What would you change first on ' + name + '?', show: 'A closer look at ' + name,
        introductions: 'I’m building ' + name, general: 'A question about ' + name, help: 'Help with my listing for ' + name };
      const customTitle = field.title.value.trim() && field.title.value !== starter?.title;
      const body = [field.body.value.trim(),description,url].filter((line,i,all)=>line && all.indexOf(line)===i && (!i || !field.body.value.includes(line)));
      if (!body.join(' ').includes('?') && !customTitle) body.push(questions[field.forum.value]);
      preview(customTitle ? field.title.value : titles[field.forum.value],body.join('\n\n'),'From your product');
    };
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem('digivated:tool-brief:1'));
    if (saved?.fields) offerProject(saved.fields.product,saved.fields.description,saved.url);
  } catch { /* The tools profile is optional. */ }
  if (project.hidden && !newsId) void api('/api/wall?view=account').then(data => {
    const item = data.listings?.find(entry=>entry.status==='active');
    if (item) offerProject(item.name,item.tagline,'https://digivated.com/p/'+item.slug);
  }).catch(()=>{});
  tidy.addEventListener('click', async () => {
    const source = snapshot();
    const title = field.title.value.trim();
    const body = field.body.value.trim();
    const note = [title,body].filter(Boolean).join('\n\n');
    if (note.length < 12 || (!body && title === starter?.title)) {
      status.textContent = 'Add a detail about your product or what you tried first.';
      field.body.focus(); return;
    }
    if (note.length > 3000) { status.textContent = 'AI can polish up to 3,000 characters at once.'; return; }
    tidy.disabled = true;
    tidy.setAttribute('aria-busy','true');
    status.textContent = 'Preparing a suggestion…';
    try {
      const written = await api('/api/helper', { task: 'thread', forum: field.forum.value, note });
      if (snapshot() !== source) { status.textContent = 'Your draft changed. Polish again when ready.'; return; }
      if (written.ai && written.title?.length >= 8 && written.body?.length >= 10) {
        preview(written.title,written.body,'AI suggestion');
      } else {
        const first = body.split(/\n|(?<=[.?!])\s/)[0];
        const headline = title || (first.length >= 8 && first.length <= THREAD_TITLE_MAX ? first : questions[field.forum.value]);
        const notes = body || title;
        const details = !body ? questions[field.forum.value] : notes.includes('?') ? notes : notes + '\n\n' + questions[field.forum.value];
        if (headline === title && details === body) { status.textContent = 'You already have a title and a question. Preview your draft before posting.'; return; }
        preview(headline,details,'Suggested structure');
      }
      status.textContent = '';
    } catch (error) { if (snapshot() === source) status.textContent = humanError(error); }
    finally { tidy.disabled = false; tidy.removeAttribute('aria-busy'); }
  });
  undo.addEventListener('click', () => { if (before) put(...before); undo.hidden = true; status.textContent = ''; });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = form.querySelector('[type=submit]'); submit.disabled = true; submit.setAttribute('aria-busy', 'true'); status.textContent = 'Posting…';
    try {
      const { thread } = await api('/api/threads', { action: 'create', forum: field.forum.value, title: field.title.value, body: field.body.value, company: field.company.value, ...(field.newsId.value ? { newsId: field.newsId.value } : {}), ...(!nameField.hidden ? { displayName: field.displayName.value } : {}) });
      draft.clear();
      location.href = `/threads/${thread.slug}`;
    } catch (error) {
      if (error.data?.needsName) { nameField.hidden = false; field.displayName.focus(); }
      status.textContent = humanError(error); submit.disabled = false;
    } finally { submit.removeAttribute('aria-busy'); }
  });
}

if (page === 'thread') threadPage();
else if (page === 'new') newPage();
