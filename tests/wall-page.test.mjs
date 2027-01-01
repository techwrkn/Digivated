import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWallPageHandler, renderArchivePage, renderCategoryPage, renderProductPage, wallTarget } from '../server/wall-page.mjs';
import { buildSitemapEntries } from '../server/sitemap.mjs';
import { makePublicRouter } from '../server/public-router.mjs';
import { handleReferral } from '../server/v2-api.mjs';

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

test('the links of test mode’s made-up product open its guide, unless a real product has the name', async t => {
  const open = row => call(makeWallPageHandler({ db: fakeDb(row), template: { product: template } }), '/p/example-app');
  const guided = await open(null);
  assert.deepEqual([guided.status, guided.headers.location], [307, '/developers/api#sandbox']);
  assert.equal((await open({ ...product, slug: 'example-app' })).status, 200);
  assert.equal((await open({ ...product, slug: 'example-app', status: 'queued' })).status, 404);
  // Its referral link does the same, and counts nothing.
  const env = { DIGIVATED_V2_SUPABASE_URL: 'https://fixture.supabase.co', DIGIVATED_V2_SUPABASE_SECRET_KEY: 'fixture' }, before = { ...process.env }, asked = [];
  Object.assign(process.env, env);
  t.after(() => { for (const name of Object.keys(env)) if (before[name] === undefined) delete process.env[name]; else process.env[name] = before[name]; });
  t.mock.method(globalThis, 'fetch', async url => { asked.push(new URL(url).pathname); return new Response('[]', { headers: { 'content-type': 'application/json' } }); });
  const visit = slug => call(handleReferral, '/api/ref/' + slug), sent = await visit('example-app');
  assert.deepEqual([sent.status, sent.headers.location], [302, '/developers/api#sandbox']);
  assert.equal((await visit('nobody')).status, 404);
  assert.deepEqual(asked, ['/rest/v1/listings', '/rest/v1/listings']);
});

test('titles and descriptions do not repeat the name or tagline, and logos are absolute', () => {
  const html = renderProductPage(template, { ...product, name: 'ShipPress', tagline: 'ShipPress builds WordPress sites with AI', description: 'ShipPress builds WordPress sites with AI. Runs locally.', logo_url: '/media/project-logos/a.webp' });
  assert.match(html, /<title>ShipPress builds WordPress sites with AI \| Digivated<\/title>/);
  assert.match(html, /name="description" content="ShipPress builds WordPress sites with AI\. Runs locally\. See the rank, points and reviews for ShipPress on Digivated[^"]*"/);
  assert.match(html, /"image":"https:\/\/digivated\.com\/media\/project-logos\/a\.webp"/);
});

test('a daily snapshot lists its ranked products as HTML and an ItemList', () => {
  const html = renderArchivePage(archive, '2026-12-01', { rankings: [{ slug: 'fieldnotes', name: 'Fieldnotes', points: 12 }, { slug: 'Bad Slug', name: 'x', points: 1 }] });
  assert.match(html, /<a href="\/p\/fieldnotes">Fieldnotes<\/a><strong>12 pts<\/strong>/);
  assert.doesNotMatch(html, /Bad Slug/);
  assert.match(html, /<link rel="canonical" href="https:\/\/digivated\.com\/daily\/2026-12-01">/);
  assert.match(html, /"@type":"ItemList"/);
  assert.match(html, /<h1>December 1, 2026<span>/);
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
    archiveDate: '2026-12-01',
    similar: [{ slug: 'notes-two', name: 'Notes Two' }, { slug: 'Bad Slug', name: 'Nope' }],
    maker: [{ slug: 'maker-tool', name: 'Maker Tool' }],
  });
  assert.match(html, /More productivity <a href="\/p\/notes-two">Notes Two<\/a>/);
  assert.match(html, /More from this maker <a href="\/p\/maker-tool">Maker Tool<\/a>/);
  assert.match(html, /href="\/categories\/productivity"/);
  assert.match(html, /href="\/daily\/2026-12-01"/);
  assert.doesNotMatch(html, /Bad Slug/);
});

