import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PAGE_SIZE, makeProductsHandler, productQuery, renderElsewhere, renderProducts } from '../server/products-page.mjs';
import { loadProducts } from '../server/products-data.mjs';
import { categoryDestination } from '../server/category-links.mjs';
import { productAnswers } from '../src/data/public-answers.mjs';

const template = '<!doctype html><html><head><title>x</title><meta name="description" content="x"><link rel="canonical" href="https://digivated.com/categories"><script type="application/ld+json">{}</script></head><body><main><h1 id="top">All</h1><p><span data-products-intro>Words.</span></p><div data-products-view><p>The list didn’t load.</p></div><section class="product-answers" data-products-answers><h2>Good to know</h2></section><div data-products-facts></div><div data-products-elsewhere></div></main></body></html>';
const now = Date.parse('2026-12-28T12:00:00Z');
const product = (index, more = {}) => ({
  id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`, slug: `tool-${index}`, name: `Tool ${index}`, tagline: 'Does a thing', url: `https://tool-${index}.example/`,
  logo_url: '', category_slug: 'ai', launched_at: new Date(Date.UTC(2026, 11, 27) - index * 86400000).toISOString(), created_at: '2026-10-01T00:00:00Z',
  total_points: index, upvotes: 0, badge_active: false, is_dofollow: false, ...more,
});
const many = Array.from({ length: 30 }, (_, index) => product(index, index % 3 ? {} : { category_slug: 'design' }));
const ask = query => productQuery(new URLSearchParams(query));
const slugs = html => [...html.matchAll(/data-slug="([^"]+)"/g)].map(match => match[1]);
const graph = html => JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1])['@graph'];
const canonical = html => /rel="canonical" href="([^"]+)"/.exec(html)[1];

async function call(handler, url, method = 'GET') {
  const headers = {};
  const res = { statusCode: 200, setHeader: (key, value) => { headers[key.toLowerCase()] = value; }, end(body) { this.body = body || ''; } };
  await handler({ method, url, headers: {} }, res);
  return { status: res.statusCode, headers, body: res.body };
}
const store = listings => ({ from: table => {
  const all = table === 'listings' ? listings : listings.filter(item => item.upvotes).map(item => ({ id: item.id, listing_id: item.id, points: item.upvotes }));
  const query = { range: async (from, to) => ({ data: all.slice(from, to + 1), error: null }) };
  for (const step of ['select', 'eq', 'order']) query[step] = () => query;
  return query;
} });
const handler = (listings, more = {}) => makeProductsHandler({ template, db: store(listings), sources: async () => ({}), env: {}, ...more });

test('the list opens newest first, with a page, a category, a date and a way out for each product', () => {
  const html = renderProducts(template, { listings: [...many].reverse(), now });
  assert.equal(PAGE_SIZE, 24);
  assert.deepEqual(slugs(html), many.slice(0, 24).map(item => item.slug));
  assert.match(html, /<h1 id="top">Products<\/h1>/);
  assert.match(html, /Browse 30 apps, AI tools and side projects by independent makers\./);
  assert.match(html, /<h3><a href="\/p\/tool-0">Tool 0<\/a><\/h3>/);
  assert.match(html, /<time datetime="2026-12-27">Dec 27<\/time>/);
  assert.match(html, /href="\/api\/ref\/tool-0" target="_blank" rel="nofollow noopener"/);
  assert.match(html, /Showing 24 of 30/);
  assert.match(html, /href="\/categories\?page=2" rel="next" data-more/);
  assert.match(html, /href="\/categories\/ai-tools"/);
  assert.doesNotMatch(html, /class="[^"]*product-topics/);
  assert.doesNotMatch(html, /Marketing/);
  assert.match(html, /noindex/);
});

test('a paid dofollow link goes straight to the site; every other visit goes through the counter', () => {
  const html = renderProducts(template, { listings: [product(1, { is_dofollow: true })], now });
  assert.match(html, /class="product-visit" href="https:\/\/tool-1\.example\/" target="_blank" rel="noopener"[^>]* data-direct/);
  const unsafe = renderProducts(template, { listings: [product(1, { is_dofollow: true, url: 'javascript:alert(1)', logo_url: 'data:text/html,x' })], now });
  assert.doesNotMatch(unsafe, /javascript:|data:text/);
});

