import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resourceGroups } from '../src/data/link-resources.mjs';
import { buildSitemapEntries, collectSitemapEntries, renderSitemap, sitemapLastmod, staticPublicPages } from '../server/sitemap.mjs';

const creator = '123e4567-e89b-42d3-a456-426614174000';

test('google verification handler returns the exact plain body', async () => {
  const { default: handler } = await import('../api/google-site-verification.js');
  let body = '';
  const headers = {};
  const res = { statusCode: 0, setHeader: (key, value) => { headers[key] = value; }, end: value => { body = value; } };
  handler({ method: 'GET' }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(headers['Content-Type'], 'text/plain; charset=utf-8');
  assert.equal(body, 'google-site-verification: googlef8b001e22ee0d4b9.html');
});

test('verification files are exact root responses', () => {
  const google = readFileSync(new URL('../public/googlef8b001e22ee0d4b9.html', import.meta.url));
  assert.equal(google.toString('utf8'), 'google-site-verification: googlef8b001e22ee0d4b9.html');
  const bing = readFileSync(new URL('../public/BingSiteAuth.xml', import.meta.url));
  assert.equal(bing.toString('utf8'), '<?xml version="1.0"?>\n<users>\n\t<user>38C20098BD53CC6F8FB4CB162CDDEBDE</user>\n</users>\n');
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const routes = [...config.rewrites, ...config.redirects].map(rule => `${rule.source} ${rule.destination}`);
  assert.equal(routes.some(item => /bingsiteauth/i.test(item)), false);
  const header = config.headers.find(item => item.source === '/BingSiteAuth.xml');
  assert.equal(header.headers.find(item => item.key === 'Content-Type').value, 'application/xml; charset=utf-8');
  const robots = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');
  assert.doesNotMatch(robots, /Disallow:\s*\/BingSiteAuth/i);
  assert.match(robots, /User-agent: Bingbot\nAllow: \//);
  const build = readFileSync(new URL('../scripts/build-launch-template.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(build, /rm\([^)]*BingSiteAuth/);
  const keys = readdirSync(new URL('../public/', import.meta.url)).filter(name => /^[a-f0-9]{32}\.txt$/.test(name));
  assert.equal(keys.length, 1);
  const key = keys[0].slice(0, -4);
  assert.equal(readFileSync(new URL(`../public/${keys[0]}`, import.meta.url)).toString('utf8'), key);
});

test('sitemap lastmod uses a real UTC date and skips invalid or future values', () => {
  assert.equal(sitemapLastmod('2026-03-04T15:04:00.000Z', Date.parse('2026-11-11T00:00:00.000Z')), '2026-03-04');
  assert.equal(sitemapLastmod('not-a-date'), '');
  assert.equal(sitemapLastmod('2099-01-01', Date.parse('2026-11-11T00:00:00.000Z')), '');
});

test('sitemap lists public pages and drops private, redirected, and member-only URLs', () => {
  const entries = buildSitemapEntries({
    resources: [{ status: 'published', slug: 'clear-writing', date: '2026-01-15' }, { status: 'draft', slug: 'secret-draft' }, { status: 'published', slug: 'guides' }],
    projects: [
      { pageUrl: '/projects/fieldnotes-1', publishedAt: '2026-04-02T12:00:00.000Z' },
      { pageUrl: '/projects/listing/project-two', date: '2026-05-01' },
      { pageUrl: '/admin' },
      { pageUrl: '/api/projects' },
      { pageUrl: 'https://example.com/elsewhere' },
    ],
    creators: [{ id: creator, name: 'Ada', path: '/creator/ada', updatedAt: '2026-06-07T08:00:00.000Z' }, { id: 'not-a-profile', updatedAt: '2026-06-07' }],
    liveResources: [{ url: '/resources/read?slug=paused-article', date: '2026-01-01' }],
    newsUpdatedAt: '2026-07-08T00:00:00.000Z',
    articlesVisible: false,
  });
  const locs = entries.map(entry => entry.loc);
  // The old directory and Feedback Points pages forward to The Floor and pricing.
  for (const path of ['/discover', '/projects', '/points', '/winners']) assert.ok(!locs.includes('https://digivated.com' + path));
  assert.ok(locs.includes('https://digivated.com/categories'));
  assert.ok(locs.includes('https://digivated.com/daily'));
  assert.equal(locs.includes('https://digivated.com/invstr'), false);
  assert.ok(locs.includes('https://digivated.com/resources/guides'));
  assert.ok(locs.includes('https://digivated.com/tools/ai-writing'));
  assert.equal(locs.includes('https://digivated.com/toolkit'), false);
  for (const path of ['/access', '/ui-ux-prompt-packet', '/library']) assert.ok(!locs.includes('https://digivated.com'+path));
  assert.ok(locs.includes('https://digivated.com/resources/clear-writing'));
  assert.ok(locs.includes('https://digivated.com/projects/fieldnotes-1'));
  assert.ok(locs.includes('https://digivated.com/projects/listing/project-two'));
  assert.ok(locs.includes('https://digivated.com/creator/ada'));
  assert.equal(entries.find(entry => entry.loc === 'https://digivated.com/news').lastmod, '2026-07-08');
  assert.equal(entries.find(entry => entry.loc === 'https://digivated.com/projects/fieldnotes-1').lastmod, '2026-04-02');
  assert.equal(entries.find(entry => entry.loc === 'https://digivated.com/creator/ada').lastmod, '2026-06-07');
  const xml = renderSitemap(entries);
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9" xmlns:image="http:\/\/www\.google\.com\/schemas\/sitemap-image\/1\.1">/);
  assert.match(xml, /digivated-indie-product-launch-leaderboard-logo\.png/);
  assert.match(xml, /<loc>https:\/\/digivated\.com\/projects\/fieldnotes-1<\/loc><lastmod>2026-04-02<\/lastmod>/);
  assert.doesNotMatch(xml, /secret-draft|paused-article|example\.com|\/admin|\/api\/|\/dashboard|\/login|\/inbox|\/creators|\/saved|connect-x|research\.html|\/carousels/);
});

test('renderer escapes query separators', () => {
  const xml = renderSitemap([{ loc: 'https://digivated.com/resources/read?slug=guide&extra=1', lastmod: '2026-01-02' }]);
  assert.match(xml, /slug=guide&amp;extra=1/);
  assert.doesNotMatch(xml, /slug=guide&extra/);
});

test('dynamic sitemap reads public projects, creators, and news dates only', async () => {
  const published = {
    id: 'project-one', status: 'approved', consent: true, image: 'present', url: 'https://example.com/project',
    name: 'Fieldnotes', creator: 'Ada', description: 'A reviewed project with a public listing page.', category: 'Apps',
    date: '2026-02-02T00:00:00.000Z', publishedAt: '2026-03-03T00:00:00.000Z',
  };
  const hidden = { ...published, id: 'project-two', status: 'pending', image: '' };
  const strings = {
    'digivated:submission:project-one': JSON.stringify(published),
    'digivated:submission:project-two': JSON.stringify(hidden),
    [`digivated:creator:profile:${creator}`]: JSON.stringify({ name: 'Ada', public: true, updatedAt: '2026-08-09T00:00:00.000Z', email: 'hidden@example.com' }),
    'digivated:creator:profile:123e4567-e89b-42d3-a456-426614174001': JSON.stringify({ name: '', public: false, updatedAt: '2026-08-09T00:00:00.000Z' }),
    'digivated:news:public:story': JSON.stringify({ publishedAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-02T00:00:00.000Z', summary: 'member text' }),
    'digivated:resource:paused': JSON.stringify({ id: 'paused', status: 'published', title: 'Paused', description: 'Hidden while articles are paused.', category: 'Guides', publishedDate: '2026-01-01', readingTime: 4, content: 'Body', related: [] }),
  };
  const zsets = {
    'digivated:public:submissions': ['project-one', 'project-two'],
    'digivated:creator:public': [creator, '123e4567-e89b-42d3-a456-426614174001'],
    'digivated:news:index:published': ['story'],
    'digivated:public:resources': ['paused'],
    'digivated:threads:all': ['t1', 't2'],
  };
  Object.assign(strings, {
    'digivated:thread:t1': JSON.stringify({ slug: 'roast-my-landing-page-t1', status: 'published', createdAt: '2026-11-10T12:00:00Z' }),
    'digivated:thread:t2': JSON.stringify({ slug: 'removed-thread-t2', status: 'removed', createdAt: '2026-11-11T12:00:00Z' }),
  });
  const redis = async command => {
    const [op, ...args] = command;
    if (op === 'ZCARD') return zsets[args[0]]?.length || 0;
    if (op === 'ZREVRANGE') return (zsets[args[0]] || []).slice(Number(args[1]), Number(args[2]) + 1);
    if (op === 'MGET') return args.map(key => strings[key] ?? null);
    throw new Error(`unexpected ${op}`);
  };
  const entries = await collectSitemapEntries({
    resources: [],
    env: { SUBMISSIONS_REDIS_REST_URL: 'https://redis.example', SUBMISSIONS_REDIS_REST_TOKEN: 'token' },
    redisFactory: () => redis,
  });
  const locs = entries.map(entry => entry.loc);
  // Directory projects and categories forward to The Floor, so they stay out of the sitemap.
  assert.equal(locs.includes('https://digivated.com/projects/fieldnotes'), false);
  assert.equal(locs.includes('https://digivated.com/projects/listing/project-two'), false);
  assert.ok(locs.includes('https://digivated.com/creator/ada'));
  assert.equal(locs.includes('https://digivated.com/categories/productivity'), false);
  assert.equal(locs.filter(loc => loc.includes('/creator?id=')).length, 0);
  assert.equal(locs.some(loc => loc.includes('paused')), false);
  assert.equal(entries.find(entry => entry.loc === 'https://digivated.com/threads/roast-my-landing-page-t1')?.lastmod, '2026-11-10');
  assert.equal(locs.some(loc => loc.includes('removed-thread')), false);
  assert.equal(entries.find(entry => entry.loc === 'https://digivated.com/news').lastmod, '2026-09-02');
  assert.equal(JSON.stringify(entries).includes('hidden@example.com'), false);
  assert.equal(entries.filter(entry => staticPublicPages.some(path => entry.loc === new URL(path, 'https://digivated.com').href)).length, staticPublicPages.length);
});

test('sitemap stays static when public storage is not configured', async () => {
  const entries = await collectSitemapEntries({ resources: [], env: {} });
  assert.equal(entries.length, staticPublicPages.length + resourceGroups.length);
  assert.equal(entries.some(entry => entry.loc.endsWith('/resources/guides')), false);
  assert.equal(entries.some(entry => entry.loc.endsWith('/invstr')), false);
  assert.equal(entries.some(entry => entry.loc.includes('/projects/')), false);
});

test('preview sitemap reads the public project and creator responses', async () => {
  const pages = {
    'https://digivated.com/api/projects?offset=0': { items: [{ pageUrl: '/projects/listing/project-one', date: '2026-03-03', email: 'hidden@example.com' }, { pageUrl: '/dashboard' }], next: 100 },
    'https://digivated.com/api/projects?offset=100': { items: [{ pageUrl: '/projects/fieldnotes-1', publishedAt: '2026-04-02T00:00:00.000Z' }], next: null },
    'https://digivated.com/api/creator-profile?action=discover': { creators: [{ id: creator, name: 'Ada' }, { id: 'private' }] },
    'https://digivated.com/api/news': { items: [{ publishedAt: '2026-05-05T00:00:00.000Z' }], featured: { publishedAt: '2026-05-06T00:00:00.000Z' } },
  };
  const fetcher = async url => ({ ok: true, json: async () => pages[url] });
  const entries = await collectSitemapEntries({ resources: [], env: {}, fetcher });
  const locs = entries.map(entry => entry.loc);
  // Directory projects forward to their Wall pages, so they stay out.
  assert.equal(locs.some(loc => loc.includes('/projects/')), false);
  assert.ok(locs.includes('https://digivated.com/creator/ada'));
  assert.equal(locs.includes('https://digivated.com/dashboard'), false);
  assert.equal(locs.filter(loc => loc.includes('/creator?id=')).length, 0);
  assert.equal(entries.find(entry => entry.loc === 'https://digivated.com/news').lastmod, '2026-05-06');
  assert.equal(JSON.stringify(entries).includes('hidden@example.com'), false);
});

test('sitemap includes every original news story, past the old 200 cap', async () => {
  const ids = Array.from({ length: 230 }, (_, index) => (index + 1).toString(16).padStart(24, '0'));
  const strings = Object.fromEntries(ids.map(id => [`digivated:news:public:${id}`, JSON.stringify({ id, headline: `Story ${id.slice(-4)}`, summary: 'Original Digivated summary.', summaryMethod: 'editorial-summary', publishedAt: '2026-11-01T00:00:00.000Z' })]));
  const zsets = {
    'digivated:news:index:published': ids,
    'digivated:public:submissions': [],
    'digivated:creator:public': [],
    'digivated:public:resources': [],
    'digivated:threads:all': [],
  };
  const redis = async command => {
    const [op, ...args] = command;
    if (op === 'ZCARD') return zsets[args[0]]?.length || 0;
    if (op === 'ZREVRANGE') return (zsets[args[0]] || []).slice(Number(args[1]), Number(args[2]) + 1);
    if (op === 'MGET') return args.map(key => strings[key] ?? null);
    throw new Error(`unexpected ${op}`);
  };
  const entries = await collectSitemapEntries({
    resources: [],
    env: { SUBMISSIONS_REDIS_REST_URL: 'https://redis.example', SUBMISSIONS_REDIS_REST_TOKEN: 'token' },
    redisFactory: () => redis,
  });
  assert.ok(entries.some(entry => entry.loc.endsWith(ids.at(-1))));
  assert.equal(entries.filter(entry => entry.loc.includes('/news/')).length, 230);
});
