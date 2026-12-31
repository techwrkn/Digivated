import { loadProducts } from './products-data.mjs';
import { cleanListingText, overview } from '../src/lib/product-overview.mjs';
import { readFile } from 'node:fs/promises';
import { escapeHtml } from '../src/lib/news-story.mjs';
import { siteSchema } from '../src/lib/site-schema.mjs';
import { socialProfiles } from '../src/data/site-navigation.mjs';
import { SLUG, rows, v2db, v2dbConfig } from './v2-store.mjs';
import { isPublicProfile } from './profile-visibility.mjs';
import { creatorPath } from '../src/lib/public-slug.mjs';
import { loadCreatorSlugMap } from './slug-index.mjs';
import { redisClient } from './submissions.mjs';
import { EXAMPLE } from './mcp/limits.mjs';
import { fillDescription, setHead, trimText } from './page-head.mjs';
import { productNode } from './product-schema.mjs';
import { priceLabel } from '../src/lib/listing-price.mjs';
import { categoryKey, categoryLabels } from './floor-categories.mjs';
import { categoryIncludes, primaryBrowseCategory } from './browse-categories.mjs';
import { makeProductsHandler, renderCategoryPage } from './products-page.mjs';

export { renderCategoryPage, trimText };

const origin = 'https://digivated.com';
// Literal paths so Vercel's file tracing bundles both templates with the function.
const loaders = {
  product: () => readFile(new URL('./generated/wall-product.html', import.meta.url), 'utf8'),
  archive: () => readFile(new URL('./generated/wall-archive.html', import.meta.url), 'utf8'),
};

const validDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date || '') && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
const validSlug = slug => typeof slug === 'string' && slug.length <= 80 && SLUG.test(slug);

export function wallTarget(pathname) {
  const product = /^\/p\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (product) return { kind: 'product', key: decodeURIComponent(product) };
  const day = /^\/daily\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (day) return { kind: 'archive', key: day };
  const category = /^\/categories\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (category) return { kind: 'category', key: decodeURIComponent(category) };
  return null;
}

const productLink = item => item && validSlug(item.slug) && item.name ? `<a href="/p/${escapeHtml(item.slug)}">${escapeHtml(item.name)}</a>` : '';

