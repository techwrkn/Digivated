import { categoryAliases as aliases } from './category-links.mjs';
import { readFile } from 'node:fs/promises';
import { escapeHtml } from '../src/lib/news-story.mjs';
import { siteSchema } from '../src/lib/site-schema.mjs';
import { socialProfiles } from '../src/data/site-navigation.mjs';
import { SLUG, rows, v2db, v2dbConfig } from './v2-store.mjs';
import { isPublicProfile } from './profile-visibility.mjs';
import { creatorPath } from '../src/lib/public-slug.mjs';
import { loadCreatorSlugMap } from './slug-index.mjs';
import { redisClient } from './submissions.mjs';

const origin = 'https://digivated.com';
// Literal paths so Vercel's file tracing bundles both templates with the function.
const loaders = {
  product: () => readFile(new URL('./generated/wall-product.html', import.meta.url), 'utf8'),
  archive: () => readFile(new URL('./generated/wall-archive.html', import.meta.url), 'utf8'),
  category: () => readFile(new URL('./generated/directory.html', import.meta.url), 'utf8'),
};

export function trimText(value, limit = 160) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit - 1);
  return (cut.slice(0, cut.lastIndexOf(' ')) || cut).replace(/[\s,.;:–—-]+$/, '') + '…';
}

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

// The pages are static templates the browser fills in. Filling the head and the
// first screen here gives search engines, AI crawlers and link previews the real page.
function setHead(html, { title, description, canonical, schema, indexable }) {
  html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace(/<link\b[^>]*rel="canonical"[^>]*>/, () => `<link rel="canonical" href="${escapeHtml(canonical)}">`)
    .replace(/<meta\b[^>]*(?:name|property)="(description|og:description|twitter:description|og:title|twitter:title|og:url)"[^>]*>/g,
      (tag, key) => `<meta ${key.startsWith('og:') ? 'property' : 'name'}="${key}" content="${escapeHtml(key === 'og:url' ? canonical : key.endsWith('title') ? title : description)}">`)
    .replace(/<meta\b[^>]*name="robots"[^>]*>/g, '');
  if (schema) html = html.replace(/(<script type="application\/ld\+json">)[\s\S]*?(<\/script>)/, (_, start, end) => start + JSON.stringify(schema).replace(/</g, '\\u003c') + end);
  if (!indexable) html = html.replace('</head>', '<meta name="robots" content="noindex,follow"></head>');
  return html;
}

const categoryLabels = { ai: 'AI tools', 'developer-tools': 'Developer tools', productivity: 'Productivity', design: 'Design', marketing: 'Marketing', business: 'Business', other: 'Other products' };
export const floorCategories = {
  'ai-tools': { slug: 'ai', label: 'AI tools' },
  'developer-tools': { slug: 'developer-tools', label: 'Developer tools' },
  productivity: { slug: 'productivity', label: 'Productivity' },
  design: { slug: 'design', label: 'Design' },
  marketing: { slug: 'marketing', label: 'Marketing' },
  business: { slug: 'business', label: 'Business' },
  'other-products': { slug: 'other', label: 'Other products' },
};
export const floorCategoryPath = slug => {
  const found = Object.entries(floorCategories).find(([, value]) => value.slug === slug);
  return found ? `/categories/${found[0]}` : '/categories/other-products';
};
const productLink = item => item && validSlug(item.slug) && item.name ? `<a href="/p/${escapeHtml(item.slug)}">${escapeHtml(item.name)}</a>` : '';

