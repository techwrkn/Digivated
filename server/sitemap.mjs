import { indexablePublicPagePaths } from '../src/data/public-pages.mjs';
import { brandAssets } from '../src/data/brand-assets.mjs';
import { resourceGroups } from '../src/data/link-resources.mjs';
import { isPublicProfile } from './profile-visibility.mjs';
import { resourceArticlesVisible } from '../src/data/resource-publication.mjs';
import { contentPublic, projectPublic } from './admin-store.mjs';
import { NEWS } from './news-store.mjs';
import { NEWS_CATEGORIES, newsStoryPath, validNewsId } from '../src/lib/news-story.mjs';
import { newsIsIndexable, presentHeadline } from '../src/lib/news-editorial.mjs';
import { assignSlugs, categoryPath, creatorPath } from '../src/lib/public-slug.mjs';
import { redisClient } from './submissions.mjs';

export const SITE_ORIGIN = 'https://digivated.com';
const SITEMAP_LIMIT = 50000;

// Public HTML that is not a private account, an auth form, or a redirected alias.
export const staticPublicPages = indexablePublicPagePaths;

const blockedPath = /^\/(?:admin|api|rankings|community(?=\/)|carousels|video-player|launch-template)(?:\/|$)|^\/(?:connect-x\.html|research\.html|dashboard|account|login|inbox|notifications|saved|emails|email-preferences)(?:\/|$)/;

const projectPath = /^\/projects\/(?:listing\/)?[a-z0-9][a-z0-9-]{0,149}$/;
const resourceSlug = /^[a-z0-9][a-z0-9-]{0,99}$/;
const creatorId = /^[a-f0-9-]{36}$/i;
const threadSlug = /^[a-z0-9][a-z0-9-]{0,99}$/;

export function sitemapLastmod(value, now = Date.now()) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const time = Date.parse(value);
  if (!Number.isFinite(time) || time > now + 86400000) return '';
  return new Date(time).toISOString().slice(0, 10);
}

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[character]));
}

export function absoluteLoc(path) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) return '';
  let url;
  try { url = new URL(path, SITE_ORIGIN); } catch { return ''; }
  if (url.origin !== SITE_ORIGIN || url.username || url.password || url.hash) return '';
  if (blockedPath.test(url.pathname)) return '';
  return url.href;
}

function isProjectUrl(url) {
  return projectPath.test(url.pathname) && url.pathname !== '/projects/listing' && !url.search;
}

function isCreatorUrl(url) {
  return /^\/creator\/[a-z0-9][a-z0-9-]{0,80}$/.test(url.pathname) && !url.search;
}

function isLiveResourceUrl(url) {
  return url.pathname === '/resources/read' && resourceSlug.test(url.searchParams.get('slug') || '') && [...url.searchParams.keys()].every(key => key === 'slug');
}

function remember(pages, path, lastmod) {
  const href = absoluteLoc(path);
  if (!href) return;
  const next = sitemapLastmod(lastmod);
  const previous = pages.get(href);
  if (previous === undefined) pages.set(href, next);
  else if (!previous && next) pages.set(href, next);
}

