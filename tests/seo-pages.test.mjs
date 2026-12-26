import test from 'node:test';
import assert from 'node:assert/strict';
import { assignSlugs, categoryPath, clipText, fallbackSlug } from '../src/lib/public-slug.mjs';
import { makeCategoryPageHandler, renderCategoryDetail, resolveCategoryName } from '../server/category-page.mjs';
import { makeDiscoverPageHandler } from '../server/discover-page.mjs';
import { makeLaunchHandler } from '../server/launch-pages.mjs';
import { hasProjectBadge } from '../server/project-site.mjs';
import { badgeSnippet } from '../server/badge-snippets.mjs';
import { renderSitemapIndex, splitSitemap } from '../server/sitemap.mjs';
import { makePublicHandler } from '../server/public-community.mjs';
import { resourceGroups } from '../src/data/link-resources.mjs';
import sharp from 'sharp';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFJkAAAAASUVORK5CYII=';
const id = 'project-one';
const record = {
  id, name: 'TLDW', creator: 'Ada', description: 'Watch a long video as a short brief you can skim.',
  category: 'AI Agents', status: 'approved', consent: true, image: png, url: 'https://tldw.example',
  date: '2026-02-02T00:00:00.000Z',
};
const categoryTemplate = '<html><head><title>CATEGORY_TITLE | Digivated</title><meta name="description" content="CATEGORY_DESCRIPTION"><link rel="canonical" href="https://digivated.com/categories/CATEGORY_SLUG"></head><body><h1>CATEGORY_NAME</h1><!--CATEGORY_PRODUCTS--></body></html>';
const indexTemplate = '<html><head><title>Categories</title></head><body><ul id="category-list"><!--CATEGORY_INDEX--><li><a href="/categories/ai-agents">AI Agents</a></li><!--/CATEGORY_INDEX--></ul></body></html>';
const discoverTemplate = '<html><head><title>Product directory | Digivated</title><link rel="canonical" href="https://digivated.com/discover"></head><body><ol><!--DIRECTORY_ROWS--><li class="is-loading"></li></ol></body></html>';
const launchTemplate = '<html><head><title>LAUNCH_TITLE | Digivated</title><meta name="description" content="LAUNCH_DESCRIPTION"><link rel="canonical" href="https://digivated.com/launch-template"></head><body><!--LAUNCH_BODY--></body></html>';

function redisFor(rows) {
  const byId = new Map(rows.map(row => [row.id, row]));
  return async command => {
    const [op, key, ...rest] = command;
    if (op === 'ZCARD') return byId.size;
    if (op === 'ZREVRANGE') return [...byId.keys()];
    if (op === 'MGET') return command.slice(1).map(item => byId.get(String(item).split(':').at(-1)) ? JSON.stringify(byId.get(String(item).split(':').at(-1))) : null);
    if (op === 'GET') return byId.get(String(key).split(':').at(-1)) ? JSON.stringify(byId.get(String(key).split(':').at(-1))) : null;
    if (op === 'SET') return 'OK';
    return null;
  };
}
function response() { return { headers: {}, statusCode: 0, setHeader(k, v) { this.headers[k] = v; }, end(body) { this.body = body; } }; }

test('readable slugs keep the earliest id on the bare name', () => {
  const map = assignSlugs([{ id: 'b', name: 'TLDW' }, { id: 'a', name: 'TLDW' }, { id: 'c', name: 'Listing' }]);
  assert.equal(map.get('a'), 'tldw');
  assert.equal(map.get('b'), fallbackSlug('TLDW', 'b'));
  assert.notEqual(map.get('c'), 'listing');
  assert.equal(clipText('alpha bravo charlie delta', 12), 'alpha bravo');
  assert.equal(resolveCategoryName('AI Agents'), 'AI Agents');
  assert.equal(resolveCategoryName('apps'), 'Productivity');
  assert.equal(categoryPath('Design & Creative'), '/categories/design-creative');
  assert.equal(new Set(resourceGroups.map(group => group.slug)).size, resourceGroups.length);
  assert.ok(resourceGroups.some(group => group.slug === 'ai-writing'));
});

test('category pages are unique documents with product links in the HTML', async () => {
  const handler = makeCategoryPageHandler({ redis: redisFor([record]), template: categoryTemplate, indexTemplate });
  const detail = response();
  await handler({ method: 'GET', url: '/categories/ai-agents' }, detail);
  assert.equal(detail.statusCode, 200);
  assert.match(detail.body, /<title>AI Agents products by indie makers \| Digivated<\/title>/);
  assert.match(detail.body, /name="description" content="Browse 1 AI Agents product launched by indie makers on Digivated, including TLDW\. Each launch page links to the product\."/);
  assert.match(detail.body, /<h1>AI Agents<\/h1><h2 class="sr-only">|<h2 class="sr-only">AI Agents products<\/h2>/);
  assert.match(detail.body, /<h1>AI Agents<\/h1>/);
  assert.match(detail.body, /rel="canonical" href="https:\/\/digivated.com\/categories\/ai-agents"/);
  assert.match(detail.body, /href="\/projects\/tldw"/);
  assert.match(detail.body, />TLDW</);
  assert.doesNotMatch(detail.body, /…/);
  const old = response();
  await handler({ method: 'GET', url: '/discover?category=AI%20Agents' }, old);
  assert.equal(old.statusCode, 301);
  assert.equal(old.headers.Location, '/categories/ai-agents');
  const legacy = response();
  await handler({ method: 'GET', url: '/discover?category=Apps' }, legacy);
  assert.equal(legacy.statusCode, 301);
  assert.equal(legacy.headers.Location, '/categories/productivity');
  const index = response();
  await handler({ method: 'GET', url: '/categories' }, index);
  assert.match(index.body, /href="\/categories\/ai-agents"/);
  assert.match(index.body, />TLDW</);
  const html = renderCategoryDetail(categoryTemplate, 'Empty', []);
  assert.match(html, /noindex,follow/);
  assert.match(html, /No published products/);
});

