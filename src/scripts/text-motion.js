// Text that moves: letters that swell and lift under the pointer, words that roll into other words.
// Styled in src/styles/floor/motion.css. Nothing here runs for people who asked for less motion.
const still = matchMedia('(prefers-reduced-motion: reduce)');
const wait = ms => new Promise(done => setTimeout(done, ms));

const layer = (text, start) => {
  const span = document.createElement('span');
  [...text].forEach((letter, index) => {
    const i = document.createElement('i');
    i.textContent = letter === ' ' ? '\u00a0' : letter;
    i.style.setProperty('--n', start + index);
    span.append(i);
  });
  return span;
};

const rolling = new WeakMap();
/** Changes a short label by rolling the letters that differ. The text is right for everyone at once. */
export function roll(node, next) {
  const now = rolling.get(node)?.next ?? node.textContent;
  if (now === next) return;
  rolling.get(node)?.end();
  if (still.matches || !node.offsetWidth || document.hidden) { node.textContent = next; return; }
  let same = 0;
  while (same < now.length && now[same] === next[same]) same++;
  // Never split inside a number: $1 to $1.50 rolls the whole price.
  while (same > 0 && /[\d.,$#]/.test(next[same - 1])) same--;
  const from = node.offsetWidth;
  node.textContent = next;
  const to = node.offsetWidth;
  const box = document.createElement('span');
  box.className = 'roll';
  const leaving = layer(now.slice(same), 0);
  leaving.className = 'roll-out';
  leaving.setAttribute('aria-hidden', 'true');
  leaving.inert = true;
  const arriving = layer(next.slice(same), 0);
  arriving.className = 'roll-in';
  box.append(leaving, arriving);
  node.replaceChildren(next.slice(0, same), box);
  node.animate([{ width: from + 'px' }, { width: to + 'px' }], { duration: 650, easing: 'cubic-bezier(.4,0,.2,1)' });
  const timer = setTimeout(() => end(), 900 + 26 * Math.max(now.length, next.length));
  function end() {
    clearTimeout(timer);
    rolling.delete(node);
    node.textContent = next;
  }
  rolling.set(node, { next, end });
}

/* ---------- The headline ---------- */
const title = document.querySelector('[data-letters]');
if (title && !still.matches) {
  void swapWords(title.querySelector('[data-swap]'));
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) lean(title);
}

/** One word tries on a few others, unhurried, then settles back. Tapping or typing anywhere brings it home. */
async function swapWords(word) {
  if (!word) return;
  const home = word.textContent;
  let stop = false;
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { stop = true; }, { once: true, passive: true });
  await wait(2400);
  for (const next of [...word.dataset.swap.split(','), home]) {
    if (stop || document.hidden || still.matches) break;
    const from = word.offsetWidth;
    const old = [...word.children];
    const incoming = [...layer(next, 0).children];
    word.replaceChildren(...incoming);
    const to = word.offsetWidth;
    const ghost = document.createElement('span');
    ghost.className = 'letters-ghost';
    old.forEach((i, index) => { i.removeAttribute('style'); i.style.setProperty('--n', index); });
    ghost.append(...old);
    word.append(ghost);
    word.classList.add('is-swapping');
    word.animate([{ width: from + 'px' }, { width: to + 'px' }], { duration: 850, easing: 'cubic-bezier(.4,0,.2,1)' });
    await wait(1450);
    ghost.remove();
    word.classList.remove('is-swapping');
    await wait(next === home ? 0 : 1500);
  }
  if (word.textContent !== home) word.replaceChildren(...layer(home, 0).children);
}

/** Letters near the pointer grow heavier and rise, like steps. */
function lean(node) {
  const REACH = 150;
  const area = node.parentElement;
  const levels = new WeakMap();
  let point = null, frame = 0;
  const draw = () => {
    frame = 0;
    let moving = false;
    const letters = [...node.querySelectorAll('.letters-word>i')];
    const spots = letters.map(letter => { const box = letter.getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2]; });
    letters.forEach((letter, index) => {
      const was = levels.get(letter) || 0;
      const distance = point ? Math.hypot(point.x - spots[index][0], point.y - spots[index][1]) : REACH;
      const goal = distance < REACH ? (1 - distance / REACH) ** 1.5 : 0;
      const level = Math.abs(goal - was) < .004 ? goal : was + (goal - was) * .16;
      if (level !== goal) moving = true;
      if (level === was) return;
      levels.set(letter, level);
      letter.style.setProperty('--lean', level.toFixed(3));
    });
    if (moving) frame = requestAnimationFrame(draw);
  };
  const wake = () => { frame ||= requestAnimationFrame(draw); };
  area.addEventListener('pointermove', event => { point = { x: event.clientX, y: event.clientY }; wake(); });
  area.addEventListener('pointerleave', () => { point = null; wake(); });
}
