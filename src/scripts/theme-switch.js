// Theme switch: light, dark, or follow the device. Saved per browser.
const root = document.documentElement;
const media = matchMedia('(prefers-color-scheme: dark)');
export const read = () => { try { const v = localStorage.getItem('dg-theme'); return v === 'light' || v === 'dark' ? v : 'system'; } catch { return 'system'; } };
function apply(pref) {
  const dark = pref === 'dark' || (pref === 'system' && media.matches);
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  root.setAttribute('data-theme-pref', pref);
  root.style.colorScheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#09090b' : '#eef0f4');
  for (const button of document.querySelectorAll('[data-theme-value]')) button.setAttribute('aria-checked', String(button.getAttribute('data-theme-value') === pref));
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  for (const toggle of document.querySelectorAll('[data-theme-toggle]')) { toggle.setAttribute('aria-label', label); toggle.title = label; }
  document.dispatchEvent(new CustomEvent('dg:theme', { detail: { pref, dark } }));
}
export function choose(pref) {
  try { pref === 'system' ? localStorage.removeItem('dg-theme') : localStorage.setItem('dg-theme', pref); } catch {}
  const swap = () => apply(pref);
  // Cross-fade where supported; instant otherwise.
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(swap);
  else swap();
}
for (const group of document.querySelectorAll('[data-theme-switch]')) {
  group.addEventListener('click', event => {
    const button = event.target instanceof Element ? event.target.closest('[data-theme-value]') : null;
    if (button) choose(button.getAttribute('data-theme-value'));
  });
  group.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const buttons = [...group.querySelectorAll('[data-theme-value]')];
    const index = buttons.findIndex(b => b.getAttribute('aria-checked') === 'true');
    const next = buttons[(index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length];
    next.focus(); choose(next.getAttribute('data-theme-value'));
    event.preventDefault();
  });
}
// One-tap toggle in the phone header: flips between light and dark.
for (const toggle of document.querySelectorAll('[data-theme-toggle]')) {
  toggle.addEventListener('click', () => choose(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'));
}
media.addEventListener?.('change', () => { if (read() === 'system') apply('system'); });
apply(read());
