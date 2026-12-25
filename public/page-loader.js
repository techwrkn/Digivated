/* Page loader: if a page or navigation is taking longer than a moment, show the logo hovering over a soft
   backdrop, and fade it out the instant the page is ready. Fast loads never show it. No effect without JS. */
(() => {
  const SHOW_AFTER = 450, FAILSAFE = 1400;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let box = null, wait = 0, fail = 0;

  function show() {
    if (box || !document.body) return;
    fail = setTimeout(hide, FAILSAFE);
    box = document.createElement('div');
    box.setAttribute('aria-hidden', 'true');
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:'+(document.documentElement.getAttribute('data-theme')==='dark'?'rgba(9,9,11,.72)':'rgba(255,255,255,.78)')+';-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);opacity:0;transition:opacity .18s ease;pointer-events:none';
    // The logo, hovering while you wait: the flame flickers and the air rushes past.
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    box.innerHTML = '<svg viewBox="-60 -20 220 240" width="132" style="overflow:hidden"><g stroke="' + (dark ? '#fff' : '#0a0b0d') + '" stroke-opacity=".14" stroke-width="5" stroke-linecap="round"><path d="M-38 -60v44"/><path d="M132 -60v60"/><path d="M-12 -60v30"/><path d="M112 -60v36"/></g><g><path fill="#1d9bf0" d="M23.8 109.6H76.2C76.2 136.6 60.2 148.6 50 171.4 39.8 148.6 23.8 136.6 23.8 109.6Z"/><path fill="' + (dark ? '#fff' : '#0a0b0d') + '" d="M0 50A50 50 0 0 1 100 50V92.8Q100 97.7 95 97.7H5Q0 97.7 0 92.8ZM50 29.7A16.7 16.7 0 1 0 50 63.1 16.7 16.7 0 1 0 50 29.7Z"/></g></svg>';
    if (reduce) box.style.transition = 'none';
    document.body.append(box);
    requestAnimationFrame(() => { if (box) box.style.opacity = '1'; });
    if (!reduce && box.animate) {
      const [air, ship] = box.firstChild.children, loop = { iterations: Infinity, easing: 'ease-in-out' };
      ship.animate([{ transform: 'none' }, { transform: 'translateY(-7px)' }, { transform: 'none' }], { duration: 1700, ...loop });
      ship.firstChild.style.transformOrigin = '50px 109.6px';
      ship.firstChild.animate([{ transform: 'none' }, { transform: 'scaleY(.72)' }, { transform: 'scaleY(1.2)' }, { transform: 'none' }], { duration: 620, ...loop });
      [...air.children].forEach((line, index) => line.animate([{ transform: 'none' }, { transform: 'translateY(330px)' }], { duration: 720 + index * 130, delay: index * 210, iterations: Infinity, easing: 'linear' }));
    }
  }

  function hide() {
    clearTimeout(wait); clearTimeout(fail);
    const el = box; box = null;
    if (!el) return;
    if (reduce) { el.remove(); return; }
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 220);
  }

  const arm = () => { clearTimeout(wait); wait = setTimeout(show, SHOW_AFTER); };

  // Stop as soon as parsing ends, even if deferred scripts are still pending.
  if (document.readyState === 'loading') {
    arm();
    document.addEventListener('readystatechange', hide, { once: true });
  }
  addEventListener('pagehide', hide);
  addEventListener('pageshow', (event) => { if (event.persisted) hide(); });
  addEventListener('pointerdown', hide, { passive: true });
  addEventListener('keydown', hide);
  addEventListener('popstate', hide);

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
    if (!(form instanceof HTMLFormElement)) return;
    const button = event.submitter;
    const method = button?.hasAttribute('formmethod') ? button.formMethod : form.method;
    const target = button?.hasAttribute('formtarget') ? button.formTarget : form.target;
    if (method === 'dialog' || (target && target !== '_self')) return;
    armForNavigation(event);
  });
})();
