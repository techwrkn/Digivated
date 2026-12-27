import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Andrei internal linking pass, Dec 26 2026. Targets were near-ranking or
// underlinked guides. Each source page carries at most one new body link and
// anchors stay varied and natural. Keep this matrix when editing these pages.
const matrix = {
  '/discover': ['tools', 'community/index', 'directory', 'brand'],
  '/where-to-launch-a-saas': ['how-to-get-first-users', 'launch-readiness-checklist', 'faq', 'indie-launch-data'],
  '/where-to-launch-a-side-project': ['get-feedback-before-product-hunt', 'how-to-launch', 'about', 'badges'],
  '/how-to-launch-an-ai-tool': ['tool-directory', 'where-to-launch-an-indie-product', 'pricing', 'submit'],
  '/get-feedback-before-product-hunt': ['digivated-vs-product-hunt', 'launch-platforms-no-long-queue', 'is-digivated-legit', 'how-the-floor-works'],
};

test('internal linking targets keep four body source links each', () => {
  const sources = new Set();
  for (const [target, pages] of Object.entries(matrix)) {
    assert.equal(pages.length, 4, target);
    for (const page of pages) {
      assert.ok(!sources.has(page), `${page} carries more than one new link`);
      sources.add(page);
      const html = readFileSync(new URL(`../src/pages/${page}.astro`, import.meta.url), 'utf8');
      assert.ok(html.includes(`href="${target}"`), `${page} should link to ${target}`);
      assert.ok(!target.endsWith(page), `${page} must not link to itself`);
    }
  }
  assert.equal(sources.size, 20);
});
