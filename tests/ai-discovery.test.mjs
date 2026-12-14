import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLANS } from '../src/lib/plans.mjs';
import { badgeAssistantPrompt, faq, launchAssistantBadgeSteps, launchAssistantPrompt, launchAssistantSteps, launchSteps } from '../src/data/public-answers.mjs';
import { publicPagePaths } from '../src/data/public-pages.mjs';
import { siteSchema } from '../src/lib/site-schema.mjs';
import { renderLlmsTxt, renderLlmsFullTxt } from '../server/llms-txt.mjs';
import { crawlerAgents, renderRobotsTxt, robotDisallows } from '../server/robots-txt.mjs';
import { indexNowPayload } from '../scripts/indexnow.mjs';
import { launchSchemaGraph } from '../server/launch-schema.mjs';

const emDash = '—';

test('robots.txt allows AI crawlers and blocks private routes', () => {
  const text = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');
  assert.equal(text, renderRobotsTxt());
  for (const agent of crawlerAgents) assert.match(text, new RegExp(`User-agent: ${agent.replace(/[.*]/g, '\\$&')}\\nAllow: /`));
  for (const path of robotDisallows) assert.ok(text.includes(`Disallow: ${path}`));
  assert.match(text, /Sitemap: https:\/\/digivated\.com\/sitemap\.xml/);
  assert.equal(text.includes('Disallow: /\n'), false);
  assert.equal(text.includes('/discover'), false);
  assert.equal(text.includes('/faq'), false);
});

test('llms files state live plan prices and public pages only', () => {
  const brief = renderLlmsTxt();
  const full = renderLlmsFullTxt();
  assert.match(brief, new RegExp(`Starter is \\$${PLANS.starter.priceUSD} once`));
  assert.match(brief, new RegExp(`Pro is \\$${PLANS.member.priceUSD} once`));
  assert.match(brief, /daily at 9 AM Eastern/);
  for (const path of publicPagePaths) {
    if (path.endsWith('.txt')) continue;
    assert.ok(brief.includes(`https://digivated.com${path === '/' ? '/' : path}`), path);
  }
  assert.match(brief, /https:\/\/digivated\.com\/llms-full\.txt/);
  assert.equal(full.includes(faq[0].answer), true);
  assert.equal(full.includes(launchSteps[0].body), true);
  for (const text of [brief, full, ...faq.map(item => item.question + item.answer), ...launchSteps.map(step => step.body)]) {
    assert.equal(text.includes(emDash), false);
    assert.equal(/\/admin|\/api\/|\/dashboard/.test(text), false);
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
  assert.match(launchAssistantSteps[2], /Review your draft.*before you publish or pay/);
  assert.match(launchAssistantBadgeSteps[0], /Copy AI prompt.*includes your badge code/);
  assert.match(launchAssistantBadgeSteps[1], /exact URL.*visible footer link.*HTML/);
  assert.match(launchAssistantBadgeSteps[2], /Verify badge & submit.*Check my website.*confirmation/);
  assert.match(readFileSync(new URL('../src/pages/launch.astro', import.meta.url), 'utf8'), /href="\/how-to-launch#ai-assisted-launch"/);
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
  assert.equal(website.potentialAction.target.urlTemplate, 'https://digivated.com/discover?q={search_term_string}');
  assert.equal(website.potentialAction['query-input'], 'required name=search_term_string');
  const questions = graph.find(node => node['@type'] === 'FAQPage').mainEntity;
  assert.deepEqual(questions.map(item => item.name), faq.map(item => item.question));
  assert.deepEqual(questions.map(item => item.acceptedAnswer.text), faq.map(item => item.answer));
  const crumbs = graph.find(node => node['@type'] === 'BreadcrumbList').itemListElement;
  assert.deepEqual(crumbs.map(item => item.name), ['Home', 'FAQ']);
  assert.deepEqual(crumbs.map(item => item.position), [1, 2]);
  const home = siteSchema({ path: '/', title: 'Home', description: 'd', canonicalUrl: 'https://digivated.com/', showBreadcrumb: false });
  assert.equal(home['@graph'].some(node => node['@type'] === 'BreadcrumbList'), false);
  const nested = siteSchema({
    path: '/threads/new', title: 'Start a thread', description: 'd',
    canonicalUrl: 'https://digivated.com/threads/new', breadcrumb: 'Start a thread', showBreadcrumb: true,
  });
  assert.deepEqual(nested['@graph'].find(node => node['@type'] === 'BreadcrumbList').itemListElement.map(item => item.name), ['Home', 'Threads', 'Start a thread']);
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
  assert.equal(payload.urlList.some(url => /\/(?:admin|api|dashboard|login)/.test(url)), false);
});
