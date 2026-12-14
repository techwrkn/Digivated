import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { iconStrokes } from '../src/lib/card-icons.mjs';
import { navigationGlyph, navigationGlyphs } from '../src/lib/navigation-glyphs.mjs';
import { mosaicBand, cloudFloor, pixelRocket } from '../src/lib/pixel-sky.mjs';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('every navigation icon name resolves to a real duotone glyph', async () => {
  const sources = await Promise.all(['src/components/NavigationTree.astro', 'src/components/MobileTabBar.astro', 'src/components/MakerNavigation.astro'].map(read));
  const names = new Set();
  for (const source of sources) {
    for (const [, name] of source.matchAll(/icon:\s*'([a-z-]+)'/g)) names.add(name);
    for (const [, name] of source.matchAll(/'\/[a-z-/]*':\s*'([a-z-]+)'/g)) names.add(name);
    for (const [, name] of source.matchAll(/\['\/[a-z-/]*',\s*'[^']+',\s*'([a-z-]+)'\]/g)) names.add(name);
    for (const [, name] of source.matchAll(/NavigationIcon name="([a-z-]+)"/g)) names.add(name);
  }
  assert.ok(names.size >= 15, `found ${names.size} navigation icon names`);
  for (const name of names) {
    const glyph = navigationGlyph(name);
    assert.ok(iconStrokes[glyph], `${name} has a glyph`);
    if (name !== 'more') assert.notEqual(glyph, 'more', `${name} should not fall back to the placeholder`);
  }
  for (const glyph of Object.values(navigationGlyphs)) assert.ok(iconStrokes[glyph], `${glyph} exists in the icon set`);
});

test('filled icon shapes never pick up an inherited outline', () => {
  for (const [name, body] of Object.entries(iconStrokes)) {
    assert.equal(typeof body, 'string', name);
    assert.ok(body.length > 20, `${name} has artwork`);
    for (const [shape] of body.matchAll(/<(?:path|circle|ellipse|rect)\b[^>]*>/g)) {
      const filled = /fill="currentColor"/.test(shape) || !/fill=/.test(shape);
      const inGroup = !/fill=/.test(shape);
      if (filled && !inGroup) assert.match(shape, /stroke=/, `${name}: ${shape.slice(0, 60)}`);
    }
  }
});

test('homepage sky art is deterministic and keeps its shape', () => {
  assert.deepEqual(mosaicBand(), mosaicBand());
  assert.deepEqual(cloudFloor({ clear: [[2, 8]] }), cloudFloor({ clear: [[2, 8]] }));
  const band = mosaicBand();
  assert.equal(band.rows.length, 12);
  // Dense along the top edge, thinning toward the headline.
  const tiles = row => band.rows[row].paths.reduce((n, p) => n + (p.d.match(/M/g) || []).length, 0);
  assert.ok(tiles(0) > tiles(6) && tiles(6) >= tiles(11), 'band thins downward');
  const rocket = pixelRocket();
  assert.equal(rocket.width, 17);
  assert.equal(rocket.height, 26);
  assert.ok(rocket.flames.long.length && rocket.flames.short.length);
});
