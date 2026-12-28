// Records open in windows over the workspace: several at once, moved by their title bar, sized from the
// corner, or put away in the dock. On a phone the same window is a full page with a way back.
import { $, ask, el, face, icon } from './core.js';

const phone = matchMedia('(max-width: 899px)');
const open = new Map();
let front = 10, skip = false;

const top = () => [...open.values()].filter(win => !win.node.hidden).sort((a, b) => b.node.style.zIndex - a.node.style.zIndex)[0];
export const windowCount = () => open.size;

function focus(win) {
  win.node.style.zIndex = ++front;
  for (const other of open.values()) other.node.classList.toggle('is-front', other === win);
}
function tray() {
  const away = [...open.values()].filter(win => win.node.hidden);
  $('#tray').replaceChildren(...away.map(win => el('button', { type: 'button', class: 'tray-item', title: win.title, 'aria-label': 'Open ' + win.title, onclick: () => { win.node.hidden = false; focus(win); tray(); win.head.focus(); } },
    face(win.title, win.logo, 30))));
}
export function closeWindow(key, force = false) {
  const win = open.get(key);
  if (!win) return;
  if (!force && win.dirty?.()) {
    ask({ title: 'Leave without saving?', text: `Your changes to ${win.title} will be lost.`, yes: 'Leave', bad: true }).then(yes => { if (yes) closeWindow(key, true); });
    return;
  }
  open.delete(key);
  win.node.remove();
  win.stop?.();
  tray();
  // On a phone each window is a step in the browser's history, so the back gesture closes it.
  if (win.step && history.state?.win === key) { skip = true; history.back(); }
  const next = top();
  document.body.classList.toggle('has-window', Boolean(next));
  if (next) { focus(next); next.head.focus(); }
  else if (win.from?.isConnected) win.from.focus();
}
/** The browser went back. True when that closed a window, or finished closing one. */
export function closeTop() {
  if (skip) { skip = false; return true; }
  const win = phone.matches && top();
  if (!win) return false;
  if (win.dirty?.()) history.pushState({ win: win.key }, ''); else win.step = false;
  closeWindow(win.key);
  return true;
}
export function closeAll() { for (const [key, win] of [...open]) { win.step = false; closeWindow(key, true); } }

/** Opens a window, or brings the same one forward. render(body, win) fills it and may return a clean-up. */
export function openWindow({ key, title, logo, render, width = 480 }) {
  const known = open.get(key);
  if (known) { known.node.hidden = false; focus(known); tray(); known.head.focus(); return known; }
  const win = { key, title, logo, from: document.activeElement };
  const id = 'win-' + key.replace(/[^a-z0-9-]/gi, '-');
  win.head = el('h2', { id, tabindex: '-1' }, title);
  win.mark = el('span', { class: 'win-mark' }, logo === undefined ? null : face(title, logo, 28));
  const bar = el('header', { class: 'win-bar' },
    el('button', { type: 'button', class: 'plain win-back', 'aria-label': 'Back', onclick: () => closeWindow(key) }, icon('chevron-left', 22)), win.mark, win.head,
    el('div', { class: 'win-ends' },
      el('button', { type: 'button', class: 'plain win-wide', 'aria-label': 'Put away in the dock', title: 'Put away', onclick: () => { win.node.hidden = true; tray(); document.body.classList.toggle('has-window', Boolean(top())); } }, icon('minus', 18)),
      el('button', { type: 'button', class: 'plain win-wide', 'aria-label': 'Fill the screen or shrink back', title: 'Fill the screen', onclick: () => win.node.classList.toggle('is-full') }, icon('expand', 16)),
      el('button', { type: 'button', class: 'plain win-close', 'aria-label': 'Close', title: 'Close (Esc)', onclick: () => closeWindow(key) }, icon('close', 18))));
  win.body = el('div', { class: 'win-body' });
  win.node = el('section', { class: 'win', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': id }, bar, win.body);
  win.name = (text, src) => { win.title = text; win.head.textContent = text; if (src !== undefined) { win.logo = src; win.mark.replaceChildren(face(text, src, 28)); } };
  win.close = force => closeWindow(key, force);

  // New windows settle on the right, each a little further in, so the list behind stays readable.
  const step = (open.size % 5) * 34;
  win.node.style.setProperty('--w', width + 'px');
  win.node.style.right = 18 + step + 'px';
  win.node.style.top = 74 + step * .7 + 'px';
  open.set(key, win);
  $('#windows').append(win.node);
  document.body.classList.add('has-window');
  win.node.addEventListener('pointerdown', () => focus(win), true);
  win.node.addEventListener('focusin', () => { if (top() !== win) focus(win); });
  if (phone.matches) { win.step = true; history.pushState({ win: key }, ''); }
  drag(win, bar);
  focus(win);
  win.stop = render(win.body, win) || null;
  win.head.focus({ preventScroll: true });
  return win;
}

function drag(win, bar) {
  bar.addEventListener('dblclick', event => { if (!phone.matches && !event.target.closest('button')) win.node.classList.toggle('is-full'); });
  bar.addEventListener('pointerdown', event => {
    if (phone.matches || event.button || event.target.closest('button') || win.node.classList.contains('is-full')) return;
    const box = win.node.getBoundingClientRect(), dx = event.clientX - box.left, dy = event.clientY - box.top;
    bar.setPointerCapture(event.pointerId);
    const move = next => {
      win.node.style.right = 'auto';
      win.node.style.left = Math.max(100 - box.width, Math.min(innerWidth - 100, next.clientX - dx)) + 'px';
      win.node.style.top = Math.max(8, Math.min(innerHeight - 60, next.clientY - dy)) + 'px';
      win.node.classList.add('is-moving');
    };
    const end = () => { win.node.classList.remove('is-moving'); bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', end); bar.removeEventListener('pointercancel', end); };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
  });
}
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || $('dialog[open]') || $('.pick') || $(':popover-open')) return;
  const win = top();
  if (win) { event.preventDefault(); closeWindow(win.key); }
});