test('the directory grid is in the HTML and unknown category filters stay on the directory', async () => {
  const handler = makeDiscoverPageHandler({ redis: redisFor([record]), template: discoverTemplate });
  const page = response();
  await handler({ method: 'GET', url: '/discover' }, page);
  assert.equal(page.statusCode, 200);
  assert.match(page.body, /href="\/projects\/tldw"/);
  assert.match(page.body, /alt="TLDW"/);
  assert.match(page.body, /loading="eager"/);
  const unknown = response();
  await handler({ method: 'GET', url: '/discover?category=Not%20A%20Category' }, unknown);
  assert.equal(unknown.statusCode, 200);
  assert.match(unknown.body, /href="\/projects\/tldw"/);
});

test('listing and stored slugs permanently redirect to the readable project URL', async () => {
  const related = { ...record, id: 'project-two', name: 'Brief', description: 'A second agent for the same category.' };
  const handler = makeLaunchHandler({ redis: redisFor([record, related]), template: launchTemplate });
  const listing = response();
  await handler({ method: 'GET', url: `/projects/listing/${id}` }, listing);
  assert.equal(listing.statusCode, 301);
  assert.equal(listing.headers.Location, '/projects/tldw');
  const page = response();
  await handler({ method: 'GET', url: '/projects/tldw' }, page);
  assert.equal(page.statusCode, 200);
  assert.match(page.body, /<title>TLDW: Watch a long video as a short brief you can skim\. \| Digivated<\/title>/);
  assert.match(page.body, /class="launch-related-art[\s"]/);
  assert.match(page.body, /<strong>Brief<\/strong>/);
  assert.match(page.body, /href="\/projects\/brief"/);
  assert.match(page.body, /rel="canonical" href="https:\/\/digivated.com\/projects\/tldw"/);
  assert.match(page.body, /href="\/categories\/ai-agents"/);
  assert.equal(page.headers['Cache-Control'], 'private, no-store');
  assert.equal(page.headers['Vercel-CDN-Cache-Control'], 'no-store');
  assert.equal(hasProjectBadge(badgeSnippet(id), id), true);
  assert.equal(hasProjectBadge(`<a href="https://digivated.com/projects/tldw-projec" data-digivated-project="${id}">Badge</a>`, id, 'TLDW'), true);
  assert.equal(hasProjectBadge(`<a href="https://www.digivated.com/projects/tldw" data-digivated-project="${id}">Badge</a>`, id, 'TLDW'), true);
});

test('sized project thumbnails are webp and the original upload stays available', async () => {
  const bytes = await sharp({ create: { width: 64, height: 40, channels: 3, background: '#336699' } }).png().toBuffer();
  const listed = { ...record, image: `data:image/png;base64,${bytes.toString('base64')}` };
  const store = new Map([
    [`digivated:public:submission:${id}`, JSON.stringify(listed)],
    [`digivated:submission:${id}`, JSON.stringify(listed)],
  ]);
  const redis = async ([op, key]) => (op === 'GET' ? store.get(key) ?? null : null);
  const handler = makePublicHandler('projects', { redis });
  const thumb = response();
  await handler({ method: 'GET', url: `/api/projects?image=${id}&w=48` }, thumb);
  assert.equal(thumb.statusCode, 200);
  assert.equal(thumb.headers['Content-Type'], 'image/webp');
  assert.ok(Buffer.isBuffer(thumb.body) && thumb.body.length > 8 && thumb.body.length < bytes.length);
  const original = response();
  await handler({ method: 'GET', url: `/api/projects?image=${id}` }, original);
  assert.equal(original.headers['Content-Type'], 'image/png');
  assert.equal(original.body.length, bytes.length);
});

test('the sitemap index keeps news separate from the core pages', () => {
  const entries = [
    { loc: 'https://digivated.com/projects/tldw' },
    { loc: 'https://digivated.com/news' },
    { loc: 'https://digivated.com/news/a-long-story-' + 'a'.repeat(24) },
  ];
  const split = splitSitemap(entries);
  assert.equal(split.core.length, 2);
  assert.equal(split.news.length, 1);
  const xml = renderSitemapIndex(['https://digivated.com/sitemap-core.xml', 'https://digivated.com/sitemap-news.xml']);
  assert.match(xml, /<sitemapindex xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.match(xml, /sitemap-core\.xml/);
  assert.match(xml, /sitemap-news\.xml/);
});

test('www host permanently redirects to the apex domain', async () => {
  const { readFile } = await import('node:fs/promises');
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  const rule = config.redirects.find(r => r.has?.some(h => h.type === 'host' && h.value === 'www.digivated.com'));
  assert.ok(rule);
  assert.equal(rule.permanent, true);
  assert.equal(rule.destination, 'https://digivated.com/:path*');
});