test('search reads names, taglines, categories and websites, and puts the closest names first', () => {
  const listings = [
    product(0, { name: 'Notes', tagline: 'Turns résumé drafts into letters' }), product(1, { name: 'Best Résumé' }),
    product(2, { name: 'Resume Pilot' }), product(3, { name: 'Other', url: 'https://www.pixel-shop.example/a' }), product(4, { name: 'Else', category_slug: 'marketing' }),
  ];
  assert.deepEqual(slugs(renderProducts(template, { listings, query: ask('q=resume'), now })), ['tool-2', 'tool-1', 'tool-0']);
  assert.deepEqual(slugs(renderProducts(template, { listings, query: ask('q=pixel-shop'), now })), ['tool-3']);
  assert.deepEqual(slugs(renderProducts(template, { listings, query: ask('q=MARKETING'), now })), ['tool-4']);
  const none = renderProducts(template, { listings, query: ask({ q: '"><script>x</script>' }), now });
  assert.doesNotMatch(none, /<script>x/);
  assert.match(none, /Nothing here matches/);
  assert.match(renderProducts(template, { listings, query: ask('q=resume'), now }), /noindex,follow/);
});

test('every order works, and points show only when they decide the order', () => {
  const listings = [product(0, { name: 'beta', upvotes: 2 }), product(1, { name: 'Alpha', upvotes: 9 }), product(2, { name: 'Gamma', total_points: 1234 })];
  assert.deepEqual(slugs(renderProducts(template, { listings, query: ask('sort=name'), now })), ['tool-1', 'tool-0', 'tool-2']);
  assert.deepEqual(slugs(renderProducts(template, { listings, query: ask('sort=upvotes'), now })), ['tool-1', 'tool-0', 'tool-2']);
  const points = renderProducts(template, { listings, query: ask('sort=points'), now });
  assert.deepEqual(slugs(points), ['tool-2', 'tool-1', 'tool-0']);
  assert.match(points, /<span>1,234 points<\/span>/);
  assert.doesNotMatch(renderProducts(template, { listings, now }), /1,234 points/);
  assert.deepEqual(ask('sort=nonsense&page=-4&q=%20'), { q: '', sort: 'newest', page: 1 });
});

test('search engines get one address for each page of the list, not one for each order or search', () => {
  assert.equal(canonical(renderProducts(template, { listings: many, query: ask('sort=name'), now })), 'https://digivated.com/categories');
  const second = renderProducts(template, { listings: many, query: ask('page=2'), now });
  assert.equal(canonical(second), 'https://digivated.com/categories?page=2');
  assert.match(second, /<title>Indie product and AI startup directory, page 2 \| Digivated<\/title>/);
  assert.match(second, /Showing 25 to 30 of 30/);
  assert.match(second, /<a href="\/categories\?sort=newest" aria-label="Page 1">1<\/a>/);
  assert.doesNotMatch(second, /noindex|Good to know|"FAQPage"/);
  assert.equal(slugs(second).length, 6);
  assert.equal(canonical(renderProducts(template, { listings: many, query: ask('q=tool&page=2'), now })), 'https://digivated.com/categories');
});

test('every page of a long list is one link away from the first', () => {
  const html = renderProducts(template, { listings: Array.from({ length: 120 }, (_, index) => product(index)), now });
  for (const page of [2, 3, 4, 5]) assert.ok(html.includes(`href="/categories?page=${page}" aria-label="Page ${page}"`), `page ${page}`);
  assert.match(renderProducts(template, { listings: many, query: ask('q=tool&sort=name'), now }), /href="\/categories\?q=tool&amp;sort=name&amp;page=2" aria-label="Page 2"/);
  assert.doesNotMatch(renderProducts(template, { listings: many.slice(0, 5), now }), /aria-label="Page/);
});

test('each list sums itself up in facts that hold', () => {
  const facts = html => /<section class="product-facts"[\s\S]*?<\/section>/.exec(html)?.[0] || '';
  const plain = html => facts(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/ ([,.)])/g, '$1').trim();
  const listings = [product(0, { upvotes: 4 }), product(1, { upvotes: 4, category_slug: 'design' }), product(2, { total_points: 1500 })];
  assert.equal(plain(renderProducts(template, { listings, now })), 'On Digivated right now As of December 28, 2026, 3 products by independent makers are live: 2 AI tools and 1 design product. The newest are Tool 0, Tool 1 and Tool 2. Tool 2 has the most points (1,500). Points come from upvotes, referral visits and reviews, or can be bought at $0.10 each. See how The Floor works.');
  const design = renderProducts(template, { key: 'design', listings, now });
  assert.match(plain(design), /^Design products on Digivated right now As of December 28, 2026, 1 design product by independent makers is live\. Points/);
  assert.equal(facts(renderProducts(template, { listings, query: ask('q=tool'), now })), '', 'a search has no summary');
  assert.equal(facts(renderProducts(template, { listings: many, query: ask('page=2'), now })), '');
  assert.equal(facts(renderProducts(template, { listings: [], now })), '');
});