export function renderProductPage(html, product, related = {}) {
  if (!product) return setHead(html, { title: 'Product not found | Digivated', description: 'This product is not on The Floor.', canonical: `${origin}/`, indexable: false })
    .replace(/(<p\b[^>]*data-product-status[^>]*>)[^<]*(<\/p>)/, (_, open, close) => `${open}This product isn’t on The Floor. <a href="/">Browse The Floor →</a>${close}`);
  const canonical = `${origin}/p/${product.slug}`;
  const category = Object.hasOwn(categoryLabels, product.category_slug) ? product.category_slug : 'other';
  const name = String(product.name || '').trim();
  const tagline = String(product.tagline || '').trim();
  const body = String(product.description || '').trim();
  // Many taglines already start with the product name; don't say it twice.
  const title = trimText(!tagline || tagline.toLowerCase().startsWith(name.toLowerCase()) ? tagline || name : `${name}: ${tagline}`, 58);
  const tag = tagline.replace(/[.!?…]+$/, '');
  const description = trimText(!body ? tagline : body.toLowerCase().startsWith(tag.toLowerCase()) ? body : `${tag}. ${body}`, 160);
  const logo = product.logo_url ? new URL(product.logo_url, origin).href : '';
  const schema = siteSchema({ path: `/p/${product.slug}`, title, description, canonicalUrl: canonical, breadcrumb: product.name, showBreadcrumb: true, socialProfiles });
  schema['@graph'].push({
    '@type': 'SoftwareApplication',
    '@id': `${canonical}#product`,
    name: product.name,
    description: trimText(product.description || product.tagline, 500),
    url: product.url,
    ...(category !== 'other' ? { applicationCategory: categoryLabels[category] } : {}),
    ...(related.makerProfile?.path && related.makerProfile.name ? {
      creator: { name: related.makerProfile.name, url: origin + related.makerProfile.path },
    } : {}),
    ...(logo ? { image: logo } : {}),
    ...(product.launched_at ? { datePublished: product.launched_at } : {}),
    ...(product.rating_count > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(product.rating_avg), ratingCount: product.rating_count, bestRating: 5, worstRating: 1 } } : {}),
    mainEntityOfPage: { '@id': `${canonical}#webpage` },
  });
  const page = schema['@graph'].find(node => node['@type'] === 'WebPage');
  page.mainEntity = { '@id': canonical + '#product' };
  page.about = { '@id': origin + floorCategoryPath(category) + '#webpage' };
  const image = canonical + '?card=launch&v=4';
  html = html.replace(/<meta\b[^>]*(?:property|name)="(?:og:image[^"]*|twitter:image[^"]*|twitter:card)"[^>]*>/g, '')
    .replace('</head>', () => `<meta property="og:image" content="${image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${image}"><meta property="og:image:alt" content="${escapeHtml(name+' — '+tagline)}"></head>`);
  const similar = (related.similar || []).map(productLink).filter(Boolean);
  const maker = (related.maker || []).map(productLink).filter(Boolean);
  const day = String(product.launched_at || '').slice(0, 10);
  const lines = [
    similar.length ? `<p>More ${escapeHtml(categoryWords(categoryLabels[category]))} ${similar.join(' ')}</p>` : '',
    related.makerProfile?.path && related.makerProfile?.name ? `<p>Made by <a href="${escapeHtml(related.makerProfile.path)}">${escapeHtml(related.makerProfile.name)}</a></p>` : '',
    maker.length ? `<p>More from this maker ${maker.join(' ')}</p>` : '',
    `<p>Browse <a href="${floorCategoryPath(category)}">${escapeHtml(categoryLabels[category])}</a>${validDate(day) && related.archiveDate === day ? ` or see <a href="/daily/${day}">the board on ${longDate(day)}</a>` : ' or explore the <a href="/daily">Daily Archive</a>'}</p>`,
  ].filter(Boolean).join('');
  const links = `<h2>More on The Floor</h2>${lines}`;
  html = html.replace(/<nav\b[^>]*data-internal-links[^>]*><\/nav>/, () => `<nav class="internal-links" data-internal-links aria-label="More on The Floor">${links}</nav>`);
  return setHead(html, { title: `${title} | Digivated`, description, canonical, schema, indexable: true })
    .replace(/(<div\b[^>]*data-product-heading[^>]*>)\s*<h1\b[^>]*>[^<]*<\/h1>/, (_, open) => `${open}<h1>${escapeHtml(product.name)}</h1>`)
    .replace(/(<p\b[^>]*data-product-status[^>]*>)[^<]*(<\/p>)/, (_, open, close) => open + escapeHtml(product.tagline) + close)
    .replace(/(<p\b[^>]*data-description[^>]*>)(<\/p>)/, (_, open, close) => open + escapeHtml(product.description || '') + close);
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
  const top = ranked.slice(0, 3).map((item, index) => `#${index + 1} ${item.name}`).join(', ');
  const said = longDate(date);
  const title = `Top indie products on ${said}`;
  const description = trimText(ranked.length
    ? `The Floor’s Today LIVE leaderboard for ${said} UTC, frozen at midnight: ${top}.`
    : `The Floor’s Today LIVE leaderboard for ${said} UTC. No products earned points that day.`, 160);
  const schema = siteSchema({ path: `/daily/${date}`, title, description, canonicalUrl: canonical, pageType: 'CollectionPage', breadcrumb: said, showBreadcrumb: true, socialProfiles });
  if (ranked.length) schema['@graph'].push({
    '@type': 'ItemList', '@id': `${canonical}#list`, name: title, numberOfItems: ranked.length,
    itemListElement: ranked.slice(0, 50).map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, url: `${origin}/p/${item.slug}` })),
  });
  const answer = ranked.length
    ? `<p class="wall-note">On ${said} UTC, ${ranked.length} product${ranked.length === 1 ? '' : 's'} earned points on The Floor. The board below is the frozen Today LIVE ranking for that day, ordered by points gained that day. Ties went to the earlier listing. Read <a href="/how-the-floor-works">how The Floor works</a>, browse the <a href="/directory">product directory</a>, or see <a href="/daily">every archived day</a>.</p>`
    : `<p class="wall-note">No products earned points on ${said} UTC, so this finished day has no ranked products to list. That is the complete frozen result for the date, not a missing page. Points on The Floor come from upvotes, referred visitors, verified reviews, discovery activity, an optional verified badge, or points bought in the open. A day with no point activity therefore closes with an empty board.</p><p class="wall-note">Use the <a href="/daily">Daily Archive</a> to compare nearby finished days, browse the <a href="/directory">product directory</a> for live listings, read <a href="/how-the-floor-works">how The Floor works</a>, or see <a href="/">today’s leaderboard</a> while it is still open.</p>`;
  const list = answer + (ranked.length
    ? `<ol class="race-lanes">${ranked.map((item, index) => `<li class="wall-archive-row"><span class="race-place">${index + 1}</span><a href="/p/${escapeHtml(item.slug)}">${escapeHtml(item.name)}</a><strong>${Number(item.points) || 0} ${Number(item.points) === 1 ? 'pt' : 'pts'}</strong></li>`).join('')}</ol>`
    : '');
  return setHead(html, { title: `${title} | Digivated`, description, canonical, schema, indexable: ranked.length > 0 })
    .replace(/(<h1\b[^>]*>)Daily Archive(?=<)/, (_, open) => open + said)
    .replace(/(<p\b[^>]*data-archive-status[^>]*>)[^<]*(<\/p>)/, (_, open, close) => `${open}${ranked.length ? `${ranked.length} product${ranked.length === 1 ? '' : 's'} earned points on ${said}.` : `No products earned points on ${said}.`}${close}`)
    .replace(/(<div\b[^>]*data-archive-results[^>]*>)(<\/div>)/, (_, open, close) => open + list + close);
}

