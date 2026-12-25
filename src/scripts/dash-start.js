// "Get started" checklist on the dashboard. Reads only what the page already shows
// (project totals, the Floor panel, the profile form and the header's points count), so it adds no requests.
const box = document.getElementById('dash-start');
const signedIn = document.getElementById('account-signed-in');
const totals = document.getElementById('launch-totals');
const browserNote = document.getElementById('dash-browser-note');
const KEY = 'digivated:dash-start:hidden';

if (box && signedIn && totals) {
  const number = node => { const value = Number(String(node?.textContent || '').replace(/[^\d]/g, '')); return Number.isFinite(value) ? value : 0; };
  const dismissed = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
  let profile = 0;
  const update = () => {
    const ready = !signedIn.hidden && !(browserNote && !browserNote.hidden) && !dismissed();
    const wall = name => number(document.querySelector(`[data-wall-stat="${name}"]`));
    const done = {
      launch: number(totals.querySelector('[data-count="total"]')) > 0 || wall('live') + wall('queued') > 0,
      profile: profile >= 80,
      feedback: number(document.getElementById('header-menu-points')) > 0,
    };
    let count = 0;
    for (const item of box.querySelectorAll('[data-start-step]')) {
      const finished = !!done[item.dataset.startStep];
      if (finished) count++;
      item.classList.toggle('is-done', finished);
      const state = item.querySelector('[data-start-state]');
      if (state) state.textContent = finished ? 'Done' : 'Not done';
    }
    const counter = box.querySelector('[data-start-count]');
    if (counter) counter.textContent = `${count} of 3 done`;
    box.hidden = !ready || count === 3;
  };
  box.querySelector('[data-start-dismiss]')?.addEventListener('click', () => {
    try { localStorage.setItem(KEY, '1'); } catch { /* still hides for this visit */ }
    box.hidden = true;
  });
  document.addEventListener('digivated:profile-progress', event => { profile = event.detail; update(); });
  const observer = new MutationObserver(update);
  const watch = (node, options) => node && observer.observe(node, options);
  watch(signedIn, { attributes: true, attributeFilter: ['hidden'] });
  watch(totals, { attributes: true, attributeFilter: ['hidden'], subtree: true, childList: true, characterData: true });
  watch(browserNote, { attributes: true, attributeFilter: ['hidden'] });
  watch(document.getElementById('dash-wall'), { attributes: true, subtree: true, childList: true, characterData: true });
  watch(document.getElementById('header-menu-points'), { attributes: true, childList: true, characterData: true, subtree: true });
  update();
}
