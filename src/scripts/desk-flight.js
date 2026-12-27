// Where a product stands, drawn as a flight: the one behind, you, and the one ahead.
// Height is honest. Between two neighbours, your rocket sits as far up as your points are.
import { FLAME, ROCKET } from '../lib/brand.mjs';
import { el, icon, number } from './v2-common.js';

const NS = 'http://www.w3.org/2000/svg';
const LOW = .1, HIGH = .94;
const shape = (d, name) => { const path = document.createElementNS(NS, 'path'); path.setAttribute('d', d); path.setAttribute('class', name); return path; };

function ship(item) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 171.4');
  svg.setAttribute('focusable', 'false');
  svg.append(shape(FLAME, 'flyer-flame'), shape(ROCKET, 'flyer-hull'));
  return el('span', { class: 'flyer-ship', 'aria-hidden': 'true' }, svg, icon(item.name, item.logo_url));
}

function flyer(item, place, up) {
  const mine = place === 'me';
  return el(mine ? 'div' : 'a', { class: 'flyer is-' + place, style: `--up:${up.toFixed(3)}`, href: mine ? null : '/p/' + item.slug },
    ship(item), el('span', { class: 'flyer-name' }, el('b', {}, item.rank ? '#' + number(item.rank) : ''), mine ? null : el('span', {}, item.name),
      el('em', {}, number(item.total_points) + (Number(item.total_points) === 1 ? ' point' : ' points'))));
}

/** The top of a product's card: the sky, its name, and whatever flies there. */
export const cover = (...inside) => el('div', { class: 'desk-cover' }, document.getElementById('flight-scene').content.cloneNode(true), ...inside);

/** `behind` and `ahead` are board rows, or nothing at either end of the board. */
export function flight(item, { behind, ahead } = {}) {
  const points = row => Number(row?.total_points) || 0;
  const from = points(behind), to = points(ahead);
  const share = ahead ? Math.min(1, Math.max(0, (points(item) - from) / Math.max(1, to - from))) : 1;
  // Close to either neighbour, the rockets still keep clear of each other.
  const up = ahead ? .34 + share * .36 : .8;
  return el('div', { class: 'flight', role: 'group', 'aria-label': 'Where ' + item.name + ' stands' },
    behind ? flyer(behind, 'behind', LOW) : null, flyer(item, 'me', up), ahead ? flyer(ahead, 'ahead', HIGH) : null);
}

/** On the pad, before launch day. */
export function pad(item, { big, words }) {
  return el('div', { class: 'flight is-pad' },
    el('div', { class: 'flyer is-me', style: '--up:0' }, ship(item)),
    el('p', { class: 'flight-count' }, big ? el('b', {}, big) : null, el('span', {}, words)));
}