test('category pages are real, thin ones noindex, unknown ones 404', async () => {
  const dirTemplate = '<!doctype html><html><head><title>Directory | Digivated</title><meta name="description" content="x"><link rel="canonical" href="https://digivated.com/products"><script type="application/ld+json">{}</script></head><body><h1>All indie products</h1><div data-products-view></div></body></html>';
  const items = Array.from({ length: 6 }, (_, i) => ({ slug: 'tool-' + i, name: 'Tool ' + i, tagline: 'Does a thing' }));
  const html = renderCategoryPage(dirTemplate, 'ai-tools', items);
  assert.match(html, /<title>AI tools launched by indie makers \| Digivated<\/title>/);
  assert.match(html, /rel="canonical" href="https:\/\/digivated\.com\/categories\/ai-tools"/);
  assert.match(html, /href="\/p\/tool-0"/);
  assert.doesNotMatch(html, /noindex/);
  const thin = renderCategoryPage(dirTemplate, 'design', items.slice(0, 2));
  assert.match(thin, /noindex/);
  assert.equal(renderCategoryPage(dirTemplate, 'nope', items), null);
  assert.deepEqual(wallTarget('/categories/ai-tools'), { kind: 'category', key: 'ai-tools' });
  const locs = buildSitemapEntries({ wallListings: items.map(item => ({ ...item, category_slug: 'ai' })) }).map(e => e.loc);
  assert.ok(locs.includes('https://digivated.com/categories/ai-tools'));
  const thinLocs = buildSitemapEntries({ wallListings: items.slice(0, 2).map(item => ({ ...item, category_slug: 'design' })) }).map(e => e.loc);
  assert.equal(thinLocs.includes('https://digivated.com/categories/design'), false);
});

test('empty daily boards are noindex and archive pages explain themselves', () => {
  const empty = renderArchivePage(archive, '2026-12-02', { rankings: [] });
  assert.match(empty, /noindex/);
  assert.match(empty, /No products earned points on December 2, 2026 UTC/);
  assert.match(empty, /complete frozen result for the date, not a missing page/);
  assert.match(empty, /href="\/categories"/);
  const emptyLocs = buildSitemapEntries({ wallDays: [{ snapshot_date: '2026-12-02', rankings: [] }] }).map(e => e.loc);
  assert.equal(emptyLocs.includes('https://digivated.com/daily/2026-12-02'), false);
  const html = renderArchivePage(archive, '2026-12-01', { rankings: [{ slug: 'fieldnotes', name: 'Fieldnotes', points: 12 }] });
  assert.match(html, /frozen Today LIVE ranking/);
  assert.match(html, /href="\/how-the-floor-works"/);
  assert.doesNotMatch(html, /noindex/);
});

test('product page links the maker profile server side without the user id', () => {
  const html = renderProductPage(template, { ...product, category_slug: 'ai' }, {
    makerProfile: { name: 'Ada <b>', path: '/creator/ada' },
  });
  assert.match(html, /Made by <a href="\/creator\/ada">Ada &lt;b&gt;<\/a>/);
  assert.match(html, /href="\/categories\/ai-tools"/);
});

test('launch tickets use the all-time board and stay private until a listing goes live', async () => {
  const db = fakeDb(product);
  let query;
  db.rpc = async (name,params) => {
    query = [name,params];
    return { data:[{rank:3,total_points:128}], error:null };
  };
  const handler = makeWallPageHandler({db, template:{product:template}});
  const page = await call(handler,'/p/fieldnotes');
  assert.match(page.body,/twitter:image" content="https:\/\/digivated.com\/p\/fieldnotes\?card=launch/);
  const path = '/p/fieldnotes?card=launch&v=4';
  const card = await call(handler,path);
  assert.deepEqual(query,['digivated_v2_board',{mode:'all',category:null,product_slug:'fieldnotes',page_offset:0}]);
  assert.equal(card.headers['content-type'],'image/png');
  assert.equal(card.body.readUInt32BE(16),1200);
  assert.equal(card.body.readUInt32BE(20),630);
  const queued = await call(makeWallPageHandler({db:fakeDb({...product,status:'queued'}),template:{product:template}}),path);
  assert.equal(queued.status,404);
  db.rpc = async () => { throw Error('Offline'); };
  const fallback = await call(handler,path);
  assert.equal(fallback.headers['content-type'],'image/png');
  assert.notDeepEqual(fallback.body,card.body);
});

