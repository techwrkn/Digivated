import { accountData, api, el, number } from './v2-common.js';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

function arrow() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<path d="M8 3.4 13 11.6H3Z"/>';
  return svg;
}

/** The arrow lifts off and lands filled, six sparks open around it and "+1" rolls into the new count. */
function celebrate(button) {
  const burst = el('span', { class: 'wall-up-burst', 'aria-hidden': 'true' },
    ...Array.from({ length: 6 }, (_, index) => el('i', { style: '--turn:' + (index * 60 - 90) + 'deg' })), el('b', {}, '+1'));
  button.append(burst);
  setTimeout(() => burst.remove(), 1200);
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

  function paint() {
    tally.textContent = number(count);
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', 'Upvote ' + item.name + ', ' + number(count) + (count === 1 ? ' upvote' : ' upvotes'));
    button.title = on ? 'Tap again to take back your upvote' : 'Upvote · adds 1 point';
  }
  function set(next, total) {
    const changed = next !== on;
    on = next;
    count = Math.max(0, total);
    paint();
    if (!changed) return;
    button.classList.remove('is-rising', 'is-falling');
    if (reduceMotion.matches) return;
    void button.offsetWidth;
    button.classList.add(on ? 'is-rising' : 'is-falling');
    if (on) celebrate(button);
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
      button.querySelector('.wall-up-burst')?.remove();
      if (error.status === 401) say(el('a', { href: '/login?next=/' }, 'Sign in'), ' to upvote');
      else say(error.message);
    } finally { saving = false; }
  });
  return el('span', { class: 'wall-up-wrap' }, button, note);
}