export function renderProductPage(html, product, related = {}) {
  if (!product) return setHead(html, { title: 'Product not found | Digivated', description: 'This product is not on The Floor.', canonical: `${origin}/`, indexable: false })
    .replace(/(<p\b[^>]*data-product-status[^>]*>)[^<]*(<\/p>)/, (_, open, close) => `${open}This product isn’t on The Floor. <a href="/">Browse The Floor →</a>${close}`);
  const canonical = `${origin}/p/${product.slug}`;
  const category = categoryKey(product.category_slug);
  const topic = primaryBrowseCategory(product);
  const name = String(product.name || '').trim();
  const tagline = cleanListingText(product.tagline).trim();
  const body = cleanListingText(product.description).trim();
  // Many taglines already start with the product name; don't say it twice.
  const title = trimText(!tagline || tagline.toLowerCase().startsWith(name.toLowerCase()) ? tagline || name : `${name}: ${tagline}`, 58);
  const tag = tagline.replace(/[.!?…]+$/, '');
  const description = fillDescription(!body ? tagline : body.toLowerCase().startsWith(tag.toLowerCase()) ? body : `${tag}. ${body}`, [
    `See the rank, points and reviews for ${name} on Digivated, the launch leaderboard for indie products.`,
    `See the rank, points and reviews for ${name} on Digivated.`,
    'See its rank, points and reviews on Digivated.',
  ]);
  const schema = siteSchema({ path: `/p/${product.slug}`, title, description, canonicalUrl: canonical, breadcrumb: product.name, showBreadcrumb: true, socialProfiles });
  schema['@graph'].push(productNode(product, related.makerProfile && { name: related.makerProfile.name, url: related.makerProfile.path }));
  const page = schema['@graph'].find(node => node['@type'] === 'WebPage');
  page.mainEntity = { '@id': canonical + '#product' };
  page.about = { '@id': origin + '/categories/' + topic.key + '#webpage' };
  const image = canonical + '?card=launch&v=4';
  html = html.replace(/<meta\b[^>]*(?:property|name)="(?:og:image[^"]*|twitter:image[^"]*|twitter:card)"[^>]*>/g, '')
    .replace('</head>', () => `<meta property="og:image" content="${image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${image}"><meta property="og:image:alt" content="${escapeHtml(name+' — '+tagline)}"></head>`);
  if (validDate(String(product.launched_at || '').slice(0, 10))) {
    html = html.replace('<dl data-listing-facts>', () => '<dl data-listing-facts data-launched="' + product.launched_at.slice(0, 10) + '">');
  }
  const facts = overview(product).map(([label, value]) => {
    const content = Array.isArray(value) ? value.map(([name, href]) => `<a href="${escapeHtml(href)}">${escapeHtml(name)}</a>`).join(' ') : escapeHtml(value);
    return `<div><dt>${label}</dt><dd>${content}</dd></div>`;
  }).join('');
  html = html.replace(/(<dl data-listing-facts[^>]*>)<\/dl>/, (_, open) => open + facts + '</dl>');
  const suggestions = (related.similar || []).filter(row => productLink(row) && row.slug !== product.slug).slice(0, 4);
  const showCards = suggestions.length && html.includes('data-suggestions');
  if (showCards) {
    const cards = suggestions.map(row => {
      const logo = /^https:\/\//i.test(row.logo_url || '') ? `<img loading="lazy" src="${escapeHtml(row.logo_url)}" alt="">` : `<i aria-hidden="true">${escapeHtml(row.name.slice(0, 1))}</i>`;
      const price = priceLabel(row);
      return `<a class="suggestion" href="/p/${escapeHtml(row.slug)}">${logo}<b>${escapeHtml(row.name)}</b><small>${escapeHtml(price || '↗')}</small><span>${escapeHtml(cleanListingText(row.tagline))}</span></a>`;
    }).join('');
    html = html.replace(/<section data-suggestions hidden><\/section>/, () => `<section data-suggestions><h2>More in ${escapeHtml(topic.label)}</h2>${cards}</section>`);
  }
  const similar = showCards ? [] : suggestions.map(productLink);
  const maker = (related.maker || []).map(productLink).filter(Boolean);
  const day = String(product.launched_at || '').slice(0, 10);
  const lines = [
    similar.length ? `<p>More ${escapeHtml(categoryWords(categoryLabels[category]))} ${similar.join(' ')}</p>` : '',
    related.makerProfile?.path && related.makerProfile?.name ? `<p>Made by <a href="${escapeHtml(related.makerProfile.path)}">${escapeHtml(related.makerProfile.name)}</a></p>` : '',
    maker.length ? `<p>More from this maker ${maker.join(' ')}</p>` : '',
    `<p>Browse <a href="/categories/${topic.key}">${escapeHtml(topic.label)}</a>${validDate(day) && related.archiveDate === day ? ` or see <a href="/daily/${day}">the board on ${longDate(day)}</a>` : ' or explore the <a href="/daily">Daily Archive</a>'}</p>`,
  ].filter(Boolean).join('');
  const links = `<h2>More on The Floor</h2>${lines}`;
  html = html.replace(/<nav\b[^>]*data-internal-links[^>]*><\/nav>/, () => `<nav class="internal-links" data-internal-links aria-label="More on The Floor">${links}</nav>`);
  return setHead(html, { title: `${title} | Digivated`, description, canonical, schema, indexable: true })
    .replace(/(<div\b[^>]*data-product-heading[^>]*>)\s*<h1\b[^>]*>[^<]*<\/h1>/, (_, open) => `${open}<h1>${escapeHtml(product.name)}</h1>`)
    .replace(/(<p\b[^>]*data-product-status[^>]*>)[^<]*(<\/p>)/, (_, open, close) => open + escapeHtml(cleanListingText(product.tagline)) + close)
    .replace(/(<p\b[^>]*data-product-price\b[^>]*?)\shidden>[^<]*(<\/p>)/, (whole, open, close) => priceLabel(product) ? `${open}>${escapeHtml(priceLabel(product))}${close}` : whole)
    .replace(/(<p\b[^>]*data-description[^>]*>)(<\/p>)/, (_, open, close) => open + escapeHtml(cleanListingText(product.description)) + close);
}

