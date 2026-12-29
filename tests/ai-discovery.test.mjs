import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLANS } from '../src/lib/plans.mjs';
import { badgeAssistantPrompt, faq, launchAssistantBadgeSteps, launchAssistantPrompt, launchAssistantSteps, launchSteps } from '../src/data/public-answers.mjs';
import { indexablePublicPagePaths, publicPagePaths } from '../src/data/public-pages.mjs';
import { siteSchema } from '../src/lib/site-schema.mjs';
import { renderLlmsTxt, renderLlmsFullTxt } from '../server/llms-txt.mjs';
import { serverCard } from '../server/mcp/files.mjs';
import { crawlerAgents, renderRobotsTxt, robotAllows, robotDisallows } from '../server/robots-txt.mjs';
import { changedPaths, indexNowPayload, needsAttention, pingIndexNow } from '../scripts/indexnow.mjs';
import { launchSchemaGraph } from '../server/launch-schema.mjs';
import { renderSitemap } from '../server/sitemap.mjs';

const emDash = '—';

test('robots.txt allows AI crawlers and blocks private routes', () => {
  const text = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');
  assert.equal(text, renderRobotsTxt());
  for (const agent of crawlerAgents) assert.match(text, new RegExp(`User-agent: ${agent.replace(/[.*]/g, '\\$&')}\\nAllow: /`));
  for (const path of robotDisallows) assert.ok(text.includes(`Disallow: ${path}`));
  assert.deepEqual(robotAllows, ['/', '/api/v1/', '/api/sandbox/']);
  assert.match(text, /Schemamap: https:\/\/digivated\.com\/schemamap\.xml\nAgentmap: https:\/\/digivated\.com\/\.well-known\/ai-catalog\.json/);
  assert.match(text, /Sitemap: https:\/\/digivated\.com\/sitemap\.xml/);
  assert.equal(text.includes('Disallow: /\n'), false);
  assert.equal(text.includes('/discover'), false);
  assert.equal(text.includes('/faq'), false);
});

test('llms files state live plan prices and public pages only', () => {
  const brief = renderLlmsTxt();
  const full = renderLlmsFullTxt();
  assert.match(brief, /Instant Launch is \$1: it goes live today with 10 permanent points/);
  assert.match(brief, /Extra points cost \$0\.10 each/);
  assert.match(brief, /frozen at midnight UTC/);
  assert.match(brief, /https:\/\/digivated\.com\/p\/<slug>/);
  for (const path of publicPagePaths) {
    if (path.endsWith('.txt')) continue;
    assert.ok(brief.includes(`https://digivated.com${path === '/' ? '/' : path}`), path);
  }
  assert.match(brief, /https:\/\/digivated\.com\/llms-full\.txt/);
  assert.equal(full.includes(faq[0].answer), true);
  assert.equal(full.includes(launchSteps[0].body), true);
  for (const text of [brief, full, ...faq.map(item => item.question + item.answer), ...launchSteps.map(step => step.body)]) {
    assert.equal(text.includes(emDash), false);
    assert.equal(/\/admin|\/api\/(?!(?:sandbox\/)?v1\b)|\/dashboard/.test(text), false);
  }
});

