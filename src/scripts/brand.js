// The brand page: a press copies a color or a description, and its own label says so.
import { roll } from './text-motion.js';

for (const button of document.querySelectorAll('.is-brand [data-copy]')) {
  const label = button.querySelector('[data-copy-label]'), words = label.textContent;
  let back;
  button.addEventListener('click', async () => {
    let said = 'Copied';
    try { await navigator.clipboard.writeText(button.dataset.copy); } catch { said = 'Could not copy'; }
    roll(label, said);
    clearTimeout(back);
    back = setTimeout(() => roll(label, words), 1800);
  });
}