// News stories have their own server-rendered pages at /news/<headline>-<id>.
// Carousel lessons do not. /carousels/:slug permanently redirects to /resources/guides.
// Member-only article bodies stay out while resource publication is paused.
export function buildSitemapEntries({
  resources = [],
  projects = [],
  creators = [],
  liveResources = [],
  threads = [],
  newsStories = [],
  newsUpdatedAt = '',
  articlesVisible = resourceArticlesVisible,
  categories = [],
  wallListings = [],
  wallDays = [],
  directoryListings = [],
} = {}) {
  const pages = new Map();
  const guidesIndexable = articlesVisible || resources.some(resource => resource?.status === 'published' && resource.slug && !['guides', 'read'].includes(resource.slug));
  for (const path of staticPublicPages) {
    remember(pages, path, path === '/news' ? newsUpdatedAt : '');
  }
  if (guidesIndexable) remember(pages, '/resources/guides');
  for (const group of resourceGroups) remember(pages, `/tools/${group.slug}`);
  for (const name of categories) remember(pages, categoryPath(name));
  for (const resource of resources) {
    if (resource?.status !== 'published' || !resourceSlug.test(resource.slug || '') || ['guides', 'read'].includes(resource.slug)) continue;
    remember(pages, `/resources/${encodeURIComponent(resource.slug)}`, resource.date || resource.publishedDate || '');
  }
  for (const project of projects) {
    const href = absoluteLoc(project?.pageUrl || '');
    if (!href || !isProjectUrl(new URL(href))) continue;
    remember(pages, project.pageUrl, project.publishedAt || project.date || '');
  }
  for (const creator of creators) {
    const path = typeof creator?.path === 'string' && isCreatorUrl(new URL(creator.path, SITE_ORIGIN))
      ? creator.path
      : creatorId.test(creator?.id || '') && creator?.name ? creatorPath(creator) : '';
    if (path) remember(pages, path, creator.updatedAt || '');
  }
  for (const story of newsStories) {
    if (!validNewsId(story?.id) || typeof story.headline !== 'string' || !story.headline.trim() || !newsIsIndexable(story)) continue;
    remember(pages, newsStoryPath(story), story.correctedAt || story.updatedAt || story.publishedAt || '');
  }
  if (newsStories.length) for (const category of Object.keys(NEWS_CATEGORIES)) remember(pages, `/news?category=${category}`, newsUpdatedAt);
  for (const thread of threads) {
    if (!threadSlug.test(thread?.slug || '') || ['new', 'thread'].includes(thread.slug)) continue;
    remember(pages, `/threads/${thread.slug}`, thread.lastActivityAt || thread.updatedAt || thread.createdAt || '');
  }
  // The Floor: each live product page and each frozen daily leaderboard.
  const categoryCounts = new Map();
  const newest = wallListings.map(listing => sitemapLastmod(listing?.launched_at || listing?.created_at || '')).sort().at(-1);
  if (newest) remember(pages, '/products', newest);
  for (const listing of wallListings) {
    if (!threadSlug.test(listing?.slug || '')) continue;
    remember(pages, `/p/${listing.slug}`, listing.launched_at || listing.created_at || '');
    const category = ['ai', 'developer-tools', 'productivity', 'design', 'marketing', 'business', 'other'].includes(listing.category_slug) ? listing.category_slug : 'other';
    categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1);
  }
  const categoryPaths = { ai: '/categories/ai-tools', other: '/categories/other-products' };
  for (const [category, count] of categoryCounts) {
    if (count >= 5) remember(pages, categoryPaths[category] || `/categories/${category}`);
  }
  for (const day of wallDays) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day?.snapshot_date || '')) continue;
    if (Array.isArray(day.rankings) && day.rankings.length === 0) continue;
    remember(pages, `/daily/${day.snapshot_date}`, day.created_at || day.snapshot_date);
  }
  if (articlesVisible) {
    for (const resource of liveResources) {
      const href = absoluteLoc(resource?.url || '');
      if (!href || !isLiveResourceUrl(new URL(href))) continue;
      remember(pages, resource.url, resource.date || resource.publishedDate || '');
    }
  }
  for (const listing of directoryListings) {
    if (!threadSlug.test(listing?.slug || '')) continue;
    remember(pages, `/directories/owner/${listing.slug}`, listing.updatedAt || listing.createdAt || '');
  }
  return [...pages].map(([loc, lastmod]) => ({ loc, lastmod }));
}

const brandImage = ({ src, alt }) => [src, alt];
const brandImages = {
  '/': [brandImage(brandAssets.logo)],
  '/about': [brandImage(brandAssets.logo)],
  '/brand': Object.values(brandAssets).map(brandImage),
};