test('the public AI launch guide shares one review-first workflow', () => {
  const guide = readFileSync(new URL('../src/pages/how-to-launch.astro', import.meta.url), 'utf8');
  assert.match(guide, /id="ai-assisted-launch"/);
  assert.match(guide, /launchAssistantSteps\.map/);
  assert.match(renderLlmsTxt(), /https:\/\/digivated\.com\/how-to-launch#ai-assisted-launch/);
  assert.match(guide, /id="ai-assisted-badge"/);
  for (const step of [...launchAssistantSteps, ...launchAssistantBadgeSteps, launchAssistantPrompt, badgeAssistantPrompt]) {
    assert.ok(renderLlmsTxt().includes(step));
    assert.ok(renderLlmsFullTxt().includes(step));
  }
  assert.match(launchAssistantSteps[1], /Sign in directly.*passwords and payment details out of chat/);
  assert.match(launchAssistantSteps[2], /review the listing.*free queue or Instant Launch yourself/);
  assert.match(launchAssistantBadgeSteps[0], /copy the HTML badge/);
  assert.match(launchAssistantBadgeSteps[1], /unchanged into a visible part/);
  assert.match(launchAssistantBadgeSteps[2], /verify it/);
  assert.match(readFileSync(new URL('../src/pages/badges.astro', import.meta.url), 'utf8'), /href="\/how-to-launch#ai-assisted-badge"/);
});

test('site schema resolves, describes search, and matches FAQ answers', () => {
  const canonical = 'https://digivated.com/faq';
  const data = siteSchema({
    path: '/faq',
    title: 'FAQ',
    description: 'Answers',
    canonicalUrl: canonical,
    pageType: 'WebPage',
    breadcrumb: 'FAQ',
    showBreadcrumb: true,
    faq,
    socialProfiles: ['https://x.com/digivatedx'],
  });
  const graph = data['@graph'];
  const defined = new Set();
  const referenced = [];
  const walk = node => {
    if (!node || typeof node !== 'object') return;
    if (typeof node['@id'] === 'string') {
      if (node['@type']) defined.add(node['@id']);
      referenced.push(node['@id']);
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(walk);
      else walk(value);
    }
  };
  walk(data);
  for (const id of referenced) assert.ok(defined.has(id), id);
  const website = graph.find(node => node['@type'] === 'WebSite');
  // The directory search page was retired with The Floor, so no SearchAction points at a redirect.
  assert.equal(website.potentialAction, undefined);
  const questions = graph.find(node => node['@type'] === 'FAQPage').mainEntity;
  assert.deepEqual(questions.map(item => item.name), faq.map(item => item.question));
  assert.deepEqual(questions.map(item => item.acceptedAnswer.text), faq.map(item => item.answer));
  const crumbs = graph.find(node => node['@type'] === 'BreadcrumbList').itemListElement;
  assert.deepEqual(crumbs.map(item => item.name), ['Home', 'FAQ']);
  assert.deepEqual(crumbs.map(item => item.position), [1, 2]);
  const home = siteSchema({ path: '/', title: 'Home', description: 'd', canonicalUrl: 'https://digivated.com/', showBreadcrumb: false });
  assert.ok(home['@graph'][0].sameAs.includes(serverCard().repository.url), 'the official repository is named');
  assert.equal(home['@graph'].some(node => node['@type'] === 'BreadcrumbList'), false);
  const nested = siteSchema({
    path: '/threads/new', title: 'Start a thread', description: 'd',
    canonicalUrl: 'https://digivated.com/threads/new', breadcrumb: 'Start a thread', showBreadcrumb: true,
  });
  assert.deepEqual(nested['@graph'].find(node => node['@type'] === 'BreadcrumbList').itemListElement.map(item => item.name), ['Home', 'Community', 'Start a thread']);
});

test('a free product is a SoftwareApplication with a zero price, and other listings skip the offer', () => {
  const canonical = 'https://digivated.com/projects/fieldnotes-1';
  const free = launchSchemaGraph({
    item: { name: 'Fieldnotes', category: 'Apps', website: 'https://example.com', pricing: 'Free', publishedAt: '2026-04-02T12:00:00.000Z' },
    canonical, description: 'A note app.',
  })['@graph'].find(node => node['@id'] === `${canonical}#project`);
  assert.deepEqual(free['@type'], ['SoftwareApplication', 'Product']);
  assert.equal(free.applicationCategory, 'Apps');
  assert.equal(free.offers.price, '0');
  assert.equal(free.offers.priceCurrency, 'USD');
  assert.equal(free.url, 'https://example.com');
  const paid = launchSchemaGraph({
    item: { name: 'Fieldnotes', category: 'Developer Tools', pricing: 'Paid', website: 'javascript:alert(1)' },
    canonical, description: 'd',
  })['@graph'].find(node => node['@id'] === `${canonical}#project`);
  assert.equal(paid['@type'], 'SoftwareApplication');
  assert.equal(paid.offers, undefined);
  assert.equal(paid.url, undefined);
});

test('IndexNow payload uses the public key and only public URLs', () => {
  const payload = indexNowPayload();
  assert.match(payload.key, /^[a-f0-9]{32}$/);
  assert.equal(payload.keyLocation, `https://digivated.com/${payload.key}.txt`);
  assert.equal(payload.host, 'digivated.com');
  assert.ok(payload.urlList.includes('https://digivated.com/faq'));
  assert.ok(payload.urlList.includes('https://digivated.com/how-to-launch'));
  assert.equal(payload.urlList.some(url => /digivated\.com\/(?:admin|api|dashboard|login)/.test(url)), false);
  assert.equal(payload.urlList.includes('https://digivated.com/invstr'), false);
  assert.equal(payload.urlList.includes('https://digivated.com/resources/guides'), false);
  assert.ok(payload.urlList.some(url => url.startsWith('https://digivated.com/tools/')));
  assert.equal(new Set(payload.urlList).size, payload.urlList.length);
  for (const path of indexablePublicPagePaths) assert.ok(payload.urlList.includes('https://digivated.com' + (path === '/' ? '/' : path)), path);
});

test('IndexNow rejects private, query and duplicate paths and surfaces failures', async () => {
  const payload = indexNowPayload('a'.repeat(32), ['/faq', '/faq', '/notifications', '/saved', '/faq#x', '/community?view=makers', '/invstr', '/resources/guides']);
  assert.deepEqual(payload.urlList, ['https://digivated.com/faq']);
  await assert.rejects(() => pingIndexNow(async () => ({ status: 403, text: async () => 'bad key' }), ['/faq']), /403/);
  const ok = await pingIndexNow(async () => ({ status: 202, text: async () => '' }), ['/faq']);
  assert.deepEqual(ok, { status: 202, count: 1 });
});

test('the daily IndexNow job sends the pages that the live sitemap dates today or yesterday', async () => {
  const now = new Date('2026-06-10T05:37:00Z'), page = (path, lastmod) => ({ loc: `https://digivated.com${path}`, lastmod });
  const live = {
    'https://digivated.com/sitemap-core.xml': renderSitemap([page('/', '2026-06-10'), page('/faq'), page('/p/today', '2026-06-10T01:00:00Z'), page('/p/yesterday', '2026-06-09'), page('/p/older', '2026-06-08')]),
    'https://digivated.com/sitemap-news.xml': renderSitemap([page('/news/story-1', '2026-06-10')]),
  };
  assert.deepEqual(await changedPaths(async url => ({ status: 200, text: async () => live[url] }), now), ['/', '/p/today', '/p/yesterday', '/news/story-1']);
  await assert.rejects(() => changedPaths(async () => ({ status: 503, text: async () => '' }), now), /sitemap-core\.xml answered 503/);
});

test('only a refusal from IndexNow fails the daily job', async () => {
  const answered = status => pingIndexNow(async () => ({ status, text: async () => '' }), ['/faq']).then(() => null, error => needsAttention(error));
  assert.deepEqual(await Promise.all([403, 422, 429, 503].map(answered)), [true, true, false, false]);
  assert.equal(needsAttention(new TypeError('fetch failed')), false);
});

test('homepage FAQ schema text and ids match the visible answers', () => {
  const home = readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
  assert.match(home, /\['what-is', 'free-place', 'how-ranked', 'price', 'connect-ai'\]\.map/);
  assert.match(home, /<h2 id="what-is">What is Digivated\?<\/h2>/);
  assert.match(home, /<p>\{homeFaq\[0\]\.answer\}<\/p>/);
  assert.match(home, /<Answer id=\{item\.id\}/);
  assert.equal(home.includes('home-${item.id}'), false);
});
