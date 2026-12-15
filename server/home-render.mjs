import { cardCredit } from '../src/lib/card-credit.mjs';
// Server-rendered first paint for the homepage launch board.
// home-board.js builds the rows in the browser, so crawlers that do not run JavaScript
// (GPTBot, ClaudeBot, PerplexityBot and most AI answer engines) saw only loading
// placeholders. This fills the same lists with the same markup before the page is sent;
// home-board.js then replaces them with its live render exactly as before.
import { homeLaunchGroups } from '../src/lib/home-launches.mjs';
import { fairOrder, launchBounds, launchTimestamp } from '../src/lib/launch-calendar.mjs';
import { boostVotes } from '../src/lib/feedback-score.mjs';
import { safeSearchHref } from '../src/lib/discovery-search.mjs';
import { thumbSrc } from '../src/lib/project-thumb.mjs';
import { projectMarks, isGoldListing, isHunted } from '../src/lib/project-marks.mjs';
import { lineIconMarkup } from '../src/lib/line-icons.mjs';
import { categoryPath } from '../src/lib/public-slug.mjs';
import { projectLinkAttrs, projectVisitHref } from '../src/lib/project-links.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LIMITS = { current: 10, previous: 5, archive: 5 };
const MEDAL_FREE = 4;
const SR_STYLE = 'position:absolute!important;width:1px!important;height:1px!important;margin:-1px!important;padding:0!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important';
const local = value => { const href = safeSearchHref(value); return href && href.startsWith('/') ? href : ''; };
const outbound = projectVisitHref;
const shortDate = value => new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const weekLabel = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const boardWeek = (stamp, now) => 'Week of ' + weekLabel.format(launchBounds('current', stamp).start).replace(`, ${new Date(now).getUTCFullYear()}`, '');
const scoreOf = p => Number.isFinite(Number(p.score)) && p.score !== null ? Number(p.score) : (Number(p.votes?.weekly) || 0) + boostVotes(p.boost);
const timeAgo = (value, now) => {
  const ms = now - value;
  if (!Number.isFinite(ms) || ms < 0) return '';
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return 'just now';
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return d < 14 ? `${d}d ago` : `${Math.floor(d / 7)}w ago`;
};
function excerpt(description) {
  const characters = Array.from(String(description || '').trim().replace(/\s+/g, ' '));
  if (characters.length <= 80) return characters.join('');
  const cut = characters.slice(0, 80).join('');
  const wordEnd = cut.lastIndexOf(' ');
  return (wordEnd > 54 ? cut.slice(0, wordEnd) : cut).trimEnd() + '…';
}
const MARK = {
  member: '<span class="dg-badge dg-badge-member" title="Digivated Pro">Pro</span>',
  starter: '<span class="dg-badge dg-badge-starter" title="Digivated Starter">Starter</span>',
  rising: '<span class="dg-badge dg-badge-boost">↗ Rising</span>',
  fresh: '<span class="dg-badge">New this week</span>',
  spot: '<span class="dg-badge">Spot</span>',
};
const VERIFIED = `<span class="dg-verified" title="Verified paid launch">${lineIconMarkup('check-seal', 18)}<span class="sr-only" style="${'position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important'}">Verified paid launch</span></span>`;
const domainOf = value => { try { return new URL(value).hostname.replace(/^www\./, ''); } catch { return ''; } };
export function byline(p) {
  const { name, href, photo } = cardCredit(p);
  if (!name) return '';
  const hunted = isHunted(p);
  const tag = href ? 'a' : 'span';
  const image = photo ? `<img src="${photo}" alt="" width="18" height="18" loading="lazy" decoding="async">` : '';
  return `<${tag}${href ? ` href="${href}"` : ''} class="dg-meta-by${hunted ? ' is-hunted' : ''}"><span class="mini-avatar" aria-hidden="true">${esc(name.slice(0, 1).toUpperCase())}${image}</span>${hunted ? 'Submitted by' : 'By'} ${esc(name)}</${tag}>`;
}