export function renderCategoryPage(html, key, listings = []) {
  const category = floorCategories[key];
  if (!category) return null;
  const canonical = `${origin}/categories/${key}`;
  const items = listings.filter(item => item && validSlug(item.slug) && item.name);
  const title = `${category.label} launched by indie makers`;
  const description = trimText(items.length
    ? `Browse ${items.length} ${categoryWords(category.label)} on Digivated, ranked by points on The Floor. ${items.slice(0, 3).map(item => item.name).join(', ')} are listed now.`
    : `No ${categoryWords(category.label)} are live on Digivated yet. Browse the full product directory.`, 160);
  const schema = siteSchema({ path: `/categories/${key}`, title, description, canonicalUrl: canonical, pageType: 'CollectionPage', breadcrumb: category.label, showBreadcrumb: true, socialProfiles });
  if (items.length) schema['@graph'].push({
    '@type': 'ItemList', '@id': `${canonical}#list`, name: title, numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, url: `${origin}/p/${item.slug}` })),
  });
  if (items.length) {
    schema['@graph'].find(node => node['@type'] === 'CollectionPage').mainEntity = { '@id': canonical + '#list' };
  }
  const rows = items.map(item => `<li><a href="/p/${escapeHtml(item.slug)}">${escapeHtml(item.name)}</a>${Number.isSafeInteger(item.total_points) ? ` <small>${item.total_points} pts</small>` : ''}${item.tagline ? `<small>${escapeHtml(item.tagline)}</small>` : ''}</li>`).join('');
  const others = Object.entries(floorCategories).filter(([other]) => other !== key)
    .map(([other, value]) => `<a href="/categories/${other}">${escapeHtml(value.label)}</a>`).join(' ');
  const body = `<section id="${escapeHtml(category.slug)}"><h2>${escapeHtml(category.label)} on The Floor</h2>`
    + `<p>${items.length} active product${items.length === 1 ? '' : 's'} in this category, ordered by total points. Points are earned through upvotes, referrals and verified reviews, or bought at $0.10 each. Read <a href="/how-the-floor-works">how The Floor works</a> or <a href="/submit">launch your product</a>.</p>`
    + (rows ? `<ul>${rows}</ul>` : '<p>Nothing live here yet.</p>')
    + `<p>Other categories ${others}</p></section>`;
  // Thin categories stay readable and linked, but out of the index until
  // they hold enough real listings to answer a search on their own.
  return setHead(html, { title: `${title} | Digivated`, description, canonical, schema, indexable: items.length >= 5 })
    .replace(/(<h1\b[^>]*>)[^<]*(<\/h1>)/, (_, open, close) => open + escapeHtml(title) + close)
    .replace('<div id="directory-entries"></div>', () => `<div id="directory-entries">${body}</div>`);
}

