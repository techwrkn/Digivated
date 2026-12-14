// Product Hunt-style discussion: comment, reply (one visual level), upvote, share,
// delete your own. Used on project pages and forum threads.
import { humanError } from '../lib/human-error.mjs';
import { COMMENT_MAX } from '../data/forums.mjs';
import { followButton } from './follow-controls.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
// Line icons for comment actions, drawn in the text color like Threads, X and Product Hunt.
const glyph = path => `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">${path}</svg>`;
export const feedIcons = {
  upvote: glyph('<path class="dg-fill" d="M12 5.2 19.6 18H4.4z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  reply: glyph('<path d="M20 11.6a7.7 7.7 0 0 1-11.3 6.8L4 19.6l1.3-4.3A7.7 7.7 0 1 1 20 11.6Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>'),
  share: glyph('<path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'),
  helpful: glyph('<path d="m5 12.5 4.2 4L19 7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'),
  remove: glyph('<path d="M5 7h14M10 11v6m4-6v6M6.5 7l.8 11.2A2 2 0 0 0 9.3 20h5.4a2 2 0 0 0 2-1.8L17.5 7M9.5 7V5.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'),
};
const actionLabel = (button, iconName, text) => { button.innerHTML = feedIcons[iconName]; button.append(el('span', text, 'dg-d-action-text')); };
const el = (tag, text, className) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (className) node.className = className; return node; };
const initials = name => (String(name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2) || '?').toUpperCase();
export function timeAgo(date) {
  const s = Math.max(0, (Date.now() - Date.parse(date)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 2592000) return `${Math.floor(s / 86400)}d ago`;
  return new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
export function avatar(person, size = 32) {
  const wrap = el('span', null, 'dg-avatar'); wrap.style.setProperty('--size', size + 'px'); wrap.setAttribute('aria-hidden', 'true');
  wrap.append(el('span', initials(person?.name)));
  if (person?.avatar && person.avatar.startsWith('/')) { const img = el('img'); img.src = person.avatar; img.alt = ''; img.width = size; img.height = size; img.loading = 'lazy'; img.addEventListener('error', () => img.remove(), { once: true }); wrap.append(img); }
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
  const box = el('div', null, 'dg-signin');
  box.append(el('p', text));
  const next = encodeURIComponent(location.pathname + location.search + location.hash);
  const login = el('a', 'Log in', 'dg-btn dg-btn-primary'); login.href = `/login?next=${next}`;
  const signup = el('a', 'Create account', 'dg-btn'); signup.href = `/login?mode=signup&next=${next}`;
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
  const head = el('div', null, 'dg-d-head');
  const title = el('h2', null, 'dg-d-title'); title.append(el('span', 'Discussion', 'dg-d-title-text'), el('span', '', 'dg-d-count'));
  if (replacesLabel) title.id = labelId;
  const tabs = el('div', null, 'dg-d-sort'); tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'Sort comments');
  const sortButtons = [['top', 'Top'], ['new', 'Newest']].map(([key, label]) => { const b = el('button', label); b.type = 'button'; b.dataset.sort = key; b.addEventListener('click', () => { sort = key; render(); }); tabs.append(b); return b; });
  head.append(title, tabs);
  const composerSlot = el('div', null, 'dg-d-composer-slot');
  const status = el('p', 'Loading discussion…', 'dg-d-empty'); status.setAttribute('role', 'status');
  const list = el('ol', null, 'dg-d-list');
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
    const form = el('form', null, 'dg-d-composer' + (compact ? ' is-compact' : ''));
    const row = el('div', null, 'dg-d-composer-row');
    row.append(avatar({ name: viewer.name || '?', avatar: viewer.avatar }, compact ? 26 : 32));
    const fields = el('div', null, 'dg-d-composer-fields');
    let nameInput = null;
    if (viewer.needsName) {
      const nameLabel = el('label', null, 'dg-d-name'); nameLabel.append(el('span', 'Display name (shown with your posts)'));
      nameInput = el('input'); nameInput.maxLength = 40; nameInput.autocomplete = 'nickname'; nameInput.placeholder = 'e.g. Sam Rivera';
      nameLabel.append(nameInput); fields.append(nameLabel);
    }
    const area = el('textarea'); area.rows = compact ? 2 : 3; area.maxLength = COMMENT_MAX; area.placeholder = placeholder; area.setAttribute('aria-label', label);
    fields.append(area); row.append(fields);
    const actions = el('div', null, 'dg-d-composer-actions');
    const hint = el('span', '⌘/Ctrl + Enter to post', 'dg-d-hint');
    actions.append(hint);
    if (onCancel) { const cancel = el('button', 'Cancel', 'dg-d-link'); cancel.type = 'button'; cancel.addEventListener('click', onCancel); actions.append(cancel); }
    const send = el('button', compact ? 'Reply' : 'Comment', 'dg-btn dg-btn-primary'); send.type = 'submit';
    actions.append(send);
    const note = el('p', null, 'dg-d-note'); note.setAttribute('role', 'status');
    form.append(row, actions, note);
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
  function item(c, isReply, flash, replyForm) {
    const li = el('li', null, 'dg-d-item' + (isReply ? ' is-reply' : '') + (flash === c.id ? ' is-flash' : ''));
    li.id = 'comment-' + c.id;
    const body = el('div', null, 'dg-d-body');
    const meta = el('p', null, 'dg-d-meta');
    meta.append(personName(c.author));
    const follow = followButton(c.author?.profileUrl, c.author?.name);
    if (follow) meta.append(follow);
    if (c.author?.reputation) {
      const { emblem, status, label } = c.author.reputation;
      const recognition = el('span', `${emblem} ${status}`, 'dg-reputation');
      if (label) recognition.title = label;
      meta.append(recognition);
    }
    if (c.author?.role === 'browser') {
      const role = el('span', 'Browser', 'dg-role-pill');
      role.title = 'Explores launches, gives feedback and joins discussions';
      meta.append(role);
    }
    if (c.badge) meta.append(el('span', c.badge, 'dg-d-badge'));
    if (c.id === helpfulId || c.reputationHelpful) meta.append(el('span', 'Most helpful', 'dg-d-badge'));
    const time = el('time', timeAgo(c.date)); time.dateTime = c.date; time.title = new Date(c.date).toLocaleString(); meta.append(time);
    const text = el('p', null, 'dg-d-text');
    if (isReply && c.replyTo) text.append(el('span', '@' + c.replyTo + ' ', 'dg-d-mention'));
    text.append(c.body);
    const actions = el('div', null, 'dg-d-actions');
    const like = el('button', null, 'dg-d-action dg-d-like'); like.type = 'button';
    like.setAttribute('aria-pressed', String(Boolean(c.liked)));
    like.setAttribute('aria-label', `${c.liked ? 'Remove upvote from' : 'Upvote'} ${c.author.name}’s comment, ${c.likes} upvote${c.likes === 1 ? '' : 's'}`);
    actionLabel(like, 'upvote', c.likes ? String(c.likes) : 'Upvote');
    like.addEventListener('click', async () => {
      if (!viewer.signedIn) { status.hidden = false; status.replaceChildren(signInPrompt('Sign in to upvote comments.')); status.scrollIntoView({ block: 'nearest', behavior: reduced.matches ? 'auto' : 'smooth' }); return; }
      like.disabled = true;
      try { const r = await api('/api/discussions', { action: 'like', type, id, commentId: c.id }); c.liked = r.liked; c.likes = r.likes; render(); root.querySelector(`#comment-${CSS.escape(c.id)} .dg-d-like`)?.focus({ preventScroll: true }); }
      catch (error) { like.disabled = false; status.hidden = false; status.textContent = humanError(error); }
    });
    const reply = el('button', null, 'dg-d-action dg-d-reply'); reply.type = 'button'; actionLabel(reply, 'reply', 'Reply');
    reply.setAttribute('aria-expanded', String(openReply === c.id));
    reply.addEventListener('click', () => { openReply = openReply === c.id ? null : c.id; render(); });
    const share = el('button', null, 'dg-d-action dg-d-share'); share.type = 'button'; actionLabel(share, 'share', 'Share');
    let copiedTimer;
    share.addEventListener('click', async () => {
      const link = new URL(location.href);
      link.hash = `comment-${c.id}`;
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ url: link.href }); return; }
        catch (error) { if (error.name === 'AbortError') return; }
      }
      try {
        await navigator.clipboard.writeText(link.href);
        actionLabel(share, 'helpful', 'Link copied');
        clearTimeout(copiedTimer);
        copiedTimer = setTimeout(() => { actionLabel(share, 'share', 'Share'); }, 1800);
      } catch {
        const field = body.querySelector('.dg-d-share-url') || el('input', null, 'dg-d-share-url');
        field.readOnly = true;
        field.setAttribute('aria-label', 'Comment link');
        field.value = link.href;
        actions.after(field);
        field.focus({ preventScroll: true });
        field.select();
      }
    });
    actions.append(like, reply, share);
    if (canMarkHelpful && !c.mine) {
      const mark = el('button', null, 'dg-d-action dg-d-helpful'); actionLabel(mark, 'helpful', c.id === helpfulId ? 'Helpful' : 'Mark helpful');
      mark.type = 'button';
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
      const endorse = el('button', null, 'dg-d-action dg-d-helpful'); actionLabel(endorse, 'helpful', 'Mark helpful');
      endorse.type = 'button';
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
      const remove = el('button', null, 'dg-d-delete');
      remove.type = 'button';
      remove.title = 'Delete comment';
      remove.setAttribute('aria-label', 'Delete comment');
      remove.innerHTML = feedIcons.remove;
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
            const focusTarget = c.parentId && root.querySelector(`#comment-${CSS.escape(c.parentId)} .dg-d-like`);
            (focusTarget || sortButtons.find(button => button.dataset.sort === sort))?.focus({ preventScroll: true });
          }
        } catch (error) {
          status.hidden = false;
          status.textContent = humanError(error);
        } finally {
          pendingDeletes.delete(c.id);
          const button = root.querySelector(`#comment-${CSS.escape(c.id)} .dg-d-delete`);
          if (button) button.disabled = false;
        }
      });
      actions.append(remove);
    }
    body.append(meta, text, actions);
    if (openReply === c.id) body.append(replyForm || composer({ placeholder: `Reply to ${c.author.name}…`, label: `Reply to ${c.author.name}`, parentId: c.id, compact: true, onCancel: () => { openReply = null; render(); }, onDone: (comment, pickedName) => { openReply = null; render(comment.id, { keepComposer: !pickedName }); } }));
    li.append(avatar(c.author, isReply ? 26 : 32), body);
    return li;
  }

  function render(flash, { keepComposer = true } = {}) {
    const replyItem = openReply && root.querySelector(`#comment-${CSS.escape(openReply)}`);
    const replyForm = keepComposer && replyItem?.querySelector(':scope > .dg-d-body > .dg-d-composer.is-compact');
    sortButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sort === sort)));
    title.querySelector('.dg-d-count').textContent = comments.length ? String(comments.length) : '';
    if (!keepComposer) composerSlot.replaceChildren(composer({ placeholder: type === 'project' ? 'What do you think? Ask the maker a question or share feedback…' : 'Add to the discussion…', label: 'Write a comment', onDone: (comment, pickedName) => { sort = 'new'; render(comment.id, { keepComposer: !pickedName }); } }));
    const roots = comments.filter(c => !c.parentId);
    roots.sort(sort === 'top' ? (a, b) => score(b) - score(a) || Date.parse(b.date) - Date.parse(a.date) : (a, b) => Date.parse(b.date) - Date.parse(a.date));
    status.hidden = Boolean(comments.length);
    if (!comments.length) status.textContent = type === 'project' ? 'No comments yet. Be the first to share feedback with the maker.' : 'No replies yet. Start the conversation.';
    list.replaceChildren(...roots.map(c => {
      const node = item(c, false, flash, c.id === openReply ? replyForm : null);
      const replies = comments.filter(r => r.parentId === c.id).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
      if (replies.length) {
        const ol = el('ol', null, 'dg-d-replies');
        const showAll = expanded.has(c.id) || replies.length <= 3 || replies.some(r => r.id === flash);
        (showAll ? replies : replies.slice(0, 2)).forEach(r => ol.append(item(r, true, flash, r.id === openReply ? replyForm : null)));
        if (!showAll) { const more = el('button', `Show ${replies.length - 2} more ${replies.length - 2 === 1 ? 'reply' : 'replies'}`, 'dg-d-more'); more.type = 'button'; more.addEventListener('click', () => { expanded.add(c.id); render(); }); const li = el('li'); li.append(more); ol.append(li); }
        node.querySelector('.dg-d-body').append(ol);
      }
      return node;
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