/** 2026-12-26 as people write it. */
const longDate = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
/** A category inside a sentence: "AI tools" keeps its capitals. */
const categoryWords = label => label.toLowerCase().replace(/^ai\b/, 'AI');

export function renderArchivePage(html, date, snapshot) {
  const canonical = `${origin}/daily/${date}`;
  if (!snapshot) return setHead(html, { title: `No snapshot for ${date} | Digivated`, description: 'Daily Today LIVE leaderboards from The Floor.', canonical, indexable: false })
    .replace(/(<p\b[^>]*data-archive-status[^>]*>)[^<]*(<\/p>)/, (_, open, close) => `${open}No snapshot was recorded for ${escapeHtml(date)}.${close}`);
  const ranked = Array.isArray(snapshot.rankings) ? snapshot.rankings.filter(item => item && validSlug(item.slug)) : [];
  const winner = ranked[0];
  const said = longDate(date);
  const title = `Top indie products on ${said}`;
  const description = trimText(ranked.length
    ? `${winner.name} ranked first on The Floor on ${said} with ${Number(winner.points) || 0} ${Number(winner.points) === 1 ? 'point' : 'points'}. See the final indie product rankings for that day.`
    : `The Floor’s Today LIVE leaderboard for ${said} UTC. No products earned points that day.`, 160);
  const schema = siteSchema({ path: `/daily/${date}`, title, description, canonicalUrl: canonical, pageType: 'CollectionPage', breadcrumb: said, showBreadcrumb: true, socialProfiles });
  if (ranked.length) {
    const page = schema['@graph'].find(node => node['@type'] === 'CollectionPage');
    page.mainEntity = { '@id': `${canonical}#list` };
    page.temporalCoverage = date;
    schema['@graph'].push({
      '@type': 'ItemList', '@id': page.mainEntity['@id'], name: title, numberOfItems: ranked.length,
      itemListOrder: 'https://schema.org/ItemListOrderAscending',
      itemListElement: ranked.slice(0, 50).map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, url: `${origin}/p/${item.slug}` })),
    });
  }
  const answer = ranked.length
    ? `<p class="wall-note">On ${said} UTC, ${ranked.length} product${ranked.length === 1 ? '' : 's'} earned points on The Floor. The board below is the frozen Today LIVE ranking for that day, ordered by points gained that day. Ties went to the earlier listing. Read <a href="/how-the-floor-works">how The Floor works</a>, browse the <a href="/categories">product directory</a>, or see <a href="/daily">every archived day</a>.</p>`
    : `<p class="wall-note">No products earned points on ${said} UTC, so this finished day has no ranked products to list. That is the complete frozen result for the date, not a missing page. Points on The Floor come from upvotes, referred visitors, verified reviews, discovery activity, an optional verified badge, or points bought in the open. A day with no point activity therefore closes with an empty board.</p><p class="wall-note">Use the <a href="/daily">Daily Archive</a> to compare nearby finished days, browse the <a href="/categories">product directory</a> for live listings, read <a href="/how-the-floor-works">how The Floor works</a>, or see <a href="/">today’s leaderboard</a> while it is still open.</p>`;
  const list = answer + (ranked.length
    ? `<ol class="race-lanes">${ranked.map((item, index) => `<li class="wall-archive-row"><span class="race-place">${index + 1}</span><a href="/p/${escapeHtml(item.slug)}">${escapeHtml(item.name)}</a><strong>${Number(item.points) || 0} ${Number(item.points) === 1 ? 'pt' : 'pts'}</strong></li>`).join('')}</ol>`
    : '');
  return setHead(html, { title: `${title} | Digivated`, description, canonical, schema, indexable: ranked.length > 0 })
    .replace(/(<h1\b[^>]*>)Daily Archive(?=<)/, (_, open) => open + said)
    .replace(/(<p\b[^>]*data-archive-status[^>]*>)[^<]*(<\/p>)/, (_, open, close) => `${open}${ranked.length ? `${ranked.length} product${ranked.length === 1 ? '' : 's'} earned points on ${said}.` : `No products earned points on ${said}.`}${close}`)
    .replace(/(<div\b[^>]*data-archive-results[^>]*>)(<\/div>)/, (_, open, close) => open + list + close);
}

