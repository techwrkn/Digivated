import { redisClient } from '../server/submissions.mjs';
import { directoryIsHidden, publicDirectoryListing } from '../server/directory-listings.mjs';

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export default async function handler(req, res) {
  const slug = new URL(req.url, 'https://digivated.com').searchParams.get('slug') || '';
  let listing = null;
  try {
    const redis = redisClient(process.env);
    const id = await redis(['GET', `digivated:directory-listing:slug:${slug}`]);
    if (id) {
      const raw = await redis(['GET', `digivated:directory-listing:${id}`]);
      const record = raw ? JSON.parse(raw) : null;
      if (record?.status?.startsWith('active_') && !await directoryIsHidden(redis, id)) listing = publicDirectoryListing(record);
    }
  } catch { /* fall through to 404 */ }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!listing) {
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'no-store');
    return res.end('<!doctype html><title>Directory not found | Digivated</title><meta name="robots" content="noindex"><p>Directory not found. <a href="/directories">Browse startup directories</a></p>');
  }
  const canonical = `https://digivated.com${listing.path}`;
  const schema = {
    '@context': 'https://schema.org', '@type': 'WebSite', name: listing.name,
    url: `https://${listing.domain}`, description: listing.description,
    subjectOf: { '@type': 'WebPage', '@id': canonical },
  };
  res.statusCode = 200;
  res.setHeader('Cache-Control', 'public, no-cache');
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(listing.name)} directory listing | Digivated</title>
<meta name="description" content="${esc(listing.description)}">
<link rel="canonical" href="${canonical}">
<meta property="og:title" content="${esc(listing.name)} directory listing | Digivated">
<meta property="og:description" content="${esc(listing.description)}">
<meta property="og:url" content="${canonical}">
<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>
<style>body{font-family:system-ui,sans-serif;background:#eef0f4;color:#111;margin:0}main{max-width:760px;margin:40px auto;background:#fff;padding:32px;border-radius:16px}a{color:#2456d6}.meta{color:#5b6472}img{width:48px;height:48px;object-fit:contain}</style>
</head><body><main>
<p><a href="/directories">Startup directories</a></p>
<img src="https://icons.duckduckgo.com/ip3/${esc(listing.domain)}.ico" alt="">
<h1>${esc(listing.name)}</h1>
<p class="meta">Owner listed (${esc(listing.focus)}, Entry ${esc(listing.price)}, Domain Rating not verified yet)</p>
<p>${esc(listing.description)}</p>
<p><a href="${esc(listing.url)}" rel="noopener">Visit ${esc(listing.domain)}</a></p>
<p class="meta">${listing.paid ? 'Permanent followed listing.' : 'Followed while the official Digivated badge stays live on their site.'}</p>
</main></body></html>`);
}
