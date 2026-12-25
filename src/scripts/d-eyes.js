// The D looks at the pointer, or at the field being typed in. One listener drives every D on the page.
const eyes = [...document.querySelectorAll('[data-d-eyes]')];
const still = matchMedia('(prefers-reduced-motion: reduce)');
let frame = 0;

function look(x, y) {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    for (const eye of eyes) {
      const box = eye.getBoundingClientRect();
      if (!box.width || box.bottom < 0 || box.top > innerHeight) continue;
      const dx = x - (box.left + box.width * .5), dy = y - (box.top + box.height * .45);
      const reach = Math.min(1, Math.hypot(dx, dy) / 90), angle = Math.atan2(dy, dx);
      eye.style.setProperty('--look-x', (Math.cos(angle) * 7 * reach).toFixed(2) + 'px');
      eye.style.setProperty('--look-y', (Math.sin(angle) * 7 * reach).toFixed(2) + 'px');
    }
  });
}

// The name at the foot of the page: D hops once each time it comes into view.
const signoff = document.querySelector('.wall-signoff');
if (signoff && 'IntersectionObserver' in window) new IntersectionObserver(([entry]) => signoff.classList.toggle('is-seen', entry.isIntersecting), { threshold: .6 }).observe(signoff);

if (eyes.length && !still.matches) {
  addEventListener('pointermove', event => look(event.clientX, event.clientY), { passive: true });
  document.addEventListener('focusin', event => {
    if (!event.target.matches?.('input, textarea')) return;
    const box = event.target.getBoundingClientRect();
    look(box.left + 24, box.top + box.height / 2);
  });
}
