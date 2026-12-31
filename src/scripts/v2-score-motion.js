import { mark } from '../lib/digi.mjs';
import '../styles/score-digi.css';
import { breakdown, BUCKETS, el, number } from './v2-common.js';
import { roll } from './text-motion.js';

const rows = document.querySelector('[data-product-scores]');
const stage = document.querySelector('[data-score-fuel]');

let item = {}, total = 0, figure, caption, segments;
const sources = () => [...rows.querySelectorAll('.wall-score-source')];

function mascot() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 100 110');
  svg.setAttribute('class','score-digi');
  // Use the same silhouette and eye contours as the header, animating only the eyes.
  const [body, ...eyes] = mark.split('Z').filter(Boolean);
  for (const shape of [body, eyes.join('Z')]) {
    const path = document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d', shape + 'Z');
    svg.append(path);
  }
  return svg;
}

function look(index) {
  const [key, label] = BUCKETS[index] ?? [];
  const points = Math.max(0, Number(item[key]) || 0);
  sources().forEach((row, at) => row.classList.toggle('is-on', at === index));
  stage.classList.toggle('is-looking', index !== undefined);
  segments.forEach((segment, at) => segment.classList.toggle('is-on', at === index));
  roll(figure, number(index === undefined ? total : points));
  const share = points ? (points / total * 100).toLocaleString('en-US', {maximumFractionDigits:1}) : '';
  caption.textContent = index === undefined ? 'points in play' : label.toLowerCase() + (points ? ', ' + (share === '0' ? '<0.1' : share) + '% of the score' : ', nothing yet');
}

for (const type of ['pointerover', 'click']) rows.addEventListener(type, event => {
  if (type === 'pointerover' && event.pointerType === 'touch') return;
  const at = [...rows.children].indexOf(event.target.closest('.wall-score-source'));
  const reset = type === 'click' && event.pointerType === 'touch' && rows.children[at]?.classList.contains('is-on');
  look(at < 0 || reset ? undefined : at);
});
rows.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') look(); });

export function presentScore(product) {
  item = product;
  rows.replaceChildren(...breakdown(item).children);
  total = BUCKETS.reduce((sum, [key]) => sum + Math.max(0, Number(item[key]) || 0), 0);
  const track = el('div', {class:'score-strip'});
  const entries = sources();
  segments = BUCKETS.map(([key, , , tone], index) => {
    const points = Math.max(0, Number(item[key]) || 0);
    entries[index].classList.toggle('is-empty', !points);
    const part = el('span');
    part.style.flex = (total ? points / total * 100 : 0) + ' 1 0%';
    part.style.backgroundColor = 'var(--wall-' + tone + ')';
    track.append(part);
    return part;
  });
  figure = el('strong', {}, number(total));
  caption = el('span', {}, 'points in play');
  stage.classList.remove('is-looking');
  stage.replaceChildren(mascot(), el('div', {class:'fuel-total'}, figure, caption), track);
  stage.hidden = false;
}
