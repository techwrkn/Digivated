// A maker's posts on their public page. Same look as every other conversation: src/styles/floor/talk.css.
import { humanError } from '../lib/human-error.mjs';
import { avatar, timeAgo } from './discussion.js';
import { act, shareLink } from './talk.js';
import { roll } from './text-motion.js';

const el = (tag, text, className) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (className) node.className = className; return node; };

/** `send(action, body)` posts to the profile API; `signIn()` returns true when it had to leave for the login page. */
export function postItem(post, { profile, own, send, signIn, say, onDelete }) {
  const node = el('article', null, 'creator-post talk-item is-thread');
  node.id = 'post-' + post.id;
  const rail = el('div', null, 'talk-rail'), face = avatar({ name: profile.name, avatar: profile.logoUrl }, 44);
  face.classList.add('creator-post-avatar');
  rail.append(face);
  const body = el('div', null, 'talk-item-body'), who = el('p', null, 'talk-who'), time = el('time', timeAgo(post.createdAt));
  time.dateTime = post.createdAt;
  time.title = new Date(post.createdAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
  who.append(el('strong', profile.name, 'dg-person'), time);
  body.append(who, el('p', post.body, 'talk-text'));
  if (post.media?.url) {
    const video = post.media.type.startsWith('video/'), media = el(video ? 'video' : 'img', null, 'talk-media');
    media.src = post.media.url;
    if (video) Object.assign(media, { controls: true, preload: 'none', playsInline: true });
    else Object.assign(media, { alt: 'Media shared with this post', loading: 'lazy' });
    body.append(media);
  }
  const bar = el('div', null, 'talk-bar');
  for (const [kind, word, state] of [['like', 'Like', 'liked'], ['save', 'Save', 'saved']]) {
    const button = act(kind);
    button.dataset.postAction = kind;
    let on = Boolean(post[state]);
    const paint = moved => {
      const count = kind === 'like' && post.likes ? String(post.likes) : '', words = button.querySelector('.talk-act-text');
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('aria-label', (on ? state[0].toUpperCase() + state.slice(1) : word) + (count ? ' ' + count : ''));
      button.title = on ? 'Undo' : word;
      if (moved) roll(words, count); else words.textContent = count;
      button.classList.toggle('is-lifting', Boolean(moved && on));
    };
    button.addEventListener('animationend', () => button.classList.remove('is-lifting'));
    paint(false);
    button.addEventListener('click', async () => {
      if (signIn()) return;
      button.disabled = true;
      try {
        const result = await send('react', { id: post.id, kind });
        on = Boolean(result.active);
        if (kind === 'like') post.likes = result.likes;
        paint(true);
      } catch (error) { say(humanError(error)); }
      finally { button.disabled = false; }
    });
    bar.append(button);
  }
  const share = act('share', { label: 'Share' });
  share.dataset.postAction = 'share';
  share.addEventListener('click', async () => {
    const url = new URL(location.href); url.hash = node.id;
    say(await shareLink(share, { url: url.href }) ? 'Post link copied.' : 'Copy this link: ' + url.href);
  });
  bar.append(share);
  // Your own page: Delete asks once more before the post goes.
  if (own) {
    const remove = act('remove', { text: 'Delete' }), words = remove.querySelector('.talk-act-text');
    let armed = null;
    const calm = () => { armed = null; words.textContent = 'Delete'; remove.classList.remove('is-armed'); };
    remove.addEventListener('click', async () => {
      if (!armed) { words.textContent = 'Tap again to delete'; remove.classList.add('is-armed'); armed = setTimeout(calm, 4000); return; }
      clearTimeout(armed); armed = null;
      remove.disabled = true; words.textContent = 'Deleting…';
      try { await send('delete-post', { id: post.id }); node.remove(); onDelete(); say('Post deleted.'); }
      catch (error) { remove.disabled = false; calm(); say(humanError(error)); }
    });
    bar.append(remove);
  }
  body.append(bar);
  node.append(rail, body);
  return node;
}