export function makeWallPageHandler(deps = {}) {
  return async (req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!['GET', 'HEAD'].includes(req.method)) { res.statusCode = 405; res.setHeader('Allow', 'GET, HEAD'); res.end(); return; }
    const url = new URL(req.url, origin);
    const fromQuery = url.searchParams.get('slug') ? { kind: 'product', key: url.searchParams.get('slug') } : url.searchParams.get('date') ? { kind: 'archive', key: url.searchParams.get('date') } : url.searchParams.get('category') ? { kind: 'category', key: url.searchParams.get('category') } : null;
    const target = wallTarget(url.pathname) || fromQuery;
    const kind = target?.kind === 'archive' ? 'archive' : target?.kind === 'category' ? 'category' : 'product';
    const html = deps.template?.[kind] ?? await loaders[kind]();
    const env = deps.env || process.env;
    // Without the database (local previews) the browser loads everything itself.
    if (!deps.db && !v2dbConfig(env)) { res.setHeader('Cache-Control', 'no-store'); res.statusCode = 200; res.end(req.method === 'HEAD' ? '' : html); return; }
    let body, status = 200;
    try {
      const db = deps.db || v2db(env);
      if (kind === 'category') {
        if (Object.hasOwn(aliases, target?.key)) {
          res.statusCode = 301;
          res.setHeader('Location', `/categories/${aliases[target.key]}`);
          res.setHeader('Cache-Control', 'public, max-age=3600');
          return res.end(req.method === 'HEAD' ? '' : '');
        }
        const category = Object.hasOwn(floorCategories, target?.key) ? floorCategories[target.key] : null;
        if (!category) {
          status = 404;
          body = setHead(html, { title: 'Category not found | Digivated', description: 'This category is not on The Floor.', canonical: `${origin}/directory`, indexable: false })
            .replace('<div id="directory-entries"></div>', '<div id="directory-entries"><section><h2>Category not found</h2><p><a href="/directory">Browse the directory</a></p></section></div>');
        } else {
          const listings = await rows(db.from('listings').select('slug,name,tagline,category_slug,total_points').eq('status', 'active').eq('category_slug', category.slug).order('total_points', { ascending: false }).order('launched_at', { ascending: true }).limit(200));
          body = renderCategoryPage(html, target.key, listings || []);
        }
      } else if (kind === 'archive') {
        const snapshot = validDate(target?.key) ? await rows(db.from('daily_snapshots').select('snapshot_date,rankings').eq('snapshot_date', target.key).maybeSingle()) : null;
        if (!snapshot) status = 404;
        body = renderArchivePage(html, validDate(target?.key) ? target.key : 'unknown', snapshot);
      } else {
        const product = validSlug(target?.key) ? await rows(db.from('listings').select('slug,name,tagline,description,url,logo_url,status,launched_at,rating_avg,rating_count,category_slug,user_id').eq('slug', target.key).maybeSingle()) : null;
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
        if (!live) status = 404;
        let related = {};
        if (live) {
          try {
            const day = String(live.launched_at || '').slice(0, 10);
            const [similar, maker, snapshot] = await Promise.all([
              rows(db.from('listings').select('slug,name').eq('status', 'active').eq('category_slug', live.category_slug || 'other').neq('slug', live.slug).order('total_points', { ascending: false }).limit(6)),
              live.user_id ? rows(db.from('listings').select('slug,name').eq('status', 'active').eq('user_id', live.user_id).neq('slug', live.slug).order('total_points', { ascending: false }).limit(6)) : [],
              validDate(day) ? rows(db.from('daily_snapshots').select('snapshot_date').eq('snapshot_date', day).maybeSingle()).catch(() => null) : null,
            ]);
            const seen = new Set();
            related = { archiveDate: snapshot?.snapshot_date, similar: (similar || []).filter(item => !seen.has(item.slug) && seen.add(item.slug)), maker: (maker || []).filter(item => !seen.has(item.slug) && seen.add(item.slug)) };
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
