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
    if (still.matches || document.hidden) break;
    if (stop && next !== home) continue;
    if (word.textContent === next) continue;
    const ghost = document.createElement('span');
    ghost.className = 'letters-ghost';
    [...word.children].forEach((letter, index) => {
      letter.style.setProperty('--n', index);
      ghost.append(letter);
    });
    // Keep the entrance animation disabled after the first substitution.
    word.classList.add('has-swapped', 'is-swapping');
    word.replaceChildren(...layer(next, 0).children, ghost);
    await Promise.allSettled(word.getAnimations({ subtree: true }).map(animation => animation.finished));
    ghost.remove();
    word.classList.remove('is-swapping');
    if (next !== home) await wait(1950);
  }
  if (word.textContent !== home) {
    word.classList.add('has-swapped');
    word.replaceChildren(...layer(home, 0).children);
  }
}

/** Use untransformed letter centers so moving a glyph never shifts its own target. */
function lean(node) {
  const area = node.parentElement;
  const levels = new WeakMap();
  let point = null, frame = 0, last = 0;
  function draw(time) {
    frame = 0;
    const blend = 1 - Math.exp(-Math.min(50, time - last || 16) / 78);
    last = time;
    const letters = [...node.querySelectorAll('.letters-word>i')];
    const boxes = new Map();
    const targets = letters.map(letter => {
      if (!point || still.matches) return 0;
      const word = letter.parentElement;
      if (!boxes.has(word)) boxes.set(word, word.getBoundingClientRect());
      const box = boxes.get(word);
      const x = box.left + letter.offsetLeft + letter.offsetWidth / 2;
      const y = box.top + letter.offsetTop + letter.offsetHeight / 2;
      const distance = Math.min(1, Math.hypot(point.x - x, point.y - y) / 130);
      return (1 + Math.cos(Math.PI * distance)) / 2;
    });
    let moving = false;
    letters.forEach((letter, index) => {
      const was = levels.get(letter) || 0;
      const goal = targets[index];
      if (was === goal) return;
      const level = Math.abs(goal - was) < .003 ? goal : was + (goal - was) * blend;
      if (level !== goal) moving = true;
      levels.set(letter, level);
      letter.style.setProperty('--lean', level.toFixed(3));
    });
    if (moving) frame = requestAnimationFrame(draw);
  }
  function wake() {
    if (frame) return;
    last = performance.now() - 16;
    frame = requestAnimationFrame(draw);
  }
  function reset() { point = null; wake(); }
  area.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || still.matches) return;
    point = { x: event.clientX, y: event.clientY };
    wake();
  });
  area.addEventListener('pointerleave', reset);
  area.addEventListener('pointercancel', reset);
  window.addEventListener('blur', reset);
  still.addEventListener('change', reset);
  new MutationObserver(wake).observe(node, { childList: true, subtree: true });
}
