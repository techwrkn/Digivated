// Right rail: last week's top three and the latest headlines. Everything is optional:
// a block stays hidden until it has something real to show.
import { homeLaunchGroups } from '../lib/home-launches.mjs';
import { newsStoryPath, validNewsId } from '../lib/news-story.mjs';
import { safeSearchHref } from '../lib/discovery-search.mjs';
import { projectLogo } from './project-logo.js';
import { lineIconMarkup } from '../lib/line-icons.mjs';

const rail = document.querySelector('.rail');
const el = (tag, text, className) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (className) node.className = className; return node; };
const local = value => { const href = safeSearchHref(value); return href && href.startsWith('/') ? href : ''; };
const shown = () => rail && getComputedStyle(rail).display !== 'none';
const getJSON = async url => { const r = await fetch(url, { priority: 'low', signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(); return r.json(); };
const place = ['1st', '2nd', '3rd'];

async function podium() {
  const block = rail.querySelector('[data-rail-podium]');
  if (!block) return;
  let top = [];
  try {
    const data = await getJSON('/api/launches?view=podium');
    top = (data?.week?.podium || []).slice().sort((a, b) => a.rank - b.rank).slice(0, 3)
      .map(p => ({ ...p, votes: Number(p.upvotes ?? p.score) || 0 }));
  } catch { /* fall back to the board */ }
  if (top.length < 3) {
    try {
      const data = await getJSON('/api/projects?ranking=1');
      const previous = homeLaunchGroups(data.items || []).previous;
      if (previous.length) top = previous.slice(0, 3).map(p => ({ ...p, votes: Number(p.votes?.all) || 0 }));
    } catch { /* leave hidden */ }
  }
  top = top.filter(p => p?.name && local(p.pageUrl));
  if (!top.length) return;
  const list = block.querySelector('[data-rail-podium-list]');
  const [first, ...rest] = top;
  const king = el('a', null, 'podium-king'); king.href = local(first.pageUrl);
  const kingHead = el('span', null, 'podium-king-head');
  kingHead.innerHTML = `<span class="podium-tag">${lineIconMarkup('crown', 12)}Winner of the week</span>`;
  const kingBody = el('span', null, 'podium-king-body');
  const copy = el('span', null, 'podium-copy');
  copy.append(el('strong', first.name), el('small', String(first.description || first.category || '').slice(0, 70)));
  kingBody.append(projectLogo(first, 'podium-logo'), copy);
  const votes = el('span', null, 'podium-votes'); votes.innerHTML = `${lineIconMarkup('caret', 12)}<b>${first.votes}</b>`;
  const foot = el('span', null, 'podium-foot'); foot.append(el('span', 'Most upvoted'), votes);
  king.append(kingHead, kingBody, foot);
  const pair = el('div', null, 'podium-pair');
  rest.forEach((p, i) => {
    const card = el('a', null, `podium-card is-${i + 2}`); card.href = local(p.pageUrl);
    const rank = el('span', String(i + 2), 'podium-rank');
    const v = el('span', null, 'podium-mini-votes'); v.innerHTML = `${lineIconMarkup('caret', 11)}<b>${p.votes}</b>`;
    card.append(rank, projectLogo(p, 'podium-logo'), el('strong', p.name), el('small', `${place[i + 1]} place`), v);
    pair.append(card);
  });
  list.replaceChildren(king, ...(rest.length ? [pair] : []));
  block.hidden = false;
}

async function news() {
  const block = rail.querySelector('[data-rail-news]');
  if (!block) return;
  try {
    const { items } = await getJSON('/api/news?view=brief');
    const stories = (Array.isArray(items) ? items : []).filter(s => typeof s?.headline === 'string' && s.headline.trim() && validNewsId(s.id)).slice(0, 4);
    if (!stories.length) return;
    block.querySelector('[data-rail-news-list]').replaceChildren(...stories.map(story => {
      const li = el('li'); const a = el('a', story.headline); a.href = newsStoryPath(story); li.append(a); return li;
    }));
    block.hidden = false;
  } catch { /* stays hidden */ }
}

if (rail) {
  let started = false;
  const start = () => { if (started || !shown()) return; started = true; podium(); news(); };
  if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 2500 }); else setTimeout(start, 600);
  matchMedia('(min-width: 1280px)').addEventListener?.('change', start);
}
