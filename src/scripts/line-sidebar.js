// Adapted from David Haz's React Bits LineSidebar, previously in Digivated
// at a93f327a. See /react-bits-license.txt. Keep Astro's native links and details.
const motion = matchMedia('(min-width: 1101px) and (prefers-reduced-motion: no-preference)');
for (const list of document.querySelectorAll('.branch-links')) {
  const items = Array.from(list.querySelectorAll('a'), link => ({
    link, active: Number(link.hasAttribute('aria-current')), target: 0, current: 0,
  }));
  let frame = 0, last = 0;
  function update(now) {
    const k = 1 - Math.exp(-Math.min(now - last, 50) / 85);
    last = now;
    frame = 0;
    for (const item of items) {
      if (item.active || item.current === item.target) continue;
      item.current += (item.target - item.current) * k;
      if (Math.abs(item.current - item.target) < .0015) item.current = item.target;
      else if (!frame) frame = requestAnimationFrame(update);
      item.link.style.setProperty('--effect', item.current.toFixed(4));
    }
  }
  function follow(y) {
    if (!motion.matches) return;
    for (const item of items) {
      const rect = item.link.getBoundingClientRect();
      const p = Math.max(0, 1 - Math.abs(y - rect.top - rect.height / 2) / 56);
      item.target = p * p * (3 - 2 * p);
    }
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(update);
    }
  }
  list.addEventListener('pointermove', event => {
    if (event.pointerType !== 'touch') follow(event.clientY);
  });
  list.addEventListener('pointerleave', () => follow(Infinity));
  motion.addEventListener('change', () => {
    cancelAnimationFrame(frame);
    frame = 0;
    for (const item of items) {
      item.current = item.target = 0;
      item.link.style.removeProperty('--effect');
    }
  });
}