test('structured data names the shown products, the questions and the newest date', () => {
  const nodes = graph(renderProducts(template, { listings: many, now }));
  const page = nodes.find(node => node['@type'] === 'CollectionPage');
  const list = nodes.find(node => node['@type'] === 'ItemList');
  assert.equal(page.mainEntity['@id'], list['@id']);
  assert.equal(page.dateModified, '2026-12-27T00:00:00.000Z');
  assert.equal(list.numberOfItems, 30);
  assert.equal(list.itemListElement.length, 24);
  assert.deepEqual(list.itemListElement[0], { '@type': 'ListItem', position: 1, name: 'Tool 0', url: 'https://digivated.com/p/tool-0', description: 'Does a thing' });
  assert.equal(graph(renderProducts(template, { listings: many, query: ask('page=2'), now })).find(node => node['@type'] === 'ItemList').itemListElement[0].position, 25);
  const questions = nodes.find(node => node['@type'] === 'FAQPage')?.mainEntity;
  assert.deepEqual(questions.map(item => item.name), productAnswers.map(item => item.question));
  assert.deepEqual(nodes.find(node => node['@type'] === 'BreadcrumbList').itemListElement.map(item => item.name), ['Home', 'Categories']);
  const source = readFileSync(new URL('../src/pages/products.astro', import.meta.url), 'utf8');
  assert.match(source, /productAnswers\.map/, 'the questions in the schema are shown on the page');
});

test('the handler serves lists, forwards old links and says so when something is missing', async () => {
  const get = handler(many);
  for (const suffix of ['', '?q=ledger&page=2', '?sort=points']) {
    const moved = await call(get, '/products' + suffix);
    assert.deepEqual([moved.status, moved.headers.location], [301, '/categories' + suffix]);
  }
  const page = await call(get, '/categories?sort=newest');
  assert.equal(page.status, 200);
  assert.match(page.headers['cache-control'], /s-maxage=120/);
  assert.equal(slugs(page.body).length, 24);
  const design = await call(get, '/categories/design');
  assert.match(design.body, /<h1 id="top">Design<\/h1>/);
  assert.equal(slugs(design.body).length, 10);
  assert.deepEqual(graph(design.body).find(node => node['@type'] === 'BreadcrumbList').itemListElement.map(item => item.name), ['Home', 'Categories', 'Design']);
  assert.equal((await call(get, '/api/wall-page?category=design')).status, 200);
  const old = await call(get, '/products?category=AI%20Agents&utm_source=x');
  assert.deepEqual([old.status, old.headers.location], [301, '/categories/ai-tools?utm_source=x']);
  const lost = await call(get, '/categories/nope');
  assert.equal(lost.status, 404);
  assert.match(lost.body, /Category not found/);
  const beyond = await call(get, '/categories?page=9');
  assert.equal(beyond.status, 404);
  assert.match(beyond.body, /That page is empty/);
  assert.equal((await call(get, '/categories?q=zzz')).status, 200);
  assert.equal((await call(get, '/categories?sort=newest', 'POST')).status, 405);
  assert.equal((await call(get, '/categories?sort=newest', 'HEAD')).body, '');
});

test('without the database the page stays up and stays out of search', async () => {
  const log = console.error; console.error = () => {};
  try {
    const broken = { from: () => { throw new Error('offline'); } };
    const down = await call(handler([], { db: broken }), '/categories?sort=newest');
    assert.equal(down.status, 503);
    assert.equal(down.headers['cache-control'], 'no-store');
    assert.match(down.headers['x-robots-tag'], /noindex/);
    assert.match(down.body, /The list didn’t load/);
  } finally { console.error = log; }
});

test('products load past the thousand-row limit, each with its own upvotes', async () => {
  const listings = Array.from({ length: 2300 }, (_, index) => product(index, { upvotes: index % 2 }));
  const loaded = await loadProducts({ db: store(listings), env: {} });
  assert.equal(loaded.length, 2300);
  assert.deepEqual(loaded.slice(2298).map(item => item.upvotes), [0, 1]);
  assert.equal(await loadProducts({ env: {} }), null);
});

test('links under the list go only to canonical sitemap entries and encode public text', () => {
  const html = renderElsewhere({
    creators: [{ name: 'Ada & <b>', path: '/creator/ada' }, { name: 'Other', path: '/admin' }],
    wallDays: [{ snapshot_date: '2026-01-01' }],
    threads: [{ slug: 'first-thread', title: 'Questions & answers' }],
  });
  for (const path of ['/creator/ada', '/daily/2026-01-01', '/threads/first-thread']) assert.ok(html.includes(`href="${path}"`), path);
  assert.match(html, /Ada &amp; &lt;b&gt;/);
  assert.doesNotMatch(html, /admin|<b>/);
  assert.equal(renderElsewhere({}), '');
});