export function renderSitemap(entries) {
  if (entries.length > SITEMAP_LIMIT) throw new Error(`Sitemap has ${entries.length} URLs. Split it into a sitemap index before ${SITEMAP_LIMIT}.`);
  const body = entries.map(entry => {
    const loc = entry.loc.startsWith(`${SITE_ORIGIN}/`) || entry.loc === `${SITE_ORIGIN}/` ? entry.loc : absoluteLoc(entry.loc);
    if (!loc) return '';
    const lastmod = sitemapLastmod(entry.lastmod);
    const images = (brandImages[new URL(loc).pathname] || []).map(([src, title]) => `<image:image><image:loc>${escapeXml(SITE_ORIGIN + src)}</image:loc><image:title>${escapeXml(title)}</image:title></image:image>`).join('');
    return `<url><loc>${escapeXml(loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}${images}</url>`;
  }).filter(Boolean).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${body}</urlset>\n`;
}

export function splitSitemap(entries) {
  const core = [];
  const news = [];
  for (const entry of entries) {
    let path = '';
    try { path = new URL(entry.loc).pathname; } catch { path = ''; }
    if (/^\/news\/.+/.test(path)) news.push(entry);
    else core.push(entry);
  }
  return { core, news };
}

export function renderSitemapIndex(locs) {
  const body = locs.map(loc => `<sitemap><loc>${escapeXml(loc)}</loc></sitemap>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</sitemapindex>\n`;
}

async function zsetMembers(redis, key, limit) {
  const total = Number(await redis(['ZCARD', key])) || 0;
  const cap = Math.min(Math.max(total, 0), limit);
  const ids = [];
  for (let offset = 0; offset < cap; offset += 100) {
    const stop = Math.min(offset + 99, cap - 1);
    const page = await redis(['ZREVRANGE', key, String(offset), String(stop)]);
    const list = Array.isArray(page) ? page : page == null ? [] : [page];
    ids.push(...list.map(item => String(item)));
    if (!list.length) break;
  }
  return ids;
}

async function mget(redis, keys) {
  const values = [];
  for (let index = 0; index < keys.length; index += 100) {
    const chunk = keys.slice(index, index + 100);
    const result = await redis(['MGET', ...chunk]);
    const list = Array.isArray(result) ? result : chunk.length === 1 ? [result] : null;
    if (!list || list.length !== chunk.length) throw new Error('Unexpected storage response while building the sitemap.');
    values.push(...list);
  }
  return values;
}

export async function loadDynamicSitemapSources(env, redisFactory = redisClient) {
  const empty = { projects: [], creators: [], liveResources: [], newsUpdatedAt: '' };
  if (!env?.SUBMISSIONS_REDIS_REST_URL || !env?.SUBMISSIONS_REDIS_REST_TOKEN) return empty;
  const redis = redisFactory(env);
  const projectIds = await zsetMembers(redis, 'digivated:public:submissions', SITEMAP_LIMIT);
  const projectRaws = projectIds.length ? await mget(redis, projectIds.map(id => `digivated:submission:${id}`)) : [];
  const projectRecords = [];
  for (const raw of projectRaws) {
    if (typeof raw !== 'string') continue;
    try {
      const record = JSON.parse(raw);
      if (projectPublic(record)) projectRecords.push(record);
    } catch { /* A malformed record stays out of the public sitemap. */ }
  }
  const projectSlugs = assignSlugs(projectRecords.map(record => ({ id: record.id, name: record.name })));
  const projects = projectRecords.flatMap(record => {
    const item = projectPublic(record, projectSlugs);
    return item?.pageUrl ? [{ pageUrl: item.pageUrl, category: item.category || '', publishedAt: item.publishedAt || '', date: item.date || '' }] : [];
  });
  const creatorIds = await zsetMembers(redis, 'digivated:creator:public', SITEMAP_LIMIT);
  const creatorRaws = creatorIds.length ? await mget(redis, creatorIds.map(id => `digivated:creator:profile:${id}`)) : [];
  const creatorRecords = [];
  for (let index = 0; index < creatorIds.length; index += 1) {
    if (typeof creatorRaws[index] !== 'string') continue;
    try {
      const profile = JSON.parse(creatorRaws[index]);
      if (isPublicProfile(profile)) creatorRecords.push({ id: creatorIds[index], name: profile.name, updatedAt: profile.updatedAt || '' });
    } catch { /* Skip unreadable profiles. */ }
  }
  const creatorSlugs = assignSlugs(creatorRecords);
  const creators = creatorRecords.map(record => ({ ...record, path: creatorPath(record, creatorSlugs) }));
  let liveResources = [];
  if (resourceArticlesVisible) {
    const resourceIds = await zsetMembers(redis, 'digivated:public:resources', SITEMAP_LIMIT);
    const resourceRaws = resourceIds.length ? await mget(redis, resourceIds.map(id => `digivated:resource:${id}`)) : [];
    liveResources = resourceRaws.flatMap(raw => {
      if (typeof raw !== 'string') return [];
      try {
        const item = contentPublic('resource', JSON.parse(raw));
        return item?.url ? [{ url: item.url, date: item.date || '' }] : [];
      } catch { return []; }
    });
  }
  const storyIds = await zsetMembers(redis, `${NEWS}index:published`, SITEMAP_LIMIT);
  const storyRaws = storyIds.length ? await mget(redis, storyIds.map(id => `${NEWS}public:${id}`)) : [];
  let newsUpdatedAt = '';
  let newest = 0;
  const newsStories = [];
  for (const raw of storyRaws) {
    if (typeof raw !== 'string') continue;
    try {
      const record = JSON.parse(raw);
      // Use the headline readers see, so the sitemap URL matches the page's canonical URL.
      if (validNewsId(record?.id) && typeof record.headline === 'string') newsStories.push({ id: record.id, headline: presentHeadline(record) || record.headline, summary: record.summary, summaryMethod: record.summaryMethod, ownerEdited: record.ownerEdited === true, publishedAt: record.publishedAt || '', updatedAt: record.updatedAt || '' });
      for (const value of [record.updatedAt, record.publishedAt]) {
        const time = Date.parse(value);
        if (Number.isFinite(time) && time >= newest && time <= Date.now() + 86400000) {
          newest = time;
          newsUpdatedAt = value;
        }
      }
    } catch { /* Ignore a story that cannot contribute a date. */ }
  }
  // Published Threads discussions each have their own server-rendered page.
  const threads = [];
  try {
    const threadIds = await zsetMembers(redis, 'digivated:threads:all', SITEMAP_LIMIT);
    const threadRaws = threadIds.length ? await mget(redis, threadIds.map(id => `digivated:thread:${id}`)) : [];
    for (const raw of threadRaws) {
      if (typeof raw !== 'string') continue;
      try {
        const thread = JSON.parse(raw);
        if (thread?.status === 'published' && typeof thread.slug === 'string') threads.push({ slug: thread.slug, title: thread.title, lastActivityAt: thread.lastActivityAt || '', createdAt: thread.createdAt || '' });
      } catch { /* Skip unreadable threads. */ }
    }
  } catch { /* Threads stay out if their index can't be read; the rest of the sitemap still builds. */ }
  let directoryListings = [];
  try {
    const ids = await redis(['SMEMBERS', 'digivated:directory-listing:active']);
    const raws = Array.isArray(ids) && ids.length ? await mget(redis, ids.map(id => `digivated:directory-listing:${id}`)) : [];
    directoryListings = raws.flatMap(raw => {
      try { const l = JSON.parse(raw); return l?.status?.startsWith('active_') ? [{ slug: l.slug, updatedAt: l.updatedAt || '', createdAt: l.createdAt || '' }] : []; }
      catch { return []; }
    });
  } catch { /* Owner listings stay out if their index can't be read. */ }
  return { projects, creators, liveResources, newsUpdatedAt, threads, newsStories, directoryListings };
}

async function readPublicJson(fetcher, url) {
  const response = await fetcher(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000), redirect: 'error' });
  if (!response.ok) throw new Error('Public site data is unavailable.');
  return response.json();
}

// Preview deployments do not receive the production storage credentials.
// They read the same public project, creator, and news responses the live site already serves.
export async function loadPublishedSiteSources(fetcher, origin = SITE_ORIGIN) {
  const projects = [];
  let offset = 0;
  for (let page = 0; page < 500; page += 1) {
    const data = await readPublicJson(fetcher, `${origin}/api/projects?offset=${offset}`);
    for (const item of Array.isArray(data.items) ? data.items : []) {
      if (typeof item?.pageUrl === 'string') projects.push({ pageUrl: item.pageUrl, category: item.category || '', publishedAt: item.publishedAt || '', date: item.date || '' });
    }
    const next = Number(data.next);
    if (!Number.isInteger(next) || next <= offset) break;
    offset = next;
  }
  const foundCreators = [];
  let creatorUrl = `${origin}/api/creator-profile?action=discover`;
  for (let page = 0; page < 500; page += 1) {
    const discovered = await readPublicJson(fetcher, creatorUrl);
    const batch = (Array.isArray(discovered.creators) ? discovered.creators : [])
      .filter(item => creatorId.test(item?.id || '') && typeof item.name === 'string');
    foundCreators.push(...batch.map(item => ({ id: item.id, name: item.name })));
    const next = Number(discovered.next);
    if (!Number.isInteger(next) || next <= 0) break;
    creatorUrl = `${origin}/api/creator-profile?action=discover&offset=${next}`;
  }
  const creatorSlugs = assignSlugs(foundCreators);
  const creators = foundCreators.map(record => ({ ...record, path: creatorPath(record, creatorSlugs) }));
  let newsUpdatedAt = '';
  let newsStories = [];
  try {
    const seen = new Set();
    let cursor = '';
    for (let page = 0; page < 40; page += 1) {
      const news = await readPublicJson(fetcher, `${origin}/api/news${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`);
      const batch = [page === 0 ? news.featured : null, ...(Array.isArray(news.items) ? news.items : [])];
      for (const item of batch) {
        if (!validNewsId(item?.id) || typeof item.headline !== 'string' || seen.has(item.id)) continue;
        seen.add(item.id);
        newsStories.push(item);
      }
      const dates = batch.flatMap(item => [item?.publishedAt, item?.correctedAt, item?.updatedAt]);
      const latest = dates.filter(value => sitemapLastmod(value)).sort().at(-1) || '';
      if (latest > newsUpdatedAt) newsUpdatedAt = latest;
      if (!news.next || String(news.next) === cursor) break;
      cursor = String(news.next);
    }
  } catch { /* The news page stays listed when the briefing feed is unavailable. */ }
  return { projects, creators, liveResources: [], newsUpdatedAt, newsStories };
}

export async function collectSiteSources({ resources = [], env = process.env, redisFactory = redisClient, fetcher } = {}) {
  const dynamic = env?.SUBMISSIONS_REDIS_REST_URL && env?.SUBMISSIONS_REDIS_REST_TOKEN
    ? await loadDynamicSitemapSources(env, redisFactory)
    : fetcher ? await loadPublishedSiteSources(fetcher) : { projects: [], creators: [], liveResources: [], newsUpdatedAt: '' };
  // Directory projects and categories now forward to The Floor, which lists its own /p/ pages.
  return { resources, articlesVisible: resourceArticlesVisible, ...dynamic, projects: [], categories: [], ...await loadWallSitemapSources(env) };
}

export async function collectSitemapEntries(options) {
  return buildSitemapEntries(await collectSiteSources(options));
}

// Live Wall products and daily snapshots. A database problem leaves them out; the rest still builds.
export async function loadWallSitemapSources(env = process.env) {
  try {
    const { rows, v2db, v2dbConfig } = await import('./v2-store.mjs');
    if (!v2dbConfig(env)) return {};
    const db = v2db(env);
    const [wallListings, wallDays] = await Promise.all([
      rows(db.from('listings').select('slug,name,tagline,category_slug,launched_at,created_at').eq('status', 'active').order('total_points', { ascending: false }).limit(20000)),
      rows(db.from('daily_snapshots').select('snapshot_date,created_at,rankings').order('snapshot_date', { ascending: false }).limit(3650)),
    ]);
    return { wallListings, wallDays };
  } catch { return {}; }
}
