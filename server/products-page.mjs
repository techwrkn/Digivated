import { readFile } from 'node:fs/promises';
import { escapeHtml, newsStoryPath } from '../src/lib/news-story.mjs';
import { siteSchema } from '../src/lib/site-schema.mjs';
import { socialProfiles } from '../src/data/site-navigation.mjs';
import { productAnswers } from '../src/data/public-answers.mjs';
import resources from '../src/data/resources.json' with { type: 'json' };
import { categoryAliases, categoryDestination } from './category-links.mjs';
import { UNLISTED_FROM_PEOPLE } from './creator-profile.mjs';
import { categoryKey, categoryLabels, floorCategories, floorCategoryPath } from './floor-categories.mjs';
import { setHead, trimText } from './page-head.mjs';
import { browseCategory, categoryIncludes } from './browse-categories.mjs';
import { renderCategoryDirectory } from './category-directory.mjs';
import { loadProducts } from './products-data.mjs';
import { buildSitemapEntries, collectSiteSources } from './sitemap.mjs';
import { SLUG } from './v2-store.mjs';

const origin = 'https://digivated.com';
const validListing = item => item && typeof item.slug === 'string' && item.slug.length <= 80 && SLUG.test(item.slug) && item.name;
export const PAGE_SIZE = 24;
export const PRODUCTS_TITLE = 'Indie product and AI startup directory';
const sorts = [['newest', 'Newest'], ['upvotes', 'Most upvoted'], ['points', 'Most points'], ['name', 'Name, A to Z']];
const loadTemplate = () => readFile(new URL('./generated/products.html', import.meta.url), 'utf8');

const count = value => new Intl.NumberFormat('en-US').format(value);
const many = (value, one, more = one + 's') => `${count(value)} ${value === 1 ? one : more}`;
const time = value => Date.parse(value || '') || 0;
const born = item => time(item.launched_at || item.created_at);
const words = value => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const webUrl = value => {
  try { const url = new URL(value, origin); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; } catch { return ''; }
};
const shortDate = value => new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** What an address asks for. Anything unexpected falls back to the plain list. */
export function productQuery(params = new URLSearchParams()) {
  const q = String(params.get('q') || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const asked = sorts.some(([key]) => key === params.get('sort')) ? params.get('sort') : '';
  const page = /^[1-9]\d{0,3}$/.test(params.get('page') || '') ? Number(params.get('page')) : 1;
  // A search leads with the closest names until the visitor picks an order.
  return { q, sort: asked && !(asked === 'newest' && !q) ? asked : q ? 'match' : 'newest', page };
}

function address(path, { q = '', sort = 'newest', page = 1 } = {}) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (sort !== (q ? 'match' : 'newest')) params.set('sort', sort);
  if (page > 1) params.set('page', page);
  return path + (params.size ? '?' + params : '');
}

const text = item => words([item.name, item.tagline, categoryLabels[categoryKey(item.category_slug)], webUrl(item.url).replace(/^https?:\/\/(?:www\.)?([^/]+).*/, '$1')].join(' '));
function search(items, q) {
  const terms = words(q).split(' ').filter(Boolean);
  return terms.length ? items.filter(item => { const all = text(item); return terms.every(term => all.includes(term)); }) : items;
}

const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
const byPoints = (a, b) => (b.total_points || 0) - (a.total_points || 0) || time(a.created_at) - time(b.created_at);
const byNew = (a, b) => born(b) - born(a) || byPoints(a, b) || byName(a, b);
function order(items, sort, q) {
  const near = item => { const name = words(item.name), wanted = words(q); return name.startsWith(wanted) ? 0 : name.includes(wanted) ? 1 : 2; };
  const compare = { newest: byNew, points: byPoints, name: byName, upvotes: (a, b) => (b.upvotes || 0) - (a.upvotes || 0) || byPoints(a, b), match: (a, b) => near(a) - near(b) || byNew(a, b) }[sort];
  return [...items].sort(compare);
}

const glass = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4 4"/></svg>';
const tick = '<span class="wall-verified" title="Verified site badge"><svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="m5.3 8.2 1.8 1.8 3.6-3.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="sr-only">Verified site badge</span></span>';
const out = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11 11.2 4.8M6 4.5h5.5V10"/></svg>';
const caret = '<span class="wall-up-arrow"><svg viewBox="0 0 16 16" aria-hidden="true"><path class="wall-up-stem" pathLength="1" d="M8 13.5V3"/><path class="wall-up-head" d="M3.5 7.5 8 3l4.5 4.5"/></svg></span>';

