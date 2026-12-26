import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWallPageHandler, renderArchivePage, renderProductPage, wallTarget } from '../server/wall-page.mjs';
import { buildSitemapEntries } from '../server/sitemap.mjs';
import { makePublicRouter } from '../server/public-router.mjs';

const template = `<!doctype html><html><head><title>Product | Digivated</title><meta name="description" content="x"><meta name="robots" content="noindex,follow"><link rel="canonical" href="https://digivated.com/wall-product"><meta property="og:url" content="https://digivated.com/wall-product"><meta property="og:title" content="x"><meta name="twitter:title" content="x"><script type="application/ld+json">{}</script></head><body><div class="wall-product-heading" data-product-heading><h1>Product details</h1></div><p data-product-status role="status">Loading product…</p><p class="wall-description" data-description></p><nav class="internal-links" data-internal-links hidden></nav></body></html>`;
const archive = `<!doctype html><html><head><title>Daily Archive | Digivated</title><meta name="description" content="x"><meta name="robots" content="noindex,follow"><link rel="canonical" href="https://digivated.com/daily"><script type="application/ld+json">{}</script></head><body><h1>Daily Archive<span>.</span></h1><p class="wall-note" data-archive-status role="status">Loading the archive…</p><div data-archive-results></div></body></html>`;
const product = { slug: 'fieldnotes', name: 'Fieldnotes <b>', tagline: 'Notes for field teams', description: 'Capture notes offline.', url: 'https://fieldnotes.example', status: 'active', rating_avg: 4.5, rating_count: 2, logo_url: null, launched_at: '2026-12-01T00:00:00Z' };

function fakeDb(row, table = 'listings') {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: row, error: null }) };
  return { from: name => { assert.equal(name, table); return query; } };
}
function call(handler, url) {
  return new Promise(resolve => {
    const headers = {};
    const res = { statusCode: 200, setHeader: (k, v) => { headers[k.toLowerCase()] = v; }, getHeader: k => headers[k.toLowerCase()], end: body => resolve({ status: res.statusCode, headers, body }) };
    handler({ method: 'GET', url }, res);
  });
}

test('wall paths map to product and daily pages', () => {
  assert.deepEqual(wallTarget('/p/fieldnotes'), { kind: 'product', key: 'fieldnotes' });
  assert.deepEqual(wallTarget('/daily/2026-12-01'), { kind: 'archive', key: '2026-12-01' });
  assert.equal(wallTarget('/daily'), null);
  assert.equal(wallTarget('/pricing'), null);
});

test('a live product page arrives with its own title, canonical, schema and heading', () => {
  const html = renderProductPage(template, product);
  assert.match(html, /<title>Fieldnotes &lt;b&gt;: Notes for field teams \| Digivated<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/digivated\.com\/p\/fieldnotes">/);
  assert.match(html, /property="og:url" content="https:\/\/digivated\.com\/p\/fieldnotes"/);
  assert.doesNotMatch(html, /noindex/);
  assert.match(html, /<h1>Fieldnotes &lt;b&gt;<\/h1>/);
  assert.match(html, /data-product-status role="status">Notes for field teams</);
  const json = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
  const app = json['@graph'].find(node => node['@type'] === 'SoftwareApplication');
  assert.equal(app.aggregateRating.ratingCount, 2);
  assert.equal(app.url, 'https://fieldnotes.example');
});

test('missing products and empty dates are 404 and noindex', async () => {
  const missing = await call(makeWallPageHandler({ db: fakeDb(null), template: { product: template } }), '/p/nope');
  assert.equal(missing.status, 404);
  assert.match(missing.body, /noindex/);
  const queued = await call(makeWallPageHandler({ db: fakeDb({ ...product, status: 'queued' }), template: { product: template } }), '/p/fieldnotes');
  assert.equal(queued.status, 404);
  const day = await call(makeWallPageHandler({ db: fakeDb(null, 'daily_snapshots'), template: { archive } }), '/daily/2026-12-01');
  assert.equal(day.status, 404);
  const live = await call(makeWallPageHandler({ db: fakeDb(product), template: { product: template } }), '/p/fieldnotes');
  assert.equal(live.status, 200);
  assert.match(live.headers['cache-control'], /s-maxage/);
});

test('titles and descriptions do not repeat the name or tagline, and logos are absolute', () => {
  const html = renderProductPage(template, { ...product, name: 'ShipPress', tagline: 'ShipPress builds WordPress sites with AI', description: 'ShipPress builds WordPress sites with AI. Runs locally.', logo_url: '/media/project-logos/a.webp' });
  assert.match(html, /<title>ShipPress builds WordPress sites with AI \| Digivated<\/title>/);
  assert.match(html, /name="description" content="ShipPress builds WordPress sites with AI\. Runs locally\."/);
  assert.match(html, /"image":"https:\/\/digivated\.com\/media\/project-logos\/a\.webp"/);
});

test('a daily snapshot lists its ranked products as HTML and an ItemList', () => {
  const html = renderArchivePage(archive, '2026-12-01', { rankings: [{ slug: 'fieldnotes', name: 'Fieldnotes', points: 12 }, { slug: 'Bad Slug', name: 'x', points: 1 }] });
  assert.match(html, /<a href="\/p\/fieldnotes">Fieldnotes<\/a><strong>12 pts<\/strong>/);
  assert.doesNotMatch(html, /Bad Slug/);
  assert.match(html, /<link rel="canonical" href="https:\/\/digivated\.com\/daily\/2026-12-01">/);
  assert.match(html, /"@type":"ItemList"/);
  assert.match(html, /<h1>2026-12-01<span>/);
});

test('the router serves wall pages from their public paths', async () => {
  let seen;
  const router = makePublicRouter({ 'wall-page': (req, res) => { seen = req.url; res.end(); } });
  await new Promise(resolve => router({ url: '/p/fieldnotes', method: 'GET' }, { end: resolve, setHeader() {} }));
  assert.equal(seen, '/p/fieldnotes');
});

test('the sitemap lists live wall products and daily snapshots', () => {
  const locs = buildSitemapEntries({ wallListings: [{ slug: 'fieldnotes', launched_at: '2026-12-01T00:00:00Z' }, { slug: '../x' }], wallDays: [{ snapshot_date: '2026-12-01' }] }).map(entry => entry.loc);
  assert.ok(locs.includes('https://digivated.com/p/fieldnotes'));
  assert.ok(locs.includes('https://digivated.com/daily/2026-12-01'));
  assert.ok(locs.includes('https://digivated.com/submit'));
  assert.ok(!locs.includes('https://digivated.com/launch'));
  assert.ok(!locs.some(loc => loc.includes('..')));
});

test('a live product page links similar and maker products server side', () => {
  const html = renderProductPage(template, { ...product, category_slug: 'productivity' }, {
    similar: [{ slug: 'notes-two', name: 'Notes Two' }, { slug: 'Bad Slug', name: 'Nope' }],
    maker: [{ slug: 'maker-tool', name: 'Maker Tool' }],
  });
  assert.match(html, /More productivity <a href="\/p\/notes-two">Notes Two<\/a>/);
  assert.match(html, /More from this maker <a href="\/p\/maker-tool">Maker Tool<\/a>/);
  assert.match(html, /href="\/directory#productivity"/);
  assert.match(html, /href="\/daily\/2026-12-01"/);
  assert.doesNotMatch(html, /Bad Slug/);
});
