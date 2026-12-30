// Shows a phone visitor once how to put Digivated on their Home Screen, with an arrow drawn to the browser's own button.
// Where that button is: src/lib/home-guide.mjs. Styled in src/styles/floor/home-guide.css.
// Add ?homescreen to any address to see it again.
import { busyPage, homeGuide, penArrow } from '../lib/home-guide.mjs';

const KEY = 'digivated:home-guide';
const replay = new URLSearchParams(location.search).has('homescreen');
const guide = homeGuide(navigator.userAgent) || (replay ? homeGuide('iPhone Version/27 Safari/') : null);
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
if (guide && !installed && (replay || (!busyPage(location.pathname) && unseen()))) start();

// Without storage it could never be shown just once, so it is not shown at all.
function unseen() { try { return !localStorage.getItem(KEY) && (localStorage.setItem(KEY + ':check', '1'), localStorage.removeItem(KEY + ':check'), true); } catch { return false; } }
function remember() { try { localStorage.setItem(KEY, '1'); } catch { /* Checked above. */ } }

function start() {
  const root = document.documentElement;
  const opened = performance.now();
  const android = guide.id.endsWith('android');
  let install = null; // Android's own prompt, when the browser offers it
  let box = null;
  let done = false;
  let timer = 0;

  addEventListener('beforeinstallprompt', event => {
    if (done) return;
    event.preventDefault();
    install = event;
    if (box) { fill(); draw(); }
  });
  addEventListener('appinstalled', () => { remember(); close(); });

  /* ---------- Finding a quiet moment ---------- */
  const consent = document.querySelector('[data-cookie-consent]');
  const probe = document.body.appendChild(Object.assign(document.createElement('i'), { className: 'home-guide-probe', ariaHidden: 'true' }));
  // Safari's button is only there while its bar is at full size, which is when the page is at its shortest.
  const barShown = () => !probe.offsetHeight || innerHeight <= probe.offsetHeight + 12;
  const typing = () => document.activeElement?.matches('input,textarea,select,[contenteditable]');
  function ready() {
    if (replay) return true;
    const waited = performance.now() - opened;
    if (document.hidden || innerWidth > innerHeight || !barShown() || typing()) return false;
    if (document.querySelector('dialog[open],[popover]:popover-open,.live-dock.is-open')) return false;
    if (consent && !consent.hidden && waited < 10000) return false; // one question at a time
    return android ? Boolean(install) || waited > 25000 : true;
  }
  function wait(ms) {
    timer = setTimeout(() => {
      if (done) return;
      // Another tab may have shown it in the meantime.
      if (!replay && !unseen()) return void (done = true);
      if (ready()) open(); else wait(700);
    }, ms);
  }
  wait(replay ? 500 : 1800);

  /* ---------- What it says ---------- */
  const line = path => `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="1" fill="currentColor"/>`;
  const GLYPHS = {
    lines: line('<path d="M4 6.5h16M4 12h16M4 17.5h10"/>'),
    dots: line(dot(5.5, 12) + dot(12, 12) + dot(18.5, 12)),
    more: line(dot(12, 5.5) + dot(12, 12) + dot(12, 18.5)),
    share: line('<path d="M12 14.5v-11M8 7l4-4 4 4M8.5 10.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6.5a2 2 0 0 0-2-2h-1.5"/>'),
    add: line('<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="M12 8.5v7M8.5 12h7"/>'),
  };
  // Safari can fold the last step away. Everyone else sees it at once.
  const folded = /^safari-(lines|dots)$/.test(guide.id);

  function fill() {
    const steps = guide.steps.map(([glyph, words], i) =>
      `<li style="--n:${i}"><span class="home-guide-key">${GLYPHS[glyph]}</span><span class="home-guide-words">${words}${glyph === 'add' && folded ? '<small>Under View More</small>' : ''}</span></li>`).join('');
    box.dataset.edge = install ? 'button' : guide.edge || 'none';
    box.innerHTML = `
      <div class="home-guide-say">
        <img src="/apple-touch-icon.png?v=4" width="54" height="54" alt=""/>
        <h2 id="home-guide-title">Digivated is best from your Home Screen</h2>
        <p>One tap to open, full screen like an app.</p>
        ${install ? '<button class="home-guide-add" type="button">Add to Home Screen</button>' : `<ol>${steps}</ol>`}
        <button class="home-guide-close" type="button" aria-label="Close">${line('<path d="M6 6l12 12M18 6 6 18"/>')}</button>
      </div>
      <svg class="home-guide-arrow" aria-hidden="true"><g><path class="home-guide-line" pathLength="1"/><path class="home-guide-head" pathLength="1"/></g></svg>`;
    box.querySelector('.home-guide-close').addEventListener('click', () => close());
    box.querySelector('.home-guide-add')?.addEventListener('click', () => {
      const prompt = install;
      close();
      void prompt.prompt();
    });
  }

  /** Aims the arrow. Runs again when the page changes size, so it always ends on the button. */
  function draw() {
    if (!box) return;
    const arrow = box.querySelector('.home-guide-arrow');
    const area = box.getBoundingClientRect();
    const button = box.querySelector('.home-guide-add')?.getBoundingClientRect();
    const words = box.querySelector(button ? 'p' : 'li .home-guide-words').getBoundingClientRect();
    arrow.style.display = button || guide.edge ? '' : 'none';
    const from = { x: words.right - area.left + 10, y: words.top - area.top + words.height / 2 };
    const at = guide.from === 'left' ? guide.at : guide.from === 'right' ? area.width - guide.at : area.width / 2;
    const to = button
      ? { x: area.width / 2 + 40, y: button.top - area.top - 9 }
      : { x: at, y: guide.edge === 'top' ? 9 : area.height - 7 };
    const { line: stroke, head, lean } = penArrow({ from, to, width: area.width });
    arrow.querySelector('.home-guide-line').setAttribute('d', stroke);
    arrow.querySelector('.home-guide-head').setAttribute('d', head);
    arrow.style.setProperty('--lean-x', lean.x + 'px');
    arrow.style.setProperty('--lean-y', lean.y + 'px');
  }

  /* ---------- Opening and closing ---------- */
  let from = 0;
  const onKey = event => { if (event.key === 'Escape') close(); };
  const onScroll = () => { if (Math.abs(scrollY - from) > 160) close(); }; // they are reading on
  const onTurn = () => { if (innerWidth > innerHeight) close(); else draw(); };

  function open() {
    box = document.createElement('section');
    box.className = 'home-guide';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-labelledby', 'home-guide-title');
    box.tabIndex = -1;
    fill();
    document.body.append(box);
    root.classList.add('has-home-guide');
    draw();
    void document.fonts?.ready.then(draw);
    from = scrollY;
    box.focus({ preventScroll: true });
    addEventListener('keydown', onKey);
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onTurn);
    timer = setTimeout(remember, 2500); // long enough to have been seen
  }

  function close() {
    done = true;
    clearTimeout(timer);
    probe.remove();
    if (!box) return;
    remember();
    const leaving = box;
    box = null;
    removeEventListener('keydown', onKey);
    removeEventListener('scroll', onScroll);
    removeEventListener('resize', onTurn);
    root.classList.remove('has-home-guide');
    leaving.inert = true;
    leaving.classList.add('is-leaving');
    setTimeout(() => leaving.remove(), 260);
  }
}
