import { readFile } from 'node:fs/promises';
import { escapeHtml } from '../src/lib/news-story.mjs';
import { siteSchema } from '../src/lib/site-schema.mjs';
import { socialProfiles } from '../src/data/site-navigation.mjs';
import { SLUG, rows, v2db, v2dbConfig } from './v2-store.mjs';

const origin = 'https://digivated.com';
// Literal paths so Vercel's file tracing bundles both templates with the function.
const loaders = {
  product: () => readFile(new URL('./generated/wall-product.html', import.meta.url), 'utf8'),
  archive: () => readFile(new URL('./generated/wall-archive.html', import.meta.url), 'utf8'),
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
const productLink = item => item && validSlug(item.slug) && item.name ? `<a href="/p/${escapeHtml(item.slug)}">${escapeHtml(item.name)}</a>` : '';

export function renderProductPage(html, product, related = {}) {
  if (!product) return setHead(html, { title: 'Product not found | Digivated', description: 'This product is not on The Floor.', canonical: `${origin}/`, indexable: false })
    .replace(/(<p\b[^>]*data-product-status[^>]*>)[^<]*(<\/p>)/, (_, open, close) => `${open}This product isn’t on The Floor. <a href="/">Browse The Floor →</a>${close}`);
  const canonical = `${origin}/p/${product.slug}`;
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
    applicationCategory: 'BusinessApplication',
    ...(logo ? { image: logo } : {}),
    ...(product.launched_at ? { datePublished: product.launched_at } : {}),
    ...(product.rating_count > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(product.rating_avg), ratingCount: product.rating_count, bestRating: 5, worstRating: 1 } } : {}),
    mainEntityOfPage: { '@id': `${canonical}#webpage` },
  });
  const image = canonical + '?card=launch';
  html = html.replace(/<meta\b[^>]*(?:property|name)="(?:og:image[^"]*|twitter:image[^"]*|twitter:card)"[^>]*>/g, '')
    .replace('</head>', () => `<meta property="og:image" content="${image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${image}"><meta property="og:image:alt" content="${escapeHtml(name+' — '+tagline)}"></head>`);
  const similar = (related.similar || []).map(productLink).filter(Boolean);
  const maker = (related.maker || []).map(productLink).filter(Boolean);
  const category = categoryLabels[product.category_slug] ? product.category_slug : 'other';
  const day = String(product.launched_at || '').slice(0, 10);
  const lines = [
    similar.length ? `<p>More ${escapeHtml(categoryLabels[category].toLowerCase())} ${similar.join(' ')}</p>` : '',
    maker.length ? `<p>More from this maker ${maker.join(' ')}</p>` : '',
    `<p>Browse <a href="/directory#${category}">${escapeHtml(categoryLabels[category])}</a>${validDate(day) ? ` or see <a href="/daily/${day}">the board on ${day}</a>` : ''}</p>`,
  ].filter(Boolean).join('');
  const links = `<h2>More on The Floor</h2>${lines}`;
  html = html.replace(/<nav\b[^>]*data-internal-links[^>]*><\/nav>/, () => `<nav class="internal-links" data-internal-links aria-label="More on The Floor">${links}</nav>`);
  return setHead(html, { title: `${title} | Digivated`, description, canonical, schema, indexable: true })
    .replace(/(<div\b[^>]*data-product-heading[^>]*>)\s*<h1\b[^>]*>[^<]*<\/h1>/, (_, open) => `${open}<h1>${escapeHtml(product.name)}</h1>`)
    .replace(/(<p\b[^>]*data-product-status[^>]*>)[^<]*(<\/p>)/, (_, open, close) => open + escapeHtml(product.tagline) + close)
    .replace(/(<p\b[^>]*data-description[^>]*>)(<\/p>)/, (_, open, close) => open + escapeHtml(product.description || '') + close);
}