function logo(p, eager) {
  let tone = 0; for (const c of String(p.name || '?')) tone = (tone * 31 + c.codePointAt(0)) >>> 0;
  const initials = `<span class="dg-monogram" data-tone="${tone % 6}"${local(p.image) ? ' hidden' : ''}>${esc(String(p.name || '?').slice(0, 2).toUpperCase())}</span>`;
  const image = local(p.image) ? `<img alt="${esc(p.name)}" width="44" height="44" loading="${eager ? 'eager' : 'lazy'}" decoding="async" src="${esc(thumbSrc(local(p.image)))}">` : '';
  return `<span class="dg-logo dg-project-art" aria-hidden="true">${initials}${image}</span>`;
}

export function renderRow(p, key, { fair = false, now = Date.now(), eager = false } = {}) {
  const period = key === 'current' ? 'weekly' : 'all';
  const fresh = key === 'current' && (p.fresh || fair);
  const page = local(p.pageUrl) || '/discover';
  const name = esc(p.name);
  const votes = Number(p.votes?.[period]) || 0;
  const lift = key === 'current' && !fresh ? boostVotes(p.boost) : 0;
  const stamp = launchTimestamp(p);
  const gold = isGoldListing(p);
  const category = p.category || 'Project';
  const meta = [`<a class="dg-chip" href="${esc(categoryPath(category))}">${lineIconMarkup('tag', 12)}${esc(category)}</a>`];
  const domain = domainOf(p.url);
  if (domain) meta.push(`<span class="dg-meta-site">${lineIconMarkup('globe', 13)}${esc(domain)}</span>`);
  const by = byline(p);
  if (by) meta.push(by);
  const count = Number(p.comments) || 0;
  if (count) meta.push(`<a class="dg-meta-comments" href="${esc(page)}#feedback" aria-label="Discussion for ${name}, ${count} comment${count === 1 ? '' : 's'}">${lineIconMarkup('comment', 13)}${count}</a>`);
  if (key === 'archive' && Number.isFinite(stamp)) meta.push(`<span class="dg-meta-age">${esc(shortDate(stamp))}</span>`);
  else if (Number.isFinite(stamp) && timeAgo(stamp, now)) meta.push(`<span class="dg-meta-age">${esc(timeAgo(stamp, now))}</span>`);
  const visitUrl = outbound(p.url);
  const visit = visitUrl ? `<a class="dg-visit" href="${esc(visitUrl)}"${projectLinkAttrs()} data-visit-project="${esc(p.id)}" data-visit-name="${name}"${local(p.image) ? ` data-visit-image="${esc(local(p.image))}"` : ''} aria-label="Visit ${name} (opens in a new tab)" title="Visit ${domain ? esc(domain) : name}"><span class="dg-visit-label">Visit</span><span class="sr-only" style="${SR_STYLE}"> ${name}</span>${lineIconMarkup('external', 17, 'ic dg-visit-arrow')}</a>` : '';
  const voteLabel = fresh ? `Upvote ${name}. Counts are hidden during the first 24 hours` : `Upvote ${name}, ${votes} upvote${votes === 1 ? '' : 's'}${period === 'weekly' ? ' this week' : ''}`;
  const vote = `<button type="button" class="dg-vote${fresh ? ' is-hidden-count' : ''}" aria-pressed="false" aria-label="${voteLabel}">${lineIconMarkup('caret', 16, 'ic dg-vote-caret')}<strong>${fresh ? '·' : votes}</strong></button>`;
  const title = `<h3><a href="${esc(page)}">${name}</a>${gold ? VERIFIED : ''}${projectMarks(p).map(mark => MARK[mark] || '').join('')}${lift ? `<span class="dg-badge dg-badge-boost" title="+${lift} from ${esc(p.boost)} feedback points this week">⚡ Boosted</span>` : ''}</h3>`;
  return `<li class="dg-row dg-project-tile${gold ? ' is-gold' : ''}" data-launch-id="${esc(p.id)}" data-project data-project-name="${name}"><a class="dg-logo-link" href="${esc(page)}" tabindex="-1" aria-hidden="true">${logo(p, eager)}</a><div class="dg-main">${title}<p class="dg-tagline">${esc(excerpt(p.description))}</p><p class="dg-meta">${meta.join('')}</p></div><div class="dg-actions">${visit}${vote}</div></li>`;
}

