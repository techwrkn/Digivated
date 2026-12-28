import { accountData, api, el, number } from './v2-common.js';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** A caret at rest. An upvote lifts it and draws its stem, so it becomes a full arrow. */
function arrow() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<path class="wall-up-stem" pathLength="1" d="M8 13.5V3"/><path class="wall-up-head" d="M3.5 7.5 8 3l4.5 4.5"/>';
  return svg;
}

/**
 * An upvote toggle for one listing; each upvote is one point.
 * onChange receives the saved { upvoted, upvotes, total_points, today_points }.
 */
export function upvoteButton(item, { onChange } = {}) {
  if (item.upvotes === undefined) return null;
  let on = Boolean(item.upvoted);
  let count = Number(item.upvotes) || 0;
  let saving = false;
  let noteTimer;
  const tally = el('span', { class: 'wall-up-count' });
  const note = el('span', { class: 'wall-up-note', role: 'status' });
  const button = el('button', { type: 'button', class: 'wall-up' }, el('span', { class: 'wall-up-arrow' }, arrow()), tally);

  // The old number rolls out as the new one rolls in, upwards for an upvote.
  function roll(value) {
    const next = el('span', {}, value);
    const old = tally.lastChild;
    if (!old || reduceMotion.matches) return tally.replaceChildren(next);
    tally.replaceChildren(old, next);
    tally.style.setProperty('--way', on ? '1' : '-1');
    old.className = 'is-out';
    next.className = 'is-in';
    setTimeout(() => old.remove(), 400);
  }
  function paint() {
    const value = number(count);
    if (tally.lastChild?.textContent !== value) roll(value);
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', 'Upvote ' + item.name + ', ' + number(count) + (count === 1 ? ' upvote' : ' upvotes'));
    button.title = on ? 'Tap again to take back your upvote' : 'Upvote to add 1 point';
  }
  function set(next, total) {
    on = next;
    count = Math.max(0, total);
    paint();
  }
  function say(...content) {
    clearTimeout(noteTimer);
    note.replaceChildren(...content);
    noteTimer = setTimeout(() => note.replaceChildren(), 5000);
  }

  paint();
  if (item.owned) {
    return el('span', { class: 'wall-up-wrap' }, el('span', { class: 'wall-up is-own', role: 'img', 'aria-label': number(count) + (count === 1 ? ' upvote' : ' upvotes') }, ...button.childNodes));
  }
  button.addEventListener('click', async () => {
    if (saving) return;
    saving = true;
    note.replaceChildren();
    const before = [on, count];
    const wanted = !on;
    // Signed-in taps respond at once; the server's answer then settles the numbers.
    if (await accountData()) set(wanted, count + (wanted ? 1 : -1));
    try {
      const result = await api('/api/wall?view=upvote', { auth: true, body: { listing: item.id, upvote: wanted } });
      set(result.upvoted, Number(result.upvotes));
      onChange?.(result);
    } catch (error) {
      set(...before);
      if (error.status === 401) say(el('a', { href: '/login?next=' + location.pathname }, 'Sign in'), ' to upvote');
      else say(error.message);
    } finally { saving = false; }
  });
  return el('span', { class: 'wall-up-wrap' }, button, note);
}
