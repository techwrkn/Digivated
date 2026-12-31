import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { HOME_TITLE, SOCIAL_IMAGE, SOCIAL_IMAGE_ALT, pageTitle } from '../src/lib/page-title.mjs';

test('professional pipe titles are shared and do not duplicate the brand', () => {
  assert.equal(HOME_TITLE, 'Digivated | Startup Directory & Product Launches');
  assert.equal(SOCIAL_IMAGE, 'https://digivated.com/digivated-x-card-new-logo-dec30-v2.png');
  assert.equal(pageTitle('/', 'anything'), HOME_TITLE);
  assert.equal(pageTitle('/pricing', 'Pricing: free, $1 launch, $0.10 points'), 'Pricing: free, $1 launch, $0.10 points | Digivated');
  assert.equal(pageTitle('/about', 'About Digivated and The Floor leaderboard'), 'About Digivated and The Floor leaderboard');
  assert.equal(pageTitle('/connect-x', 'Connect X · Digivated'), 'Connect X | Digivated');
  assert.match(SOCIAL_IMAGE_ALT, /^Digivated \| Startup Directory & Product Launches/);
});

test('layouts, schema title and manifest use the professional title system', async () => {
  const [platform, wall, manifest, home] = await Promise.all([
    readFile(new URL('../src/layouts/Platform.astro', import.meta.url), 'utf8'),
    readFile(new URL('../src/layouts/Wall.astro', import.meta.url), 'utf8'),
    readFile(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/index.astro', import.meta.url), 'utf8'),
  ]);
  for (const layout of [platform, wall]) {
    assert.match(layout, /formatPageTitle\(path, title\)/);
    assert.match(layout, /title: pageTitle/);
    assert.match(layout, /application-name" content="Digivated"/);
    assert.match(layout, /apple-mobile-web-app-title" content="Digivated"/);
    assert.doesNotMatch(layout, /· Digivated|Digivated ·/);
  }
  assert.match(platform, /const socialTitle = pageTitle/);
  assert.match(wall, /og:title" content=\{pageTitle\}/);
  assert.match(wall, /twitter:title" content=\{pageTitle\}/);
  assert.equal(JSON.parse(manifest).name, 'Digivated | Startup Directory & Product Launches');
  assert.match(home, /title="Startup Directory & Product Launches"/);
});