export function renderArchivePage(html, date, snapshot) {
  const canonical = `${origin}/daily/${date}`;
  if (!snapshot) return setHead(html, { title: `No snapshot for ${date} | Digivated`, description: 'Daily Today LIVE leaderboards from The Floor.', canonical, indexable: false })
    .replace(/(<p\b[^>]*data-archive-status[^>]*>)[^<]*(<\/p>)/, (_, open, close) => `${open}No snapshot was recorded for ${escapeHtml(date)}.${close}`);
  const ranked = Array.isArray(snapshot.rankings) ? snapshot.rankings.filter(item => item && validSlug(item.slug)) : [];
  const top = ranked.slice(0, 3).map((item, index) => `#${index + 1} ${item.name}`).join(', ');
  const title = `Top indie products on ${date}`;
  const description = trimText(ranked.length
    ? `The Floor’s Today LIVE leaderboard for ${date} UTC, frozen at midnight: ${top}.`
    : `The Floor’s Today LIVE leaderboard for ${date} UTC. No products earned points that day.`, 160);
  const schema = siteSchema({ path: `/daily/${date}`, title, description, canonicalUrl: canonical, pageType: 'CollectionPage', breadcrumb: date, showBreadcrumb: true, socialProfiles });
  if (ranked.length) schema['@graph'].push({
    '@type': 'ItemList', '@id': `${canonical}#list`, name: title, numberOfItems: ranked.length,
    itemListElement: ranked.slice(0, 50).map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, url: `${origin}/p/${item.slug}` })),
  });
  const list = ranked.length
    ? `<ol class="race-lanes">${ranked.map((item, index) => `<li class="wall-archive-row"><span class="race-place">${index + 1}</span><a href="/p/${escapeHtml(item.slug)}">${escapeHtml(item.name)}</a><strong>${Number(item.points) || 0} pts</strong></li>`).join('')}</ol>`
    : '<p class="wall-note">No products earned points on this date.</p>';
  return setHead(html, { title: `${title} | Digivated`, description, canonical, schema, indexable: true })
    .replace(/(<h1\b[^>]*>)Daily Archive(?=<)/, (_, open) => open + escapeHtml(date))
    .replace(/(<div\b[^>]*data-archive-results[^>]*>)(<\/div>)/, (_, open, close) => open + list + close);
}

export function makeWallPageHandler(deps = {}) {
  return async (req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!['GET', 'HEAD'].includes(req.method)) { res.statusCode = 405; res.setHeader('Allow', 'GET, HEAD'); res.end(); return; }
    const url = new URL(req.url, origin);
    const fromQuery = url.searchParams.get('slug') ? { kind: 'product', key: url.searchParams.get('slug') } : url.searchParams.get('date') ? { kind: 'archive', key: url.searchParams.get('date') } : null;
    const target = wallTarget(url.pathname) || fromQuery;
    const kind = target?.kind === 'archive' ? 'archive' : 'product';
    const html = deps.template?.[kind] ?? await loaders[kind]();
    const env = deps.env || process.env;
    // Without the database (local previews) the browser loads everything itself.
    if (!deps.db && !v2dbConfig(env)) { res.setHeader('Cache-Control', 'no-store'); res.statusCode = 200; res.end(req.method === 'HEAD' ? '' : html); return; }
    let body, status = 200;
    try {
      const db = deps.db || v2db(env);
      if (kind === 'archive') {
        const snapshot = validDate(target?.key) ? await rows(db.from('daily_snapshots').select('snapshot_date,rankings').eq('snapshot_date', target.key).maybeSingle()) : null;
        if (!snapshot) status = 404;
        body = renderArchivePage(html, validDate(target?.key) ? target.key : 'unknown', snapshot);
      } else {
        const product = validSlug(target?.key) ? await rows(db.from('listings').select('slug,name,tagline,description,url,logo_url,status,launched_at,rating_avg,rating_count,category_slug,user_id').eq('slug', target.key).maybeSingle()) : null;
        const live = product?.status === 'active' ? product : null;
        if (url.searchParams.get('card') === 'launch') {
          if (!live) { res.statusCode=404; return res.end(); }
          const { launchCard } = await import('./launch-card.mjs');
          const image = await launchCard(live, v2dbConfig(env)?.url);
          res.setHeader('Content-Type','image/png');
          res.setHeader('Cache-Control','public, max-age=120, s-maxage=600');
          return res.end(req.method==='HEAD' ? undefined : image);
        }
        // Queued listings are still shown to their owner by the browser script, so the page keeps its template.
        if (!live) status = 404;
        let related = {};
        if (live) {
          try {
            const [similar, maker] = await Promise.all([
              rows(db.from('listings').select('slug,name').eq('status', 'active').eq('category_slug', live.category_slug || 'other').neq('slug', live.slug).order('total_points', { ascending: false }).limit(6)),
              live.user_id ? rows(db.from('listings').select('slug,name').eq('status', 'active').eq('user_id', live.user_id).neq('slug', live.slug).order('total_points', { ascending: false }).limit(6)) : [],
            ]);
            const seen = new Set();
            related = { similar: (similar || []).filter(item => !seen.has(item.slug) && seen.add(item.slug)), maker: (maker || []).filter(item => !seen.has(item.slug) && seen.add(item.slug)) };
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
