import test from 'node:test';
import assert from 'node:assert/strict';
import { shownWhy } from '../src/lib/news-editorial.mjs';
import { renderNewsStoryPage } from '../server/news-story-page.mjs';
import { renderCategoryPage } from '../server/wall-page.mjs';

const fix = 'A confirmed security fix is out.';
test('a breach is never explained as a fix, even on stories saved earlier', () => {
  assert.equal(shownWhy({ headline: 'Vodafone says cyberattack affected some customers', whyItMatters: fix }), '');
  assert.equal(shownWhy({ headline: 'Chrome patches a security flaw', whyItMatters: fix }), fix);
  assert.equal(shownWhy({ headline: 'Anything', whyItMatters: 'This is a large acquisition.' }), 'This is a large acquisition.');
  assert.equal(shownWhy({ headline: 'Anything' }), '');
});

const template = '<html><head><title>x</title><link rel="canonical" href="x"><meta name="description" content="x"></head><body></body></html>';
test('long headlines keep the page title short enough for search results', () => {
  const title = headline => renderNewsStoryPage(template, { story: { id: 'a'.repeat(24), headline, summary: 'A summary.', category: 'security' } }).match(/<title>([^<]*)/)[1];
  assert.equal(title('Short headline'), 'Short headline | Digivated News');
  assert.ok(title('Strathcona Resources reports third quarter financial and operating results and announces a dividend').length <= 70);
});

test('category descriptions keep AI in capitals', () => {
  const html = renderCategoryPage(template, 'ai-tools', [{ slug: 'riff', name: 'Riff' }]);
  assert.match(html, /Browse 1 AI tool by independent makers on Digivated/);
});
