/* Page loader: if a page or navigation is taking longer than a moment, show the D over a soft
   backdrop, and fade it out the instant the page is ready. Fast loads never show it. No effect without JS. */
(() => {
  const SHOW_AFTER = 280, FAILSAFE = 12000;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let box = null, wait = 0, fail = 0;

  function show() {
    if (box || !document.body) return;
    box = document.createElement('div');
    box.setAttribute('aria-hidden', 'true');
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:'+(document.documentElement.getAttribute('data-theme')==='dark'?'rgba(9,9,11,.72)':'rgba(255,255,255,.78)')+';-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);opacity:0;transition:opacity .18s ease;pointer-events:none';
    // The D from the logo, reading while you wait.
    box.innerHTML = '<svg viewBox="0 2 29.5 26" width="64" style="overflow:visible"><path fill="#2443d8" d="M0 2H16.5A13 13 0 0 1 16.5 28H0Z"/><g fill="#fff"><circle cx="8.7" cy="13.6" r="4.6"/><circle cx="19.5" cy="13.6" r="4.6"/></g><g fill="#0d1117"><circle cx="8.7" cy="13.6" r="2.3"/><circle cx="19.5" cy="13.6" r="2.3"/></g></svg>';
    document.body.append(box);
    requestAnimationFrame(() => { if (box) box.style.opacity = '1'; });
    if (!reduce && box.animate) {
      box.firstChild.lastChild.animate([{ transform: 'translate(-1.9px,.6px)' }, { transform: 'translate(1.9px,.6px)', offset: .7 }, { transform: 'translate(-1.9px,.6px)' }], { duration: 1100, iterations: Infinity, easing: 'ease-in-out' });
      box.firstChild.animate([{ transform: 'none' }, { transform: 'translateY(-5px)' }, { transform: 'none' }], { duration: 1650, iterations: Infinity, easing: 'ease-in-out' });
    }
    fail = setTimeout(hide, FAILSAFE);
  }

  function hide() {
    clearTimeout(wait); clearTimeout(fail);
    const el = box; box = null;
    if (!el) return;
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 220);
  }

  const arm = () => { clearTimeout(wait); wait = setTimeout(show, SHOW_AFTER); };

  // First load / refresh: only if the page is still being parsed after a moment.
  if (document.readyState === 'loading') {
    arm();
    document.addEventListener('DOMContentLoaded', hide, { once: true });
    addEventListener('load', hide, { once: true });
  }
  // Back/forward cache restores the page as it was left: make sure no loader is left over.
  addEventListener('pageshow', (event) => { if (event.persisted) hide(); });

  // A component may handle this action later in the same event dispatch.
  const armForNavigation = event => {
    setTimeout(() => { if (!event.defaultPrevented) arm(); }, 0);
  };

  // Navigating to another page of the site: start the clock; the page unloads when the next one arrives.
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    let url; try { url = new URL(link.href, location.href); } catch { return; }
    if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;
    if (url.pathname === location.pathname && url.search === location.search) return;
    armForNavigation(event);
  });
  document.addEventListener('submit', (event) => {
    if (event.defaultPrevented) return;
    const form = event.target;
    if (form instanceof HTMLFormElement && (!form.target || form.target === '_self')) armForNavigation(event);
  });
})();
