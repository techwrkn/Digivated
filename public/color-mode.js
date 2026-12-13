(() => {
  const root = document.documentElement;
  const key = 'digivated:color-mode';
  let dark = false;
  try { dark = localStorage.getItem(key) === 'dark'; } catch {}
  const paint = () => {
    root.toggleAttribute('data-night', dark);
    const color = document.querySelector('meta[name="theme-color"]');
    if (color) color.content = dark ? '#15151a' : '#f7f7fa';
    for (const control of document.querySelectorAll('[data-color-mode]')) {
      control.hidden = false;
      control.setAttribute('aria-pressed', String(dark));
      control.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    }
  };
  paint();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint, { once: true });
  document.addEventListener('click', event => {
    const control = event.target instanceof Element && event.target.closest('[data-color-mode]');
    if (!control) return;
    dark = !dark;
    try { localStorage.setItem(key, dark ? 'dark' : 'light'); } catch {}
    paint();
  });
  addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    dark = event.newValue === 'dark';
    paint();
  });
  addEventListener('pageshow', event => {
    if (!event.persisted) return;
    try { dark = localStorage.getItem(key) === 'dark'; } catch {}
    paint();
  });
})();
