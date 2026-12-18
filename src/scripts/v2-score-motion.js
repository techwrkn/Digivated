import { bar, breakdown, BUCKETS, el } from './v2-common.js';

const scores = document.querySelector('[data-product-scores]');
const control = document.querySelector('[data-score-play]');
const preference = matchMedia('(prefers-reduced-motion: reduce)');
let sources = [];
let animations = [];
let timer;
let visible = false;
let paused = false;

function stop() {
  clearTimeout(timer);
  for (const animation of animations) animation.cancel();
  animations = [];
}

// Send a bead from each contributing row to its segment of the total.
// Measure at the start of each pass so the path follows the current layout.
function play() {
  stop();
  control.hidden = preference.matches || !sources.length;
  control.textContent = paused ? 'Play animation' : 'Pause animation';
  if (control.hidden || paused || !visible || document.hidden) return;
  sources.forEach(({ row, bead, segment }, index) => {
    const start = bead.getBoundingClientRect();
    const end = segment.getBoundingClientRect();
    const dx = end.left + end.width / 2 - start.left - start.width / 2;
    const dy = end.top + end.height / 2 - start.top - start.height / 2;
    const delay = index * 650 + 160;
    animations.push(
      row.querySelector('.wall-swatch').animate([
        {transform:'scale(1)'}, {transform:'scale(1.6)'}, {transform:'scale(1)'}
      ], {duration:420, delay}),
      bead.animate([
        {opacity:0, transform:'scale(.4)'},
        {opacity:1, transform:'translateY(-5px)', offset:.16},
        {opacity:.95, transform:'translate(' + dx + 'px,' + dy + 'px)', offset:.88},
        {opacity:0, transform:'translate(' + dx + 'px,' + dy + 'px) scale(.4)'}
      ], {duration:850, delay, easing:'cubic-bezier(.4,0,.25,1)'}),
      segment.animate([{transform:'scaleY(.55)',filter:'brightness(1.4)'},{transform:'scaleY(1)'}],
        {duration:450, delay:delay+700})
    );
  });
  timer = setTimeout(play, sources.length * 650 + 4000);
}

control.addEventListener('click', () => { paused = !paused; play(); });
preference.addEventListener('change', play);
document.addEventListener('visibilitychange', play);
new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; play(); }).observe(scores);
new ResizeObserver(play).observe(scores);

export function presentScore(item) {
  stop();
  scores.replaceChildren(...breakdown(item).children);
  const total = BUCKETS.reduce((sum,[key]) => sum + Math.max(0,Number(item[key]) || 0),0);
  const composition = bar(item,total);
  composition.classList.add('wall-score-composition');
  scores.querySelector('.wall-breakdown-total dt').append(composition);
  sources = [];
  const rows = scores.querySelectorAll('.wall-score-source');
  BUCKETS.forEach(([key,,,tone],index) => {
    if (!(item[key] > 0)) return;
    const row = rows[index];
    const bead = el('i',{class:'wall-score-bead','aria-hidden':'true'});
    row.querySelector('dd').append(bead);
    sources.push({ row, bead, segment:composition.querySelector('.is-'+tone) });
  });
  play();
}
