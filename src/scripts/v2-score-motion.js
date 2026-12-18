import { breakdown, BUCKETS, el, number } from './v2-common.js';

const scores = document.querySelector('[data-product-scores]');
const stage = document.querySelector('[data-score-flow]');
const control = document.querySelector('[data-score-play]');
const preference = matchMedia('(prefers-reduced-motion: reduce)');
let tracks = [];
let tally;
let total = 0;
let frame;
let rest;
let visible = false;
let paused = false;

function svg(tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

// Independent strands enter at fixed source lanes and join an output stack
// whose thickness is proportional to each category's actual contribution.
function paint(time, still = false) {
  const phase = time;
  let runningTotal = 0;
  tracks.forEach(({ ribbon, threads, start, end, height, points }, index) => {
    const progress = still ? 1 : Math.min(1, Math.max(0, (phase - index * 420) / 1650));
    const bend = still || phase > 5200 ? 0 : Math.sin(time / 530 + index) * 6 * Math.sin(Math.PI * Math.min(1,phase / 5200));
    const edge = (offset) => 'M0 '+(start+offset*4)+' H22 C85 '+(start+offset*4)+',72 '+(end+offset*height+bend)+',140 '+(end+offset*height)+' H176';
    ribbon.setAttribute('d', edge(-.5)+' V'+(end+height/2)+' H140 C72 '+(end+height/2+bend)+',85 '+(start+2)+',22 '+(start+2)+' H0 Z');
    threads.forEach((line,i) => line.setAttribute('d',edge((i-1)/3)));
    ribbon.parentNode.style.clipPath = 'inset(0 '+((1-progress)*100)+'% 0 0)';
    runningTotal += Math.round(points * Math.max(0,(progress-.7)/.3));
  });
  const value = number(still ? total : runningTotal);
  if (tally.textContent !== value) tally.textContent = value;
}
function sync() {
  cancelAnimationFrame(frame);
  clearTimeout(rest);
  control.hidden = preference.matches || !tracks.length;
  control.textContent = paused ? 'Play animation' : 'Pause animation';
  if (!tally) return;
  if (paused || control.hidden || !visible || document.hidden) { paint(0,true); return; }
  const start = performance.now();
  function tick(now) {
    const elapsed = now-start;
    if (elapsed >= 5200) {
      paint(0,true);
      rest = setTimeout(sync,3000);
      return;
    }
    paint(elapsed);
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
}
control.addEventListener('click', () => { paused = !paused; sync(); });
preference.addEventListener('change', sync);
document.addEventListener('visibilitychange', sync);
new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(stage);

export function presentScore(item) {
  scores.replaceChildren(...breakdown(item).children);
  tracks = [];
  const labels = el('div',{class:'score-flow-labels'});
  const drawing = svg('svg',{viewBox:'0 0 176 120',preserveAspectRatio:'none',focusable:'false'});
  total = BUCKETS.reduce((sum,[key]) => sum + Math.max(0,Number(item[key]) || 0),0);
  let top = 34;
  BUCKETS.forEach(([key,label,,tone],index) => {
    const points = Math.max(0,Number(item[key]) || 0);
    const color = 'var(--wall-'+tone+')';
    labels.append(el('span',{style:'--tone:'+color},label));
    const start = 15 + index*30;
    drawing.append(svg('path',{d:'M0 '+start+' H176',stroke:'var(--wall-line-2)','stroke-dasharray':'2 4','stroke-width':'.7'}));
    if (!points) return;
    const height = points / total * 52;
    const group = svg('g',{});
    const ribbon = svg('path',{fill:color,'fill-opacity':'.64'});
    const threads = [-1,0,1].map(()=>svg('path',{fill:'none',stroke:color,'stroke-width':'1','vector-effect':'non-scaling-stroke'}));
    group.append(ribbon,...threads);
    drawing.append(group);
    tracks.push({ribbon,threads,start,end:top+height/2,height,points});
    top += height;
  });
  tally = el('strong',{style:'min-width:'+number(total).length+'ch;text-align:right'},number(total));
  const output = el('div',{class:'score-flow-output'},el('span',{},'Total'),tally,el('small',{},'pts'));
  stage.replaceChildren(labels,drawing,output);
  stage.hidden = !total;
  sync();
}
