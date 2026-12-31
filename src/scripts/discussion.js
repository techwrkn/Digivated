// The conversation under a thread or a project: comment, reply, upvote, share, delete your own.
// A thin line joins a comment to its replies, so nothing is squeezed to the right.
import { humanError } from '../lib/human-error.mjs';
import { COMMENT_MAX } from '../data/forums.mjs';
import { followButton } from './follow-controls.js';
import { act, grow, meter, paintVote, shareLink } from './talk.js';
import { glide } from './glide.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const el = (tag, text, className) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (className) node.className = className; return node; };
const initials = name => (String(name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2) || '?').toUpperCase();
export function timeAgo(date) {
  const s = Math.max(0, (Date.now() - Date.parse(date)) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 2592000) return `${Math.floor(s / 86400)}d`;
  return new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
export function avatar(person, size = 32) {
  const wrap = el('span', null, 'dg-avatar'); wrap.style.setProperty('--size', size + 'px'); wrap.setAttribute('aria-hidden', 'true');
  wrap.append(el('span', initials(person?.name)));
  if (person?.avatar && person.avatar !== '/community-avatar.svg' && person.avatar.startsWith('/')) { const img = el('img'); img.src = person.avatar; img.alt = ''; img.width = size; img.height = size; img.loading = 'lazy'; img.addEventListener('error', () => img.remove(), { once: true }); wrap.append(img); }
  return wrap;
}
export function personName(person, tag = 'strong') {
  if (person?.profileUrl && person.profileUrl.startsWith('/creator?id=')) { const a = el('a', person.name, 'dg-person'); a.href = person.profileUrl; return a; }
  return el(tag, person?.name || 'Member', 'dg-person');
}

export async function session({ fresh = false } = {}) {
  return import('./account-session.js').then(m => m.accountSession({ optional: true, fresh })).then(s => s.state === 'signed-in' ? s.session.access_token : '').catch(() => '');
}
export async function api(path, body) {
  const token = await session();
  const request = accessToken => fetch(path, {
    method: body ? 'POST' : 'GET', cache: 'no-store', credentials:'same-origin',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000),
  });
  let response = await request(token);
  if (response.status === 401 && body) {
    const refreshed = await session({ fresh: true });
    if (refreshed && refreshed !== token) response = await request(refreshed);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const error = Error(data.error || 'Try again in a moment.'); error.status = response.status; error.data = data; throw error; }
  return data;
}
export function signInPrompt(text = 'Sign in to join the discussion.') {
  const box = el('div', null, 'dg-signin talk-join');
  box.append(el('p', text));
  const next = encodeURIComponent(location.pathname + location.search + location.hash);
  const login = el('a', 'Log in', 'wall-btn wall-primary'); login.href = `/login?next=${next}`;
  const signup = el('a', 'Create account', 'wall-btn'); signup.href = `/login?mode=signup&next=${next}`;
  const row = el('div', null, 'dg-signin-actions'); row.append(login, signup); box.append(row);
  return box;
}

