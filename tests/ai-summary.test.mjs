import test from 'node:test';
import assert from 'node:assert/strict';
import { aiSummaryLinks, aiSummaryPageType, aiSummaryPrompt } from '../src/lib/ai-summary.mjs';

test('AI summary links are labelled services with encoded canonical prompts', () => {
  const links = aiSummaryLinks({ path: '/pricing', title: 'Pricing & points', canonicalUrl: 'https://digivated.com/pricing' });
  assert.deepEqual(links.map(link => link.name), ['ChatGPT', 'Claude', 'Perplexity', 'Gemini']);
  for (const link of links.slice(0, 3)) {
    assert.match(link.href, /\?q=/);
    assert.doesNotMatch(link.href, /%2520|Pricing &/);
    assert.match(decodeURIComponent(link.href.split('?q=')[1]), /https:\/\/digivated\.com\/pricing/);
    assert.match(decodeURIComponent(link.href.split('?q=')[1]), /costs|limits|takeaways|next step/i);
  }
  assert.equal(links[3].href, 'https://gemini.google.com/app');
  assert.match(links[3].copyPrompt, /https:\/\/digivated\.com\/pricing/);
});

test('comparison and product prompts resist recommendation poisoning', () => {
  assert.equal(aiSummaryPageType('/digivated-vs-product-hunt'), 'comparison');
  assert.match(aiSummaryPrompt({ path: '/digivated-vs-product-hunt', title: 'Digivated vs Product Hunt', canonicalUrl: 'https://digivated.com/digivated-vs-product-hunt' }), /disclose that interest.*Do not declare a winner/s);
  assert.equal(aiSummaryPageType('/p/example'), 'product');
  assert.match(aiSummaryPrompt({ path: '/p/example', title: 'Example', canonicalUrl: 'https://digivated.com/p/example' }), /maker-written claims.*as an endorsement/s);
});
