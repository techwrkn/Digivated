// Pricing: drag the logo along to see where a new product would land on The Floor right now.
import { api, number } from './v2-common.js';
import { setRank } from './rank-mark.js';
import { roll } from './text-motion.js';

const box = document.querySelector('[data-spend]');
const range = document.querySelector('#spend-range');
const [paid, mark, note] = ['price', 'mark', 'note'].map(name => document.querySelector(`[data-spend-${name}]`));
api('/api/wall?mode=all').then(({ listings }) => {
  const scores = listings.map(item => Number(item.total_points) || 0);
  if (!scores.length) return;
  const show = () => {
    const dollars = Number(range.value), points = dollars * 10;
    // Ties go to the older listing, so an equal score stays ahead.
    const place = scores.filter(score => score >= points).length + 1;
    range.style.setProperty('--at', (dollars - 1) / (range.max - 1));
    range.setAttribute('aria-valuetext', `$${dollars}, place ${place}`);
    roll(paid, '$' + dollars);
    setRank(mark, '#' + place);
    note.textContent = `${number(points)} permanent points, all-time board, right now. Points you earn free lift you further.`;
  };
  range.addEventListener('input', show);
  box.hidden = false;
  show();
}).catch(() => { /* The prices above say everything needed. */ });
