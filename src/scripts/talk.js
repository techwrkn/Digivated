// What every conversation on the site is made of: threads, replies, comments, posts and reviews.
// Styled in src/styles/floor/talk.css.
import { roll } from './text-motion.js';

const drawing = path => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const DRAWN = {
  // The flame of the logo, pointing up: an upvote is fuel.
  upvote: drawing('<path class="talk-fill" d="M12 4.6 19.4 18.2H4.6z"/>'),
  reply: drawing('<path d="M20.2 11.6a8 8 0 0 1-11.7 7.1L3.9 20l1.3-4.4a8 8 0 1 1 15-4Z"/>'),
  share: drawing('<path d="M12 15.2V4m0 0L7.8 8.2M12 4l4.2 4.2M4.6 13.4v4.2a2.2 2.2 0 0 0 2.2 2.2h10.4a2.2 2.2 0 0 0 2.2-2.2v-4.2"/>'),
  done: drawing('<path d="m5 12.6 4.4 4.4L19 7.4"/>'),
  useful: drawing('<path d="M9.4 17.6h5.2M10.4 20.4h3.2M12 3.6a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2v1.2h5.2v-1.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3.6Z"/>'),
  like: drawing('<path class="talk-fill" d="M12 19.6S4.2 15.2 4.2 9.6A4.1 4.1 0 0 1 12 7.8a4.1 4.1 0 0 1 7.8 1.8c0 5.6-7.8 10-7.8 10Z"/>'),
  save: drawing('<path class="talk-fill" d="M6.6 4.4h10.8v15.4L12 15.9l-5.4 3.9Z"/>'),
  remove: drawing('<path d="M4.8 7h14.4M10 11v5.6m4-5.6v5.6M6.4 7l.8 11a2 2 0 0 0 2 1.9h5.6a2 2 0 0 0 2-1.9l.8-11M9.4 7V5.6a1.2 1.2 0 0 1 1.2-1.2h2.8a1.2 1.2 0 0 1 1.2 1.2V7"/>'),
};
export const draw = name => { const box = document.createElement('span'); box.className = 'talk-icon'; box.innerHTML = DRAWN[name]; return box; };

/** One action under a post: a drawing, and a number or a word beside it. */
export function act(name, { tag = 'button', label, text = '', className = '' } = {}) {
  const node = document.createElement(tag);
  if (tag === 'button') node.type = 'button';
  node.className = `talk-act is-${name} ${className}`.trim();
  const words = document.createElement('span');
  words.className = 'talk-act-text';
  words.textContent = text;
  node.append(draw(name), words);
  if (label) { node.setAttribute('aria-label', label); node.title = label; }
  return node;
}

/** Shows a vote as it stands. With `moved` the arrow takes off and the number rolls. */
export function paintVote(button, { on, count, what, moved = false }) {
  const label = `${on ? 'Remove upvote from' : 'Upvote'} ${what}, ${count} upvote${count === 1 ? '' : 's'}`;
  button.setAttribute('aria-pressed', String(on));
  button.setAttribute('aria-label', label);
  button.title = on ? 'Take back your upvote' : 'Upvote';
  const words = button.querySelector('.talk-act-text');
  if (moved) roll(words, count ? String(count) : ''); else words.textContent = count ? String(count) : '';
  if (moved && on) {
    button.classList.remove('is-lifting');
    void button.offsetWidth;
    button.classList.add('is-lifting');
    button.addEventListener('animationend', () => button.classList.remove('is-lifting'), { once: true });
  }
}

/** Copies a link, or opens the phone's own share sheet. */
export async function shareLink(button, { url, title }) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ url, title }); return true; } catch (error) { if (error.name === 'AbortError') return true; }
  }
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch { /* The caller shows the link instead. */ }
  if (!ok) return false;
  const words = button.querySelector('.talk-act-text'), before = button.dataset.text ?? words.textContent;
  button.dataset.text = before;
  button.querySelector('.talk-icon').replaceWith(draw('done'));
  button.classList.add('is-done');
  words.textContent = 'Link copied';
  clearTimeout(button.reset);
  button.reset = setTimeout(() => { button.querySelector('.talk-icon').replaceWith(draw('share')); words.textContent = before; button.classList.remove('is-done'); }, 1800);
  return true;
}

/** A field as tall as its words, so nobody writes through a letterbox. */
export function grow(area) {
  const fit = () => { area.style.height = 'auto'; area.style.height = area.scrollHeight + 'px'; };
  area.addEventListener('input', fit);
  if ('oneLine' in area.dataset) area.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
  requestAnimationFrame(fit);
  return fit;
}

/** A ring that fills as the limit gets near, and counts down the last twenty characters. */
export function meter(node, area) {
  const update = () => {
    const share = area.value.length / area.maxLength, left = area.maxLength - area.value.length;
    node.className = 'talk-meter' + (share > .5 ? ' is-on' : '') + (left <= 20 ? ' is-near' : '');
    node.style.setProperty('--full', String(Math.min(1, share)));
    node.textContent = left <= 20 ? String(left) : '';
  };
  area.addEventListener('input', update);
  update();
  return update;
}