test('launch posts distinguish makers from visitors and keep the first sentence', async () => {
  const { launchCaption } = await import('../src/lib/launch-summary.mjs');
  const item = {name:'Daymark',tagline:'Plan your day around what matters most. A second sentence.'};
  assert.equal(launchCaption(item,true),'I launched Daymark on Digivated!\n\nPlan your day around what matters most.\n\nGive it an upvote here 👇');
  assert.equal(launchCaption({name:'Daymark'}),'Daymark is live on Digivated!\n\nGive it an upvote here 👇');
});

test('launch tickets render the current Digivated wordmark with the blue directory mark', async () => {
  const { launchCard } = await import('../server/launch-card.mjs');
  const { lockup } = await import('../src/lib/digi.mjs');
  const { INK } = await import('../src/lib/brand.mjs');
  const { default: sharp } = await import('sharp');
  const card = await launchCard({ ...product, rank: 3, total_points: 128 });
  const actual = await sharp(card).extract({left:556,top:50,width:224,height:44}).raw().toBuffer();
  const expected = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="224" height="44"><rect width="224" height="44" fill="#edf0f5"/><g transform="scale(.04)">${lockup('#2258dc', INK)}</g></svg>`)).raw().toBuffer();
  assert.ok(actual.equals(expected), 'The launch ticket logo differs from the site wordmark');
});

test('product markup uses the listed category and never invents a daily board', () => {
  const html = renderProductPage(template, { ...product, category_slug: 'ai' });
  assert.match(html, /"applicationCategory":"AI tools"/);
  assert.match(html, /href="\/daily"/);
  assert.doesNotMatch(html, /href="\/daily\/2026-12-01"/);
  assert.doesNotMatch(renderProductPage(template, product), /BusinessApplication/);
});

test('retired category names permanently resolve to the matching topic', async () => {
  const handle = makeWallPageHandler({ db: fakeDb(null), template: { category: template } });
  for (const [old, current] of Object.entries({
    'ai-agents':'ai-tools', 'design-creative':'design', 'marketing-seo':'marketing',
    'business-operations':'business', apps:'productivity',
  })) {
    const result = await call(handle, '/categories/' + old);
    assert.equal(result.status, 301);
    assert.equal(result.headers.location, '/categories/' + current);
  }
});

test('product overview uses public details, retains the date and omits missing facts', () => {
  const layout = template.replace('</body>', '<dl data-listing-facts></dl></body>');
  const page = renderProductPage(layout, { ...product, slug: 'autopod', description: 'Use Test Drive', launched_at: '2026-12-08T04:00:00Z', price_model: null });
  assert.match(page, /data-launched="2026-12-08"/);
  assert.match(page, /Try this/);
  assert.match(page, /href="\/categories\/e-commerce"/);
  assert.doesNotMatch(page, /<dt>Pricing/);
  assert.doesNotMatch(renderProductPage(layout, { ...product, slug:'autopod', description:'Changed' }), /Try this/);
});

test('category suggestions are crawlable, escaped and exclude the current listing', () => {
  const layout = template.replace('</body>', '<section data-suggestions hidden></section></body>');
  const page = renderProductPage(layout, { ...product, slug: 'pack-to-reality' }, { similar: [
    { slug: 'pack-to-reality', name: 'Self link' },
    { slug: 'ledger', name: 'Ledger', tagline: 'Compare <costs>', price_model:'free' },
  ] });
  assert.match(page, /More in Finance/);
  assert.match(page, /href="\/p\/ledger"/);
  assert.match(page, /Compare &lt;costs&gt;/);
  assert.doesNotMatch(page, /Self link/);
});
