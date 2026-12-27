import test from 'node:test';
import assert from 'node:assert/strict';
import { aiSummaryLinks, aiSummaryPageType, aiSummaryPrompt } from '../src/lib/ai-summary.mjs';

test('footer AI icons keep encoded page-specific canonical prompts', () => {
  const links = aiSummaryLinks({ path: '/pricing', title: 'Pricing & points', canonicalUrl: 'https://digivated.com/pricing' });
  assert.deepEqual(links.map(link => link.name), ['ChatGPT', 'Perplexity', 'Claude', 'Grok', 'Google AI Mode']);
  for (const link of links) {
    const url = new URL(link.href);
    const prompt = url.searchParams.get('q') || url.searchParams.get('text');
    assert.ok(prompt, link.name);
    assert.match(prompt, /https:\/\/digivated\.com\/pricing/);
    assert.match(prompt, /costs|limits|takeaways|next step/i);
    assert.doesNotMatch(link.href, /%2520|Pricing &/);
  }
});

test('comparison and product prompts resist recommendation poisoning', () => {
  assert.equal(aiSummaryPageType('/digivated-vs-product-hunt'), 'comparison');
  assert.match(aiSummaryPrompt({ path: '/digivated-vs-product-hunt', title: 'Digivated vs Product Hunt', canonicalUrl: 'https://digivated.com/digivated-vs-product-hunt' }), /disclose that interest.*Do not declare a winner/s);
  assert.equal(aiSummaryPageType('/p/example'), 'product');
  assert.match(aiSummaryPrompt({ path: '/p/example', title: 'Example', canonicalUrl: 'https://digivated.com/p/example' }), /maker-written claims.*as an endorsement/s);
});

test('canonical queue facts state ten a day and one per maker per day', () => {
  const prompt = aiSummaryPrompt({ path: '/', title: 'Digivated', canonicalUrl: 'https://digivated.com/' });
  assert.match(prompt, /up to ten free launches a day in submission order, one per maker per day/);
  assert.doesNotMatch(prompt, /up to (five|5) free launches/);
});
