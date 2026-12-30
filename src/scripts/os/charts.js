// Two small charts, both one series in the accent colour. Every bar can be read by pointer, by keyboard
// and as a table.
import { el, num } from './core.js';

const NS = 'http://www.w3.org/2000/svg';
const shape = (tag, props) => { const node = document.createElementNS(NS, tag); for (const [key, value] of Object.entries(props)) node.setAttribute(key, value); return node; };

/** A line without axes, beside a figure that says the number. */
export function spark(values) {
  const svg = shape('svg', { class: 'spark', viewBox: '0 0 100 28', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  const high = Math.max(...values, 1), step = 100 / Math.max(1, values.length - 1);
  const points = values.map((value, index) => `${(index * step).toFixed(2)},${(26 - value / high * 24).toFixed(2)}`);
  svg.append(shape('polygon', { points: `0,28 ${points.join(' ')} 100,28` }), shape('polyline', { points: points.join(' ') }));
  return svg;
}

/** Days as columns. rows: [{ label, value, detail }]. The line above always says one of them in words. */
export function columns(title, rows, format = num) {
  if (!rows.some(row => row.value)) return el('figure', { class: 'chart' }, el('figcaption', null, title), el('p', { class: 'chart-read' }, 'Nothing yet'));
  const high = Math.max(...rows.map(row => row.value), 1);
  const readout = el('p', { class: 'chart-read', 'aria-live': 'polite' });
  let at = rows.length - 1;
  const bars = rows.map((row, index) => {
    const bar = el('span', { class: 'chart-bar', data: { index } }, el('i'));
    bar.firstChild.style.height = Math.max(0, row.value / high * 100) + '%';
    if (!row.value) bar.classList.add('is-none');
    bar.addEventListener('pointerenter', () => { show(index); speak(); });
    bar.addEventListener('click', () => { show(index); speak(); });
    return bar;
  });
  const show = index => {
    bars[at]?.classList.remove('is-on');
    at = index;
    bars[at]?.classList.add('is-on');
    readout.replaceChildren(el('b', null, rows[at].detail), el('span', null, rows[at].label));
  };
  const plot = el('div', { class: 'chart-plot', role: 'slider', tabindex: '0', 'aria-label': title, 'aria-valuemin': '0', 'aria-valuemax': rows.length - 1,
    onkeydown: event => {
      const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: rows.length - 1 }[event.key];
      if (next === undefined || !rows[next]) return;
      event.preventDefault(); show(next); speak();
    } }, bars);
  const speak = () => { plot.setAttribute('aria-valuenow', at); plot.setAttribute('aria-valuetext', `${rows[at].label}: ${rows[at].detail}`); };
  if (rows.length) { show(at); speak(); }
  const table = el('details', { class: 'chart-table' }, el('summary', null, 'See the numbers'), el('table', null, el('caption', { class: 'sr' }, title),
    el('tbody', null, [...rows].reverse().map(row => el('tr', null, el('th', { scope: 'row' }, row.label), el('td', null, row.detail))))));
  return el('figure', { class: 'chart' }, el('figcaption', null, title), readout,
    el('div', { class: 'chart-grid' },
      el('div', { class: 'chart-scale', 'aria-hidden': 'true' }, el('span', null, format(high)), el('span', null, format(0))), plot,
    el('div', { class: 'chart-ends', 'aria-hidden': 'true' }, el('span', null, rows[0]?.label), rows.length > 1 && el('span', null, rows.at(-1)?.label))), table);
}

/** A ranked list where a thin bar shows each share. */
export function bars(rows, { empty = 'Nothing here yet.', limit = 8 } = {}) {
  if (!rows.length) return el('p', { class: 'quiet' }, empty);
  const high = Math.max(...rows.map(row => row.value), 1), list = el('div', { class: 'bars' });
  const draw = count => {
    list.replaceChildren(...rows.slice(0, count).map(row => {
      const fill = el('i'); fill.style.width = Math.max(0, row.value / high * 100) + '%';
      const line = [el('span', { class: 'bars-name' }, row.name), el('b', null, row.shown ?? row.value.toLocaleString('en-US')), row.note && el('small', null, row.note), el('span', { class: 'bars-track', 'aria-hidden': 'true' }, fill)];
      return row.run ? el('button', { type: 'button', class: 'bars-row', onclick: row.run }, line) : el('div', { class: 'bars-row' }, line);
    }));
    if (count < rows.length) list.append(el('button', { type: 'button', class: 'act', onclick: () => draw(count + 12) }, 'Show more'));
  };
  draw(limit);
  return list;
}
