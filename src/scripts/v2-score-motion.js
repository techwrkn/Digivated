// A product's points, as fuel. The logo's D fills with one layer per source, its eye looks at the
// row you point to, and the big number answers with that source alone. The rows hold every figure in words.
import { FLAME, ROCKET } from '../lib/brand.mjs';
import { breakdown, BUCKETS, el, number } from './v2-common.js';
import { roll } from './text-motion.js';

const rows = document.querySelector('[data-product-scores]');
const stage = document.querySelector('[data-score-fuel]');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const FILL = 1700, REST = 6400, FLOOR = 98;
let item = {}, layers = [], total = 0, began = 0, frame = 0, seen = false, figure, caption, pupil;

function svg(tag, attrs, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

/** The surface of one layer: flat at rest, a slow swell while it settles. */
function surface(y, swell, phase) {
  let d = `M-2 ${FLOOR + 2}`;
  for (let x = -2; x <= 102; x += 8) d += `L${x} ${(y + swell * Math.sin(x / 15 + phase) + swell * .45 * Math.sin(x / 8 - phase * 1.4)).toFixed(2)}`;
  return d + `V${FLOOR + 2}Z`;
}

function paint(age) {
  const level = 1 - (1 - Math.min(1, age / FILL)) ** 3;
  const swell = 2.6 * Math.max(0, 1 - age / REST) ** 1.4;
  layers.forEach(({ path, top }, index) => path.setAttribute('d', surface(FLOOR - (FLOOR - top) * level, top > 0 || level < 1 ? swell : 0, age / 520 + index * 1.7)));
}

function run() {
  cancelAnimationFrame(frame);
  if (!layers.length) return;
  if (calm.matches || document.hidden) { paint(REST); return; }
  const tick = now => {
    const age = now - began;
    paint(Math.min(age, REST));
    if (age < REST) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
}
/** Stir what is in the tank without emptying it. */
function stir() { began = Math.max(began, performance.now() - FILL - 1100); run(); }

function look(index) {
  const [key, label] = BUCKETS[index] ?? [];
  const points = Math.max(0, Number(item[key]) || 0);
  rows.querySelectorAll('.wall-score-source').forEach((row, at) => row.classList.toggle('is-on', at === index));
  stage.classList.toggle('is-looking', index !== undefined);
  layers.forEach(layer => layer.path.classList.toggle('is-on', layer.key === key));
  roll(figure, number(index === undefined ? total : points));
  caption.textContent = index === undefined ? 'points in play' : label.toLowerCase() + (points ? ', ' + Math.max(1, Math.round(points / total * 100)) + '% of the score' : ', nothing yet');
  pupil.style.transform = index === undefined ? '' : `translate(${index % 2 ? 4 : 5}px,${3 + index}px)`;
  if (index !== undefined) stir();
}

calm.addEventListener('change', run);
document.addEventListener('visibilitychange', run);
new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting || seen) return;
  seen = true;
  began = performance.now();
  run();
}, { threshold: .3 }).observe(stage);
for (const type of ['pointerover', 'click']) rows.addEventListener(type, event => {
  const at = [...rows.children].indexOf(event.target.closest('.wall-score-source'));
  look(at < 0 ? undefined : at);
});
rows.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') look(); });

export function presentScore(product) {
  item = product;
  rows.replaceChildren(...breakdown(item).children);
  total = BUCKETS.reduce((sum, [key]) => sum + Math.max(0, Number(item[key]) || 0), 0);
  layers = [];
  const fuel = svg('g', { 'clip-path': 'url(#fuel-hull)' }, svg('path', { d: `M0 0H100V${FLOOR}H0Z`, class: 'fuel-empty' }));
  let filled = 0;
  BUCKETS.forEach(([key, , , tone], index) => {
    const points = Math.max(0, Number(item[key]) || 0);
    rows.children[index].classList.toggle('is-empty', !points);
    if (!points) return;
    const path = svg('path', { style: `--tone:var(--wall-${tone})` });
    fuel.append(path);
    layers.push({ key, path, top: filled / total * FLOOR });
    filled += points;
  });
  pupil = svg('circle', { cx: 50, cy: 46.4, r: 7.4, class: 'fuel-eye' });
  const ship = svg('svg', { viewBox: '-4 -4 108 180', class: 'fuel-ship', focusable: 'false' },
    svg('defs', {}, svg('clipPath', { id: 'fuel-hull' }, svg('path', { d: ROCKET, 'clip-rule': 'evenodd' }))),
    svg('path', { d: FLAME, class: 'fuel-flame' }), svg('g', { class: 'fuel-body' }, fuel, pupil));
  figure = el('strong', {}, number(total));
  caption = el('span', {}, 'points in play');
  stage.replaceChildren(ship, el('div', { class: 'fuel-total' }, figure, caption));
  stage.hidden = false;
  if (seen) began = performance.now();
  paint(seen || !calm.matches ? 0 : REST);
  if (seen) run();
}
