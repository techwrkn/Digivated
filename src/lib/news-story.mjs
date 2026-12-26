// Shared by the News feed, the story page script and the server-rendered story page,
// so a story looks and links the same everywhere.
import { cardIconMarkup } from './card-icons.mjs';

export const NEWS_CATEGORIES = { 'ai-tech': 'AI & Tech', markets: 'Markets', security: 'Security', 'indie-building': 'Indie Building' };
export const NEWS_CATEGORY_ICONS = { 'ai-tech': 'cpu', markets: 'chart', security: 'shield', 'indie-building': 'layers' };
const ID = /^[a-f0-9]{24}$/;

export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

export function newsSlug(headline) {
  return String(headline || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/g, '');
}

export function newsStoryPath(story) {
  if (!ID.test(story?.id || '')) return '/news';
  const slug = newsSlug(story.headline);
  return `/news/${slug ? slug + '-' : ''}${story.id}`;
}

// /news/<headline-words>-<24 hex id>, or the bare id.
export function newsIdFromPath(pathname) {
  const match = /^\/news\/(?:[a-z0-9-]{0,100}-)?([a-f0-9]{24})\/?$/.exec(String(pathname || ''));
  return match ? match[1] : '';
}

export const validNewsId = id => ID.test(String(id || ''));

export function safeSourceUrl(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; } catch { return ''; }
}

const timeValue = value => { const n = Date.parse(value); return Number.isFinite(n) ? n : null; };