export function makeWallPageHandler(deps = {}) {
  const products = makeProductsHandler({ ...deps, template: deps.template?.category });
  return async (req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!['GET', 'HEAD'].includes(req.method)) { res.statusCode = 405; res.setHeader('Allow', 'GET, HEAD'); res.end(); return; }
    const url = new URL(req.url, origin);
    const fromQuery = url.searchParams.get('slug') ? { kind: 'product', key: url.searchParams.get('slug') } : url.searchParams.get('date') ? { kind: 'archive', key: url.searchParams.get('date') } : url.searchParams.get('category') ? { kind: 'category', key: url.searchParams.get('category') } : null;
    const target = wallTarget(url.pathname) || fromQuery;
    // A category is the product list with one filter on, so the list draws it.
    if (target?.kind === 'category') return products(req, res);
    const kind = target?.kind === 'archive' ? 'archive' : 'product';
    const html = deps.template?.[kind] ?? await loaders[kind]();
    const env = deps.env || process.env;
    // Without the database (local previews) the browser loads everything itself.
    if (!deps.db && !v2dbConfig(env)) {
      let preview = html;
      if (env.VERCEL_ENV === 'preview' && kind === 'product' && validSlug(target?.key)) {
        try {
          const [result, listings] = await Promise.all([
            fetch('https://digivated.com/api/wall?view=product&slug=' + target.key, { signal: AbortSignal.timeout(6000) }),
            loadProducts({ env, fetcher: fetch, includeVotes: false }).catch(() => []),
          ]);
          const item = result.ok && (await result.json()).product;
          if (item?.status === 'active' && item.slug === target.key) {
            const group = primaryBrowseCategory(item);
            preview = renderProductPage(html, item, { similar: listings.filter(row => categoryIncludes(group, row)) });
          }
        } catch { /* Client can still load the public listing. */ }
      }
      res.setHeader('Cache-Control', 'no-store'); res.statusCode = 200; res.end(req.method === 'HEAD' ? '' : preview); return; }
    let body, status = 200;
    try {
      const db = deps.db || v2db(env);
      if (kind === 'archive') {
        const snapshot = validDate(target?.key) ? await rows(db.from('daily_snapshots').select('snapshot_date,rankings').eq('snapshot_date', target.key).maybeSingle()) : null;
        if (!snapshot) status = 404;
        body = renderArchivePage(html, validDate(target?.key) ? target.key : 'unknown', snapshot);
      } else {
        const product = validSlug(target?.key) ? await rows(db.from('listings').select('slug,name,tagline,description,url,logo_url,status,launched_at,rating_avg,rating_count,category_slug,user_id,price_model,price_cents,price_period').eq('slug', target.key).maybeSingle()) : null;
        const live = product?.status === 'active' ? product : null;
        if (url.searchParams.get('card') === 'launch') {
          if (!live) { res.statusCode=404; return res.end(); }
          const { launchCard } = await import('./launch-card.mjs');
          let score;
          try {
            [score] = await rows(db.rpc('digivated_v2_board', {
              mode:'all', category:null, product_slug:live.slug, page_offset:0
            }));
          } catch { /* Still render a ticket without stats if the board is unavailable. */ }
          const image = await launchCard({...live, rank:score?.rank, total_points:score?.total_points}, v2dbConfig(env)?.url);
          res.setHeader('Content-Type','image/png');
          res.setHeader('Cache-Control','public, max-age=120, s-maxage=600');
          return res.end(req.method==='HEAD' ? undefined : image);
        }
        // Queued listings are still shown to their owner by the browser script, so the page keeps its template.
        // Test mode's made-up product has no page of its own, so its links open the guide.
        if (!product && target?.key === EXAMPLE.slug) { res.statusCode = 307; res.setHeader('Location', EXAMPLE.guide); res.setHeader('Cache-Control', 'public, max-age=300'); return res.end(); }
        if (!live) status = 404;
        let related = {};
        if (live) {
          try {
            const day = String(live.launched_at || '').slice(0, 10);
            const group = primaryBrowseCategory(live);
            const candidates = db.from('listings').select('slug,name,category_slug,logo_url,tagline,price_model,price_cents,price_period').eq('status', 'active').neq('slug', live.slug);
            const [similar, maker, snapshot] = await Promise.all([
              rows((group.products ? candidates.in('slug', group.products) : candidates.eq('category_slug', group.slug)).order('total_points', { ascending: false }).limit(12)).catch(() => []),
              live.user_id ? rows(db.from('listings').select('slug,name').eq('status', 'active').eq('user_id', live.user_id).neq('slug', live.slug).order('total_points', { ascending: false }).limit(6)) : [],
              validDate(day) ? rows(db.from('daily_snapshots').select('snapshot_date').eq('snapshot_date', day).maybeSingle()).catch(() => null) : null,
            ]);
            const seen = new Set();
            related = { archiveDate: snapshot?.snapshot_date, similar: (similar || []).filter(item => categoryIncludes(group, item)).slice(0, 4).filter(item => !seen.has(item.slug) && seen.add(item.slug)), maker: (maker || []).filter(item => !seen.has(item.slug) && seen.add(item.slug)) };
            // Maker profile link, resolved server side. The user id stays
            // in the query and is never rendered. Any failure just omits it.
            if (live.user_id && (deps.redis || env.SUBMISSIONS_REDIS_REST_URL)) {
              try {
                const redis = deps.redis || redisClient(env);
                const raw = await redis(['GET', `digivated:creator:profile:${live.user_id}`]);
                const profile = typeof raw === 'string' ? JSON.parse(raw) : null;
                if (isPublicProfile(profile) && profile.name) {
                  const slugs = (await loadCreatorSlugMap(redis)).map;
                  // Only link profiles in the public index, so the slug
                  // resolves to a real page instead of a dead redirect.
                  if (slugs.has(String(live.user_id))) {
                    related.makerProfile = { name: String(profile.name).slice(0, 60), path: creatorPath({ id: live.user_id, name: profile.name }, slugs) };
                  }
                }
              } catch { /* Profile link is optional. */ }
            }
          } catch { related = {}; }
        }
        body = renderProductPage(html, live, related);
      }
    } catch {
      if (url.searchParams.get('card')==='launch') {
        res.statusCode=503;
        res.setHeader('Cache-Control','no-store');
        return res.end();
      }
      // A database hiccup should not take the page down: the browser script retries the load.
      status = 200; body = html; res.setHeader('Cache-Control', 'no-store');
    }
    res.statusCode = status;
    if (!res.getHeader('Cache-Control')) res.setHeader('Cache-Control', status === 200 ? 'public, max-age=0, s-maxage=120, stale-while-revalidate=600' : 'no-store');
    if (status !== 200) res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.end(req.method === 'HEAD' ? '' : body);
  };
}
