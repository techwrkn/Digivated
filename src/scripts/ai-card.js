// A box on a page that draws Digivated's answers the way a chat does. The connect page and the developer home use it.
import css from '../../server/mcp/view/card.css?raw';
import { h, makeDrawings } from '../../server/mcp/view/draw.js';

const drawings = makeDrawings({ visit: url => { location.href = url.replace(/^https:\/\/digivated\.com(?=\/)/, ''); } });
const body = (...kids) => h('div', { class: 'body' }, kids);

export function cardIn(box) {
  const room = box.attachShadow({ mode: 'open' }), sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  room.adoptedStyleSheets = [sheet];
  const show = node => { room.replaceChildren(body(node)); return room.firstChild; };
  return {
    wait: () => show(h('div', { class: 'wait' }, h('i'), h('i'), h('i'), h('i'))),
    draw: (view, data) => show(drawings[view](data)),
    say: text => show(h('p', { class: 'soft' }, text)),
  };
}