// Same grouping and "Most recent" order as home-board.js before last week's podium arrives.
export function homeSections(projects, { fair = false, now = Date.now() } = {}) {
  const g = homeLaunchGroups(projects, now);
  const byTime = list => list.map((p, i) => [p, i]).sort((a, b) => (launchTimestamp(b[0]) - launchTimestamp(a[0])) || a[1] - b[1]).map(([p]) => p);
  const current = fair
    ? g.current.slice().sort((a, b) => fairOrder(a.id, now) - fairOrder(b.id, now))
    : byTime(g.current.map((p, i) => [p, i]).sort((a, b) => scoreOf(b[0]) - scoreOf(a[0]) || a[1] - b[1]).map(([p]) => p));
  return { current, previous: byTime(g.previous), archive: byTime(g.archive) };
}

function sectionBody(key, items, options) {
  const rows = [];
  let lastWeek = '';
  const perWeek = new Map();
  if (key === 'archive') for (const p of items) { const w = boardWeek(launchTimestamp(p), options.now); perWeek.set(w, (perWeek.get(w) || 0) + 1); }
  items.slice(0, LIMITS[key]).forEach((p, index) => {
    if (key === 'archive') {
      const week = boardWeek(launchTimestamp(p), options.now);
      if (week !== lastWeek) { const n = perWeek.get(week) || 0; rows.push(`<li class="board-date-divider"><span class="board-date-label">${esc(week)}</span><span class="board-date-count">${n} ${n === 1 ? 'launch' : 'launches'}</span></li>`); }
      lastWeek = week;
    }
    rows.push(renderRow(p, key, { ...options, eager: key === 'current' && index < MEDAL_FREE }));
  });
  if (!items.length) rows.push(key === 'current' ? '<li class="dg-row dg-row-empty"><a href="/launch">Submit a product for this week</a></li>' : '<li class="dg-row dg-row-empty">No launches here yet.</li>');
  return rows.join('');
}

function sectionNote(key, { fair, now }) {
  if (key === 'archive') return '';
  const bounds = launchBounds(key, now);
  const dates = `${shortDate(bounds.start)} – ${shortDate(bounds.end - 86_400_000)}`;
  return key === 'current' && fair ? `${dates} · launches rotate hourly. Upvote counts appear after the first 24 hours.` : dates;
}

// Replace only the loading placeholders inside each board section. Anything that does not
// match is left exactly as built, so a template change can never break the page.
export function renderHome(template, projects, { fair = false, now = Date.now() } = {}) {
  const sections = homeSections(projects, { fair, now });
  const options = { fair, now };
  const day = new Date(now);
  const label = day.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
  const iso = day.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  let html = template.replace(/<time datetime="[^"]*" data-stats-asof>[^<]*<\/time>/, () => `<time datetime="${iso}" data-stats-asof>${esc(label)}</time>`);
  for (const key of ['current', 'previous', 'archive']) {
    const items = sections[key];
    const count = key === 'archive' ? `${items.length} ${items.length === 1 ? 'project' : 'projects'}` : `${items.length} ${items.length === 1 ? 'launch' : 'launches'}`;
    const pattern = new RegExp(`(<section\\b[^>]*data-board-section="${key}"[^>]*>[\\s\\S]*?<span class="dg-list-count" data-section-count>)(</span>[\\s\\S]*?<p class="dg-list-note" data-section-note>)[^<]*(</p>\\s*<ul class="dg-list-rows dg-project-list" data-section-list>)[\\s\\S]*?(</ul>)`);
    html = html.replace(pattern, (match, head, mid, open, close) => `${head}${esc(count)}${mid}${esc(sectionNote(key, options))}${open}${sectionBody(key, items, options)}${close}`);
  }
  return html;
}