test('old directory categories resolve to a known topic and retain campaign tags', () => {
  for (const [old, target] of [['AI Agents','ai-tools'], ['Apps','productivity'], ['Design & Creative','design'], ['Developer Tools','developer-tools'], ['Marketing & SEO','marketing'], ['Business & Operations','business'], ['Other','other-products']]) {
    const params = new URLSearchParams({ category: old, part: 'directory', utm_source: 'old link' });
    assert.equal(categoryDestination(params), '/categories/' + target + '?utm_source=old+link');
  }
  for (const category of ['', 'unknown', 'constructor', '//example.com']) {
    assert.equal(categoryDestination(new URLSearchParams({ category })), '');
  }
});

test('a member learns which shown products they upvoted or own, and nobody else’s', async t => {
  const { handleWall } = await import('../server/v2-api.mjs');
  const member = '01000000-0000-4000-8000-000000000001';
  const variables = {
    COMMUNITY_SUPABASE_URL: 'https://auth-fixture.supabase.co', COMMUNITY_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    DIGIVATED_V2_SUPABASE_URL: 'https://db-fixture.supabase.co', DIGIVATED_V2_SUPABASE_SECRET_KEY: 'sb_secret_fixture',
  };
  for (const [name, value] of Object.entries(variables)) {
    const original = process.env[name];
    process.env[name] = value;
    t.after(() => { if (original === undefined) delete process.env[name]; else process.env[name] = original; });
  }
  const claims = Buffer.from(JSON.stringify({ sub: member, email: 'a@example.com', amr: [{ method: 'password' }] })).toString('base64url');
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(new Request(input, init).url);
    if (url.hostname === 'auth-fixture.supabase.co') return Response.json({ id: member, email: 'a@example.com', email_confirmed_at: new Date().toISOString() });
    if (url.pathname.startsWith('/rest/v1/rpc/')) return Response.json(null);
    asked.push([url.pathname.split('/').at(-1), url.searchParams.get('user_id')]);
    return Response.json(url.pathname.endsWith('/listings') ? [{ id: product(3).id }] : [{ listing_id: product(2).id }]);
  });
  const read = async headers => {
    let body = '';
    const res = { statusCode: 200, headers: {}, setHeader(key, value) { this.headers[key.toLowerCase()] = value; }, end(text) { body = text; this.writableEnded = true; } };
    await handleWall({ method: 'GET', url: `/api/wall?view=votes&ids=${product(2).id},${product(3).id},nope`, headers }, res);
    assert.equal(res.statusCode, 200);
    assert.match(res.headers['cache-control'], /no-store/);
    return JSON.parse(body);
  };
  assert.deepEqual(await read({}), { upvoted: [], owned: [] });
  assert.equal(asked.length, 0, 'a guest asks the database nothing');
  assert.deepEqual(await read({ authorization: `Bearer h.${claims}.s` }), { upvoted: [product(2).id], owned: [product(3).id] });
  assert.deepEqual(asked.filter(([table]) => ['listings', 'digivated_v2_upvotes'].includes(table)).map(([, user]) => user), ['eq.' + member, 'eq.' + member]);
});

test('the category browser counts the same products as the collection pages', async () => {
  const listings = [
    product(0, { slug: 'autopod', category_slug: 'ai' }),
    product(1, { slug: 'buildmyshopai', category_slug: 'other' }),
    product(2, { slug: 'maczentra', category_slug: 'productivity' }),
  ];
  const browse = handler(listings, {
    categoryDirectoryTemplate: '<main><ul><!--CATEGORY_INDEX--><!--/CATEGORY_INDEX--></ul></main>',
  });
  const index = await call(browse, '/categories');
  assert.equal(index.status, 200);
  assert.match(index.body, /href="\/categories\/e-commerce"[\s\S]*?aria-label="2 products"/);
  assert.doesNotMatch(index.body, /href="\/categories\/video-audio"/);
  const shop = await call(browse, '/categories/e-commerce');
  assert.deepEqual(slugs(shop.body), ['autopod', 'buildmyshopai']);
  assert.match(shop.body, /noindex,follow/);
  const primary = await call(browse, '/categories/ai-tools');
  assert.deepEqual(slugs(primary.body), ['autopod']);
  assert.equal(canonical((await call(browse, '/categories?q=autopod')).body), 'https://digivated.com/categories');
});