// The year is only worth saying when it isn't this one.
const cardDate = (value, now) => shortDate(value).replace(`, ${new Date(now).getUTCFullYear()}`, '');

function card(item, index, sort, now) {
  const name = escapeHtml(item.name), page = `/p/${escapeHtml(item.slug)}`;
  const logo = item.logo_url && webUrl(item.logo_url), site = webUrl(item.url);
  const letter = escapeHtml((item.name.trim()[0] || '?').toUpperCase());
  const direct = item.is_dofollow && site;
  const votes = Number(item.upvotes) || 0;
  const when = item.launched_at || item.created_at;
  // One fact beside the category, and it is the one the list is ordered by.
  const fact = sort === 'points' ? `<span>${many(item.total_points || 0, 'point')}</span>`
    : born(item) ? `<time datetime="${new Date(when).toISOString().slice(0, 10)}">${cardDate(when, now)}</time>` : '';
  return `<li class="product-card" data-slug="${escapeHtml(item.slug)}">`
    + `<span class="wall-icon" aria-hidden="true" data-letter="${letter}">${logo ? `<img src="${escapeHtml(logo)}" alt="" width="56" height="56" decoding="async" referrerpolicy="no-referrer"${index > 5 ? ' loading="lazy"' : ''}>` : letter}</span>`
    + `<div class="product-words"><h3><a href="${page}">${name}</a>${item.badge_active ? tick : ''}</h3>${item.tagline ? `<p class="wall-tagline">${escapeHtml(item.tagline)}</p>` : ''}</div>`
    + `<span class="product-vote" data-upvote="${escapeHtml(item.id)}" data-votes="${votes}" data-name="${name}"><a class="wall-up" href="${page}" aria-label="${many(votes, 'upvote')} for ${name}">${caret}<span class="wall-up-count">${count(votes)}</span></a></span>`
    + `<p class="product-foot"><a href="${floorCategoryPath(item.category_slug)}">${escapeHtml(categoryLabels[categoryKey(item.category_slug)])}</a>${fact}`
    + `<a class="product-visit" href="${direct ? escapeHtml(site) : `/api/ref/${escapeHtml(item.slug)}`}" target="_blank" rel="${direct ? 'noopener' : 'nofollow noopener'}" aria-label="Visit ${name}"${direct ? ' data-direct' : ''}>Visit site${out}</a></p></li>`;
}

function view(all, { key, q, sort, page }, shown, found, now) {
  const path = key ? `/categories/${key}` : '/products';
  const category = browseCategory(key);
  const inEach = new Map();
  for (const item of found) inEach.set(categoryKey(item.category_slug), (inEach.get(categoryKey(item.category_slug)) || 0) + 1);
  const total = category ? found.filter(item => categoryIncludes(category, item)).length : found.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const word = (href, label, amount, on) => `<a href="${escapeHtml(address(href, { q, sort }))}"${on ? ' aria-current="page"' : ''}>${escapeHtml(label)} <small>${count(amount)}</small></a>`;
  const topics = ['<a href="/categories">Browse categories</a>', word('/products', 'All', found.length, !key),
    ...(category?.products ? [word(path, category.label, total, true)] : []),
    ...Object.entries(floorCategories).filter(([name, { slug: one }]) => name === key || all.some(item => categoryKey(item.category_slug) === one))
      .map(([name, { slug: one, label }]) => word(`/categories/${name}`, label, inEach.get(one) || 0, name === key))].join('');
  const said = q ? `${many(total, 'result')} for “${escapeHtml(q)}”` : many(total, 'product');
  const last = shown.length ? (page - 1) * PAGE_SIZE + shown.length : 0;
  const first = shown.length ? last - shown.length + 1 : 0;
  const choices = [...(q ? [['match', 'Best match']] : []), ...sorts].map(([value, label]) => `<option value="${value}"${value === sort ? ' selected' : ''}>${label}</option>`).join('');
  const nothing = q
    ? `<h3>Nothing here matches “${escapeHtml(q)}”</h3><p>Try a shorter word${key && found.length ? `, or <a href="${escapeHtml(address('/products', { q }))}">search every category</a>` : ''}. You can also <a href="${path}">clear the search</a>.</p>`
    : page > 1 ? `<h3>That page is empty</h3><p><a href="${path}">Go back to the first page</a>.</p>`
      : '<h3>Nothing live here yet</h3><p>The first product could be yours. <a href="/submit">Submit a product</a>.</p>';
  const more = page < pages && shown.length ? `<a class="wall-btn" href="${escapeHtml(address(path, { q, sort, page: page + 1 }))}" rel="next" data-more>Show more products</a>` : '';
  // Every page is one step away, for a visitor and for a crawler.
  const numbers = pages > 1 && shown.length ? `<ol>${Array.from({ length: pages }, (_, index) => index + 1).map(number =>
    `<li><a href="${escapeHtml(address(path, { q, sort, page: number }))}" aria-label="Page ${number}"${number === page ? ' aria-current="page"' : ''}>${number}</a></li>`).join('')}</ol>` : '';
  return `<form class="product-search" id="product-search" role="search" action="${path}" data-product-search>${glass}`
    + `<label class="sr-only" for="product-q">Search products</label><input type="search" id="product-q" name="q" value="${escapeHtml(q)}" placeholder="Search products" maxlength="80" autocomplete="off" enterkeyhint="search">`
    + `<a class="product-clear" href="${escapeHtml(address(path, { sort: sort === 'match' ? 'newest' : sort }))}" data-product-clear${q ? '' : ' hidden'}>Clear</a><button class="sr-only" type="submit">Search</button></form>`
    + `<nav class="wall-categories product-topics" aria-label="Product categories">${topics}</nav>`
    + `<div class="product-bar"><p data-product-count role="status">${said}</p><label class="product-sort"><span>Sort by</span><select name="sort" form="product-search" data-product-sort data-native-touch-picker>${choices}</select></label></div>`
    + `<section class="product-results" data-product-results aria-label="Products"><h2 class="sr-only">Products</h2>`
    + (shown.length ? `<ul class="product-grid">${shown.map((item, index) => card(item, index, sort, now)).join('')}</ul>` : `<div class="product-none">${nothing}</div>`)
    + `<nav class="product-more" aria-label="More products"${numbers ? '' : ' hidden'}><p data-first="${first}" data-last="${last}" data-total="${total}">Showing ${page > 1 ? `${count(first)} to ` : ''}${count(last)} of ${count(total)}</p>${more}${numbers}</nav></section>`;
}