export function mountDiscussion(root, { type = 'project', id, onCount, helpful } = {}) {
  let comments = [], viewer = { signedIn: false }, sort = 'top', openReply = null, expanded = new Set();
  let helpfulId = helpful?.commentId || '';
  const pendingDeletes = new Set();
  const canMarkHelpful = Boolean(helpful?.canMark && helpful?.threadId);
  const labelId = root.getAttribute('aria-labelledby');
  const replacesLabel = labelId && root.contains(root.ownerDocument.getElementById(labelId));
  root.classList.add('dg-discussion');
  root.replaceChildren();
  root.classList.add('talk-replies-area');
  const head = el('div', null, 'talk-replies-head');
  const title = el('h2'); title.append(el('span', type === 'project' ? 'Discussion' : 'Replies'), ' ', el('span', '', 'talk-count'));
  if (replacesLabel) title.id = labelId;
  const tabs = el('div', null, 'wall-seg talk-sort'); tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'Sort comments');
  const sortButtons = [['top', 'Top'], ['new', 'Newest']].map(([key, label]) => { const b = el('button', label); b.type = 'button'; b.dataset.sort = key; b.addEventListener('click', () => { sort = key; render(); }); tabs.append(b); return b; });
  head.append(title, tabs);
  glide(tabs);
  const composerSlot = el('div', null, 'talk-compose-slot');
  const status = el('p', 'Loading replies…', 'talk-status'); status.setAttribute('role', 'status');
  const list = el('ol', null, 'talk-items');
  root.append(head, composerSlot, status, list);

  function sparkleComment(commentId) {
    const node = root.querySelector(`#comment-${CSS.escape(commentId)}`);
    if (!node || reduced.matches) return;
    for (let i = 0; i < 5; i++) {
      const bit = document.createElement('span');
      bit.className = 'dg-helpful-spark';
      bit.style.setProperty('--x', `${(i - 2) * 12}px`);
      bit.style.setProperty('--y', `${-14 - (i % 3) * 8}px`);
      bit.setAttribute('aria-hidden', 'true');
      node.append(bit);
      setTimeout(() => bit.remove(), 720);
    }
  }

  function composer({ placeholder, label, parentId, compact = false, onDone, onCancel }) {
    if (!viewer.signedIn) return signInPrompt(compact ? 'Sign in to reply.' : 'Sign in to join the discussion.');
    const form = el('form', null, 'talk-compose' + (compact ? ' is-compact' : ''));
    const fields = el('div', null, 'talk-compose-fields');
    let nameInput = null;
    if (viewer.needsName) {
      const nameLabel = el('label', null, 'talk-field'); nameLabel.append(el('span', 'Display name (shown with your posts)'));
      nameInput = el('input'); nameInput.maxLength = 40; nameInput.autocomplete = 'nickname'; nameInput.placeholder = 'e.g. Sam Rivera';
      nameLabel.append(nameInput); fields.append(nameLabel);
    }
    const area = el('textarea'); area.rows = 1; area.maxLength = COMMENT_MAX; area.placeholder = placeholder; area.setAttribute('aria-label', label);
    const actions = el('div', null, 'talk-compose-foot');
    const ring = el('i'); ring.setAttribute('aria-hidden', 'true');
    actions.append(el('span', 'Ctrl or ⌘ and Enter posts it', 'talk-hint'), ring);
    if (onCancel) { const cancel = el('button', 'Cancel', 'wall-btn'); cancel.type = 'button'; cancel.addEventListener('click', onCancel); actions.append(cancel); }
    const send = el('button', compact || type === 'thread' ? 'Reply' : 'Comment', 'wall-btn wall-primary'); send.type = 'submit';
    actions.append(send);
    const note = el('p', null, 'talk-status'); note.setAttribute('role', 'status');
    fields.append(area, actions, note);
    form.append(avatar({ name: viewer.name || '?', avatar: viewer.avatar }, compact ? 36 : 44), fields);
    const refit = grow(area), count = meter(ring, area);
    const mood = () => form.classList.toggle('has-words', Boolean(area.value.trim()));
    area.addEventListener('input', mood);
    area.addEventListener('keydown', event => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !send.disabled) {
        event.preventDefault();
        form.requestSubmit();
      }
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (send.disabled) return;
      if (nameInput && nameInput.value.trim().length < 2) {
        note.textContent = 'Enter a display name with at least 2 characters.';
        nameInput.focus();
        return;
      }
      if (area.value.trim().length < 2) {
        note.textContent = 'Write at least 2 characters to post.';
        area.focus();
        return;
      }

      send.disabled = true;
      send.setAttribute('aria-busy', 'true');
      area.readOnly = true;
      if (nameInput) nameInput.readOnly = true;
      note.textContent = 'Posting…';
      try {
        const { comment } = await api('/api/discussions', { action: 'post', type, id, body: area.value, ...(parentId ? { parentId } : {}), ...(nameInput ? { displayName: nameInput.value } : {}) });
        area.value = '';
        refit(); count(); mood();
        if (!comment?.id) {
          note.textContent = 'Comment posted. Refresh the discussion to see it.';
          return;
        }
        if (nameInput) viewer = { ...viewer, needsName: false, name: comment.author.name };
        if (!comments.some(entry => entry.id === comment.id)) comments.push(comment);
        note.textContent = '';
        onDone?.(comment, Boolean(nameInput));
      } catch (error) {
        note.textContent = error.status === 401 ? 'Your session expired. Copy your draft, then log in again to post.' : humanError(error);
        if (error.status === 401) {
          const login = el('a', 'Log in');
          login.href = `/login?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`;
          note.append(' ', login);
        }
      } finally {
        send.disabled = false;
        send.removeAttribute('aria-busy');
        area.readOnly = false;
        if (nameInput) nameInput.readOnly = false;
      }
    });
    queueMicrotask(() => { if (compact) (nameInput || area).focus({ preventScroll: true }); });
    return form;
  }

  const score = c => c.likes * 3 + comments.filter(r => r.parentId === c.id).length * 2 + (c.badge ? 1 : 0);
  function item(c, { isReply = false, joined = false, flash, replyForm } = {}) {
    const li = el('li', null, 'talk-item' + (isReply ? ' is-reply' : '') + (joined ? ' is-joined' : '') + (flash === c.id ? ' is-flash' : ''));
    li.id = 'comment-' + c.id;
    const body = el('div', null, 'talk-item-body');
    const meta = el('p', null, 'talk-who');
    meta.append(personName(c.author));
    const time = el('time', timeAgo(c.date)); time.dateTime = c.date; time.title = new Date(c.date).toLocaleString(); meta.append(time);
    const follow = followButton(c.author?.profileUrl, c.author?.name);
    if (follow) meta.append(follow);
    const about = el('p', null, 'talk-about');
    if (c.id === helpfulId || c.reputationHelpful) about.append(el('span', 'Most helpful', 'is-helpful'));
    if (c.badge) about.append(el('span', c.badge));
    if (c.author?.reputation) {
      const { emblem, status, label } = c.author.reputation;
      const recognition = el('span', `${emblem} ${status}`);
      if (label) recognition.title = label;
      about.append(recognition);
    }
    if (c.author?.role === 'browser') {
      const role = el('span', 'Browser');
      role.title = 'Explores launches, gives feedback and joins discussions';
      about.append(role);
    }
    const text = el('p', null, 'talk-text');
    if (isReply && c.replyTo) text.append(el('span', '@' + c.replyTo + ' ', 'talk-mention'));
    text.append(c.body);
    const actions = el('div', null, 'talk-bar');
    const answers = comments.filter(r => r.parentId === c.id).length;
    const reply = act('reply', { label: 'Reply', text: answers ? String(answers) : '' });
    reply.setAttribute('aria-expanded', String(openReply === c.id));
    reply.addEventListener('click', () => { openReply = openReply === c.id ? null : c.id; render(); });
    const like = act('upvote'), what = `${c.author.name}’s comment`;
    paintVote(like, { on: Boolean(c.liked), count: c.likes, what });
    like.addEventListener('click', async () => {
      if (!viewer.signedIn) { status.hidden = false; status.replaceChildren(signInPrompt('Sign in to upvote comments.')); status.scrollIntoView({ block: 'nearest', behavior: reduced.matches ? 'auto' : 'smooth' }); return; }
      if (like.getAttribute('aria-busy')) return;
      like.setAttribute('aria-busy', 'true');
      const before = { on: Boolean(c.liked), count: c.likes };
      paintVote(like, { on: !before.on, count: Math.max(0, before.count + (before.on ? -1 : 1)), what, moved: true });
      try {
        const r = await api('/api/discussions', { action: 'like', type, id, commentId: c.id });
        c.liked = r.liked; c.likes = r.likes;
        paintVote(like, { on: Boolean(r.liked), count: r.likes, what });
      } catch (error) { paintVote(like, { ...before, what }); status.hidden = false; status.textContent = humanError(error); }
      finally { like.removeAttribute('aria-busy'); }
    });
    const share = act('share', { label: 'Share' });
    share.addEventListener('click', async () => {
      const link = new URL(location.href);
      link.hash = `comment-${c.id}`;
      if (await shareLink(share, { url: link.href })) return;
      const field = body.querySelector('.talk-share-url') || el('input', null, 'talk-share-url');
      field.readOnly = true;
      field.setAttribute('aria-label', 'Comment link');
      field.value = link.href;
      actions.after(field);
      field.focus({ preventScroll: true });
      field.select();
    });
    actions.append(reply, like, share);
    if (canMarkHelpful && !c.mine) {
      const mark = act('useful', { text: c.id === helpfulId ? 'Helpful' : 'Mark helpful' });
      mark.setAttribute('aria-pressed', String(c.id === helpfulId));
      mark.addEventListener('click', async () => {
        mark.disabled = true;
        try {
          const next = c.id === helpfulId ? '' : c.id;
          const result = await api('/api/threads', { action: 'helpful', id: helpful.threadId, commentId: next });
          helpfulId = result.helpfulCommentId || '';
          render();
          if (next) sparkleComment(next);
        } catch (error) { mark.disabled = false; status.hidden = false; status.textContent = humanError(error); }
      });
      actions.append(mark);
    }
    if (c.canEndorse) {
      const endorse = act('useful', { text: 'Mark helpful' });
      endorse.addEventListener('click', async () => {
        endorse.disabled = true;
        try {
          await api('/api/discussions', { action: 'helpful', type, id, commentId: c.id });
          c.reputationHelpful = true;
          c.canEndorse = false;
          render();
          sparkleComment(c.id);
        } catch (error) {
          endorse.disabled = false;
          status.hidden = false;
          status.textContent = humanError(error);
        }
      });
      actions.append(endorse);
    }
    if (c.mine) {
      const remove = act('remove', { label: 'Delete comment' });
      remove.disabled = pendingDeletes.has(c.id);
      remove.addEventListener('click', async () => {
        if (pendingDeletes.has(c.id)) return;
        const hasReplies = comments.some(reply => reply.parentId === c.id);
        if (!confirm(hasReplies ? 'Delete this comment? Its replies will be hidden too.' : 'Delete this comment?')) return;
        pendingDeletes.add(c.id);
        remove.disabled = true;
        try {
          await api('/api/discussions', { action: 'delete', type, id, commentId: c.id });
          if (comments.some(comment => comment.id === openReply && (comment.id === c.id || comment.parentId === c.id))) openReply = null;
          comments = comments.filter(comment => comment.id !== c.id && comment.parentId !== c.id);
          const restoreFocus = document.activeElement === document.body || list.contains(document.activeElement);
          render();
          if (restoreFocus) {
            const focusTarget = c.parentId && root.querySelector(`#comment-${CSS.escape(c.parentId)}  .is-upvote`);
            (focusTarget || sortButtons.find(button => button.dataset.sort === sort))?.focus({ preventScroll: true });
          }
        } catch (error) {
          status.hidden = false;
          status.textContent = humanError(error);
        } finally {
          pendingDeletes.delete(c.id);
          const button = root.querySelector(`#comment-${CSS.escape(c.id)}  .is-remove`);
          if (button) button.disabled = false;
        }
      });
      actions.append(remove);
    }
    body.append(meta, ...(about.children.length ? [about] : []), text, actions);
    if (openReply === c.id) body.append(replyForm || composer({ placeholder: `Reply to ${c.author.name}…`, label: `Reply to ${c.author.name}`, parentId: c.id, compact: true, onCancel: () => { openReply = null; render(); }, onDone: (comment, pickedName) => { openReply = null; render(comment.id, { keepComposer: !pickedName }); } }));
    const rail = el('div', null, 'talk-rail'); rail.append(avatar(c.author, isReply ? 36 : 44));
    li.append(rail, body);
    return li;
  }

  function render(flash, { keepComposer = true } = {}) {
    const replyItem = openReply && root.querySelector(`#comment-${CSS.escape(openReply)}`);
    const replyForm = keepComposer && replyItem?.querySelector(':scope > .talk-item-body > .talk-compose.is-compact');
    sortButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sort === sort)));
    title.querySelector('.talk-count').textContent = comments.length ? String(comments.length) : '';
    if (!keepComposer) composerSlot.replaceChildren(composer({ placeholder: type === 'project' ? 'Ask the maker something, or tell them what you think' : 'Post your reply', label: 'Write a comment', onDone: (comment, pickedName) => { sort = 'new'; render(comment.id, { keepComposer: !pickedName }); } }));
    const roots = comments.filter(c => !c.parentId);
    roots.sort(sort === 'top' ? (a, b) => score(b) - score(a) || Date.parse(b.date) - Date.parse(a.date) : (a, b) => Date.parse(b.date) - Date.parse(a.date));
    tabs.hidden = roots.length < 2;
    status.hidden = Boolean(comments.length);
    if (!comments.length) status.textContent = type === 'project' ? 'No comments yet. Yours would be the first the maker reads.' : 'No replies yet. Yours would be the first.';
    list.replaceChildren(...roots.flatMap(c => {
      const replies = comments.filter(r => r.parentId === c.id).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
      const showAll = expanded.has(c.id) || replies.length <= 3 || replies.some(r => r.id === flash);
      const shown = showAll ? replies : replies.slice(0, 2);
      const options = entry => ({ flash, replyForm: entry.id === openReply ? replyForm : null });
      const rows = [item(c, { joined: replies.length > 0, ...options(c) }), ...shown.map((r, index) => item(r, { isReply: true, joined: !showAll || index < shown.length - 1, ...options(r) }))];
      if (!showAll) {
        const more = el('button', `Show ${replies.length - 2} more ${replies.length - 2 === 1 ? 'reply' : 'replies'}`, 'wall-text-btn'); more.type = 'button';
        more.addEventListener('click', () => { expanded.add(c.id); render(); });
        const li = el('li', null, 'talk-item is-more'); li.append(el('div', null, 'talk-rail'), more); rows.push(li);
      }
      return rows;
    }));
    if (flash) { const target = root.querySelector(`#comment-${CSS.escape(flash)}`); target?.scrollIntoView({ block: 'center', behavior: reduced.matches ? 'auto' : 'smooth' }); }
    onCount?.(comments.length);
  }

  async function load({ keepComposer = false } = {}) {
    const data = await api(`/api/discussions?type=${type}&id=${encodeURIComponent(id)}`);
    comments = data.comments || []; viewer = data.viewer || { signedIn: false };
    const hash = /^#comment-([a-f0-9-]{36})$/.exec(location.hash)?.[1];
    if (hash && comments.some(c => c.id === hash)) { const target = comments.find(c => c.id === hash); if (target.parentId) expanded.add(target.parentId); }
    render(hash && comments.some(c => c.id === hash) ? hash : undefined, { keepComposer });
  }
  load().catch(error => { status.hidden = false; status.textContent = error.status === 404 ? 'This discussion is closed.' : 'The discussion is temporarily unavailable. Refresh to try again.'; composerSlot.replaceChildren(); });
  addEventListener('hashchange', () => { const hash = /^#comment-([a-f0-9-]{36})$/.exec(location.hash)?.[1]; if (hash && comments.some(c => c.id === hash)) render(hash); });
  return { reload: load };
}
