import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { indexablePublicPagePaths } from '../src/data/public-pages.mjs';

test('brand page is in the sitemap list', () => {
  for (const path of ['/brand']) {
    assert.ok(indexablePublicPagePaths.includes(path), path);
  }
});

test('legacy home template carries current Floor facts', async () => {
  const [template, hero, rail] = await Promise.all([
    readFile(new URL('../src/pages/legacy-wall-template.astro', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/DiscoveryHero.astro', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/SiteRail.astro', import.meta.url), 'utf8'),
  ]);
  assert.match(template, /Launch Indie Apps and AI Tools Free or for \$1/);
  assert.doesNotMatch(template + hero + rail, /weekly launch board|Launch free and get a dofollow|Starter and Pro/);
});

test('retired pricing aliases stay noindex with current description', async () => {
  const offer = await readFile(new URL('../src/components/MembershipOffer.astro', import.meta.url), 'utf8');
  assert.match(offer, /canonicalPath="\/pricing" noindex/);
  assert.doesNotMatch(offer, /Starter is \$3|Pro is \$5/);
});