const longDate = value => new Date(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const listed = parts => parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

/** The list in a few plain sentences, for someone deciding where to look and for anything that quotes the page. */
function renderFacts(inside, category, now) {
  if (!inside.length) return '';
  const link = item => `<a href="/p/${escapeHtml(item.slug)}">${escapeHtml(item.name)}</a>`;
  const noun = amount => category ? category.noun.replace(/s$/, amount === 1 ? '' : 's') : amount === 1 ? 'product' : 'products';
  const groups = category ? [] : Object.values(floorCategories)
    .map(({ slug, noun: name }) => [inside.filter(item => categoryKey(item.category_slug) === slug).length, name, slug])
    .filter(([amount]) => amount).sort((a, b) => (a[2] === 'other') - (b[2] === 'other') || b[0] - a[0])
    .map(([amount, name]) => `${count(amount)} ${escapeHtml(amount === 1 ? name.replace(/s$/, '') : name)}`);
  // A lead is only worth naming when one product holds it alone.
  const lead = (key, unit) => {
    const [first, second] = [...inside].sort((a, b) => (b[key] || 0) - (a[key] || 0));
    return inside.length > 1 && first[key] > (second[key] || 0) ? `${link(first)} has the most ${unit}s (${count(first[key])})` : '';
  };
  const leads = [lead('upvotes', 'upvote'), lead('total_points', 'point')].filter(Boolean);
  const newest = order(inside, 'newest').slice(0, 3).map(link);
  return `<section class="product-facts" aria-labelledby="right-now"><h2 id="right-now">${category ? `${escapeHtml(category.noun[0].toUpperCase() + category.noun.slice(1))} on Digivated right now` : 'On Digivated right now'}</h2>`
    + `<p>As of ${longDate(now)}, ${count(inside.length)} ${escapeHtml(noun(inside.length))} by independent makers ${inside.length === 1 ? 'is' : 'are'} live${groups.length > 1 ? `: ${listed(groups)}` : ''}. `
    + `${newest.length > 1 ? `The newest are ${listed(newest)}. ` : ''}${leads.length ? `${leads.join(', and ')}. ` : ''}`
    + `Points come from upvotes, referral visits and reviews, or can be bought at $0.10 each. See <a href="/how-the-floor-works">how The Floor works</a>.</p></section>`;
}

// Everything else worth finding, folded away under the list. It uses the same checks and
// addresses as the XML sitemap, so each maker, day, discussion and story keeps a plain link.
export function renderElsewhere(sources) {
  const allowed = new Set(buildSitemapEntries(sources).map(({ loc }) => loc));
  const visited = new Set();
  const groups = [
    ['Makers', (sources.creators || []).filter(maker => !UNLISTED_FROM_PEOPLE.has(maker.id)).map(maker => [maker.path, maker.name]).sort((a, b) => String(a[1]).localeCompare(String(b[1])))],
    ['Daily rankings', (sources.wallDays || []).map(day => [`/daily/${day.snapshot_date}`, time(day.snapshot_date) ? shortDate(day.snapshot_date) : ''])],
    ['Discussions', (sources.threads || []).map(thread => [`/threads/${thread.slug}`, thread.title || String(thread.slug).replaceAll('-', ' ')])],
    ['News', (sources.newsStories || []).map(story => [newsStoryPath(story), story.headline])],
  ].map(([label, items]) => {
    const links = items.filter(([path, name]) => name && allowed.has(origin + path) && !visited.has(path) && visited.add(path))
      .map(([path, name]) => `<li><a href="${escapeHtml(path)}">${escapeHtml(name)}</a></li>`).join('');
    return links && `<details class="answer"><summary>${label}</summary><div><ul>${links}</ul></div></details>`;
  }).join('');
  return groups && `<section class="product-elsewhere" aria-labelledby="elsewhere"><h2 id="elsewhere">More on Digivated</h2>${groups}</section>`;
}

const fill = (html, name, body) => html.replace(new RegExp(`(<(div|span)\\b[^>]*data-${name}[^>]*>)[\\s\\S]*?(</\\2>)`), (_, open, _tag, close) => open + body + close);
const withoutAnswers = html => html.replace(/<section\b[^>]*data-products-answers[\s\S]*?<\/section>/, '');

/** The product list, whole or one category of it. Returns null for a category that does not exist. */
export function renderProducts(html, { key = '', listings = [], query = productQuery(), elsewhere = '', now = Date.now() } = {}) {
  if (key && !browseCategory(key)) return null;
  const { q, sort, page } = query;
  const category = browseCategory(key);
  const all = listings.filter(validListing);
  const inside = category ? all.filter(item => categoryIncludes(category, item)) : all;
  const found = search(all, q);
  const ordered = order(category ? found.filter(item => categoryIncludes(category, item)) : found, sort, q);
  const shown = ordered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const front = !key && !q && page === 1;

  const path = key ? `/categories/${key}` : '/products';
  // Orders of the same list share one address in search. Each further page is its own.
  const canonical = origin + address(path, { page: q || !shown.length ? 1 : page });
  const heading = category?.products ? category.label : category ? `${category.noun[0].toUpperCase() + category.noun.slice(1)} launched by indie makers` : 'Products';
  const title = trimText((category ? heading : PRODUCTS_TITLE) + (page > 1 ? `, page ${page}` : ''), 70);
  const noun = amount => category ? many(amount, category.noun.replace(/s$/, ''), category.noun) : many(amount, 'app, AI tool or side project', 'apps, AI tools and side projects');
  const names = order(inside, 'newest').slice(0, 3).map(item => item.name).join(', ');
  const description = trimText(!inside.length ? `No ${category?.noun || 'products'} are live on Digivated yet. Browse every indie product instead.`
    : category ? `Browse ${noun(inside.length)} by independent makers on Digivated. Search, sort by upvotes and visit each one. New here: ${names}.`
      : `Browse ${noun(inside.length)} by independent makers. Search, filter by category and sort by newest or most upvoted.`, 160);
  const today = new Date(now).toISOString().slice(0, 10);
  const fresh = inside.filter(item => new Date(born(item)).toISOString().slice(0, 10) === today).length;
  const newest = Math.max(0, ...inside.map(born));
  const live = category ? `${noun(inside.length)} by independent makers, live on Digivated.` : `Explore apps, AI tools and side projects from independent makers.`;

  const schema = siteSchema({ path, title, description, canonicalUrl: canonical, pageType: 'CollectionPage', breadcrumb: category ? category.label : 'Products', showBreadcrumb: true, faq: front ? productAnswers : [], socialProfiles });
  const collection = schema['@graph'].find(node => node['@type'] === 'CollectionPage');
  if (newest) collection.dateModified = new Date(newest).toISOString();
  if (shown.length) {
    collection.mainEntity = { '@id': `${canonical}#list` };
    schema['@graph'].push({
      '@type': 'ItemList', '@id': `${canonical}#list`, name: heading, numberOfItems: ordered.length,
      itemListElement: shown.map((item, index) => ({
        '@type': 'ListItem', position: (page - 1) * PAGE_SIZE + index + 1, name: item.name, url: `${origin}/p/${item.slug}`,
        ...(item.tagline ? { description: item.tagline } : {}), ...(item.logo_url && webUrl(item.logo_url) ? { image: webUrl(item.logo_url) } : {}),
      })),
    });
  }

  let body = setHead(html, {
    title: `${title} | Digivated`, description, canonical, schema,
    // Searches stay out of the index, and so does a category too small to answer one on its own.
    indexable: !q && shown.length > 0 && (!category || inside.length >= 5),
  }).replace(/(<h1\b[^>]*>)[^<]*(<\/h1>)/, (_, open, close) => open + escapeHtml(heading) + close);
  body = fill(body, 'products-intro', live + (fresh ? ` ${count(fresh)} launched today.` : ''));
  body = fill(body, 'products-view', view(all, { key, q, sort, page }, shown, found, now));
  body = fill(body, 'products-facts', !q && page === 1 ? renderFacts(inside, category, now) : '');
  body = fill(body, 'products-elsewhere', front ? elsewhere : '');
  return front ? body : withoutAnswers(body);
}

export const renderCategoryPage = (html, key, listings = [], query = productQuery()) => renderProducts(html, {
  key, query, listings: Object.hasOwn(floorCategories, key) ? listings.map(item => ({ ...item, category_slug: item.category_slug || floorCategories[key].slug })) : [],
});

export function makeProductsHandler(deps = {}) {
  return async (req, res) => {
    const env = deps.env || process.env;
    const send = (status, body, cache = 'no-store') => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', cache);
      if (status !== 200) res.setHeader('X-Robots-Tag', 'noindex, follow');
      res.end(req.method === 'HEAD' ? '' : body);
    };
    const move = destination => {
      res.statusCode = 301;
      res.setHeader('Location', destination);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.end();
    };
    if (!['GET', 'HEAD'].includes(req.method)) { res.setHeader('Allow', 'GET, HEAD'); return send(405, ''); }
    const url = new URL(req.url, origin);
    if (/^\/categories\/?$/.test(url.pathname)) {
      const template = deps.categoryDirectoryTemplate ?? await readFile(new URL('./generated/categories.html', import.meta.url), 'utf8');
      const fetcher = deps.fetcher ?? (env.VERCEL_ENV === 'preview' ? fetch : undefined);
      const listings = await loadProducts({ env, db: deps.db, fetcher, includeVotes: false }).catch(() => null);
      return send(200, renderCategoryDirectory(template, listings?.filter(validListing)),
        listings ? 'public, max-age=0, s-maxage=120, stale-while-revalidate=600' : 'no-store');
    }
    const asked = /^\/categories\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? (url.pathname === '/api/wall-page' ? url.searchParams.get('category') : '');
    if (!asked) {
      // Old directory links named their category in the query.
      url.searchParams.delete('route'); // Added by the function's own file name, never by a visitor.
      const destination = categoryDestination(url.searchParams);
      if (destination) return move(destination);
    }
    if (Object.hasOwn(categoryAliases, asked)) return move(`/categories/${categoryAliases[asked]}`);

    const template = deps.template ?? await loadTemplate();
    const query = productQuery(url.searchParams);
    if (asked && !browseCategory(asked)) {
      const lost = setHead(template, { title: 'Category not found | Digivated', description: 'This category is not on Digivated.', canonical: `${origin}/products`, indexable: false })
        .replace(/(<h1\b[^>]*>)[^<]*(<\/h1>)/, '$1Category not found$2');
      return send(404, withoutAnswers(fill(fill(fill(lost, 'products-intro', 'That category isn’t one of ours.'), 'products-view', '<p><a class="wall-btn" href="/products">See all products</a></p>'), 'products-elsewhere', '')));
    }
    const fetcher = deps.fetcher ?? (env.VERCEL_ENV === 'preview' ? fetch : undefined);
    let listings = null;
    const front = !asked && !query.q && query.page === 1;
    const [products, sources] = await Promise.allSettled([
      loadProducts({ env, db: deps.db, fetcher }),
      front ? (deps.sources ?? (() => collectSiteSources({ resources, env, fetcher })))() : null,
    ]);
    if (products.status === 'fulfilled') listings = products.value;
    else console.error(JSON.stringify({ event: 'products_failed', message: products.reason?.message || 'Products failed.' }));
    // Without the list the page says so. The error status keeps an empty page out of search.
    if (!listings) return send(503, withoutAnswers(template));
    let elsewhere = '';
    try { if (sources.value) elsewhere = renderElsewhere(sources.value); } catch { /* The list matters more than the links under it. */ }
    const body = renderProducts(template, { key: asked, listings, query, elsewhere });
    const empty = query.page > 1 && !body.includes('class="product-card"');
    return empty ? send(404, body) : send(200, body, 'public, max-age=0, s-maxage=120, stale-while-revalidate=600');
  };
}