// A stable, timezone-free label for server HTML. The browser swaps in a local one.
export function absoluteTime(value) {
  const n = timeValue(value);
  return n === null ? '' : new Intl.DateTimeFormat('en-US', { month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit', timeZone:'UTC', timeZoneName:'short' }).format(n);
}

/** 40m, 11h, 3d: the time beside a story in the feed. */
export function shortTime(value, now = Date.now()) {
  const n = timeValue(value);
  if (n === null) return '';
  const minutes = Math.max(0, Math.round((now - n) / 60000));
  if (minutes < 60) return minutes < 1 ? 'Now' : `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}

export function relativeTime(value, now = Date.now()) {
  const n = timeValue(value);
  if (n === null) return '';
  const minutes = Math.max(0, Math.round((now - n) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? 'Yesterday' : `${days} days ago`;
  return new Intl.DateTimeFormat('en-US', { month:'short', day:'numeric', timeZone:'UTC' }).format(n);
}

const timeTag = (value, text) => {
  const n = timeValue(value);
  return n === null ? '' : `<time datetime="${new Date(n).toISOString()}" data-news-time>${escapeHtml(text)}</time>`;
};

const tickers = story => (Array.isArray(story?.tickers) ? story.tickers : [])
  .filter(t => /^[A-Z][A-Z0-9.-]{0,11}$/.test(t?.symbol || '') && /^[A-Z]+$/.test(t?.exchange || '')).slice(0, 8);

const readMinutes = story => Math.max(1, Math.round(String(story?.details || story?.summary || '').split(/\s+/).filter(Boolean).length / 200));

// Sentences, without breaking on "U.S." or "Inc." and the like.
const SENTENCE_BREAK = /(?<!\b(?:U\.S|U\.K|E\.U|Mr|Ms|Mrs|Dr|Inc|Corp|Co|Ltd|vs|St|Jr|Sr|No|Fig|approx|est))(?<=[.!?][”’)]?)\s+(?=[A-Z“‘$0-9])/;
export const newsSentences = text => String(text || '').split(SENTENCE_BREAK).map(part => part.trim()).filter(Boolean);

// Figures with a unit (36 percent, $10,000, 2.5 billion) are set in bold so the numbers stand out.
const FIGURE = /\$\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:billion|million|trillion|thousand|bn)\b)?|\b\d[\d,]*(?:\.\d+)?\s?(?:%|percent\b|percentage points?\b|billion\b|million\b|trillion\b|thousand\b|times\b)/gi;
export function highlightFigures(text) {
  const value = String(text || '');
  let html = '', last = 0;
  for (const match of value.matchAll(FIGURE)) {
    html += escapeHtml(value.slice(last, match.index)) + `<strong class="news-num">${escapeHtml(match[0])}</strong>`;
    last = match.index + match[0].length;
  }
  return html + escapeHtml(value.slice(last));
}

function storyCard(story) {
  return `<a class="news-read-card" href="${escapeHtml(newsStoryPath(story))}">`
    + `<span class="news-read-card-title">${escapeHtml(story.headline)}</span>`
    + `<span class="news-read-card-meta">${escapeHtml(story.sourceName || '')} <i>${escapeHtml(NEWS_CATEGORIES[story.category] || 'News')}</i></span></a>`;
}

// The full story page body. Every value is escaped, so the markup is safe as innerHTML.
export function newsArticleMarkup(story, related = []) {
  const category = NEWS_CATEGORIES[story.category] || 'News';
  const source = safeSourceUrl(story.sourceUrl);
  const sourceName = story.sourceName || (source ? new URL(source).hostname : 'the source');
  const chips = [`<a href="/news?category=${escapeHtml(story.category)}">${escapeHtml(category)}</a>`];
  if (story.classification === 'breaking') chips.push('<span class="is-breaking">Breaking</span>');
  if (story.sourceType === 'issuer-release') chips.push('<span>Company announcement</span>');
  for (const t of tickers(story)) chips.push(`<span>${escapeHtml(t.exchange)}: ${escapeHtml(t.symbol)}</span>`);
  const summary = String(story.summary || '').trim();
  const text = String(story.details || '').trim() || summary;
  const sentences = text.split(/\n{2,}/).length > 1 ? text.split(/\n{2,}/).map(p => p.trim()).filter(Boolean) : newsSentences(text);
  const lead = sentences.length ? `<div class="news-article-lead"><p>${highlightFigures(sentences[0])}</p></div>` : '';
  const rest = sentences.slice(1);
  const points = rest.length >= 2
    ? `<section class="news-keypoints" aria-labelledby="news-keypoints-title"><h2 id="news-keypoints-title">Key points</h2><ul>${rest.slice(0, 5).map((line, i) => `<li style="--i:${i}">${highlightFigures(line)}</li>`).join('')}</ul></section>`
    : rest.map(line => `<p>${highlightFigures(line)}</p>`).join('');
  const paragraphs = lead + points;
  const why = typeof story.whyItMatters === 'string' && story.whyItMatters.trim() ? `<div class="news-why" role="note"><span class="news-why-label">Why it matters</span><p>${escapeHtml(story.whyItMatters.trim())}</p></div>` : '';
  const also = (Array.isArray(story.alsoCoveredBy) ? story.alsoCoveredBy : []).flatMap(item => {
    const href = safeSourceUrl(item?.sourceUrl);
    return href ? [`<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.sourceName || 'Source')}</a>`] : [];
  });
  const alsoLine = also.length ? `<p class="news-also">Also covered by ${also.join(', ')}</p>` : '';
  const sourceButton = source
    ? `<a class="news-article-source wall-btn wall-primary" href="${escapeHtml(source)}" target="_blank" rel="noopener noreferrer"><span>Read the full story on ${escapeHtml(sourceName)}</span>${cardIconMarkup('external')}</a>`
    : '';
  const discussHref = /^[a-f0-9]{24}$/.test(story?.id || '') ? `/threads/new?news=${story.id}` : '';
  const discussButton = discussHref
    ? `<a class="news-article-discuss wall-btn" href="${escapeHtml(discussHref)}">Discuss it with other makers</a>`
    : '';
  const facts = [
    ['Source', escapeHtml(sourceName)],
    ['Published by source', timeTag(story.sourcePublishedAt, absoluteTime(story.sourcePublishedAt))],
    ['Added to Digivated', timeTag(story.publishedAt, absoluteTime(story.publishedAt))],
    ...(story.updatedAt && story.updatedAt !== story.publishedAt && story.updatedAt !== story.correctedAt
      ? [['Updated', timeTag(story.updatedAt, absoluteTime(story.updatedAt))]] : []),
    ...(story.correctedAt ? [['Corrected', timeTag(story.correctedAt, absoluteTime(story.correctedAt))]] : []),
  ].filter(([, value]) => value);
  const more = related.filter(item => item && item.id !== story.id && validNewsId(item.id)).slice(0, 4);
  return `<div class="news-progress" aria-hidden="true"><span data-news-progress></span></div>`
    + `<a class="talk-back" href="/news">${cardIconMarkup('arrow')}<span>News</span></a>`
    + `<article class="news-article">`
    + `<header class="news-article-head">`
    + `<p class="news-kicker">${chips.join('')}</p>`
    + `<h1 id="news-article-title">${escapeHtml(story.headline)}</h1>`
    + `<p class="news-article-byline"><strong>${escapeHtml(sourceName)}</strong> ${timeTag(story.sourcePublishedAt, relativeTime(story.sourcePublishedAt)).replace('data-news-time', 'data-news-relative')} <span>${readMinutes(story)} min read</span></p>`
    + `</header>`
    + (paragraphs ? `<div class="news-article-body">${paragraphs}${why}</div>` : `<div class="news-article-body"><p>This one is short on our side. The full report is on ${escapeHtml(sourceName)}.</p>${why}</div>`)
    + alsoLine
    + `<div class="news-article-actions">${sourceButton}${discussButton}<button type="button" class="news-article-share wall-btn" data-news-share><span>Copy link</span></button></div>`
    + `<dl class="news-article-facts">${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`
    + `<p class="news-article-note">This is a short excerpt from ${escapeHtml(sourceName)}, credited and linked. Read the original for the full story and any updates.</p>`
    + `</article>`
    + (more.length ? `<section class="news-article-more" aria-labelledby="news-more-title"><h2 id="news-more-title">Keep reading</h2><div class="news-read-grid">${more.map(storyCard).join('')}</div></section>` : '');
}

export function newsMissingMarkup(status = 404) {
  const title = status === 503 ? 'News is taking a breather' : 'This story is no longer here';
  const copy = status === 503 ? 'We could not load this story right now. Give it a minute and try again.' : 'It may have been removed or the link is wrong. The latest stories are one click away.';
  return `<div class="news-article-missing"><h1 id="news-article-title">${title}</h1><p>${copy}</p><a class="news-article-source wall-btn wall-primary" href="/news"><span>Go to News</span>${cardIconMarkup('arrow')}</a></div>`;
}
