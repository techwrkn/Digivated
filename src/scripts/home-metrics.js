import { rollingCounter } from './rolling-counter.js';

// Data owners send their real values; this controller owns only their display.
// No extra requests, synthetic ticks, or observers over the digit strips.
for (const node of document.querySelectorAll('[data-home-metric]')) {
  let counter;
  const show = value => {
    node.removeAttribute('data-loading');
    const text = String(value);
    node.dataset.metricSize = text.replace(/\D/g, '').length > 6 ? 'compact' : 'regular';
    node.setAttribute('aria-label', text === '—' ? 'Currently unavailable' : text);
    if (!/^\d[\d,]*$/.test(text)) {
      counter = undefined;
      node.classList.remove('dg-roll');
      node.textContent = text;
      return;
    }
    counter ??= rollingCounter(node, { duration: 650, stagger: 25 });
    counter.set(text);
  };
  node.addEventListener('digivated:metric', event => {
    event.preventDefault();
    show(event.detail);
  });
  if (/^\d[\d,]*$/.test(node.textContent.trim())) show(node.textContent.trim());
  // Never leave a placeholder shimmering if a count does not arrive.
  setTimeout(() => {
    if (node.hasAttribute('data-loading')) show('—');
  }, 10000);
}
