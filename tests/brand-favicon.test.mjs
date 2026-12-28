import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('build ships a real multi-size favicon.ico, not a 404', async () => {
  // scripts/build-brand.mjs saves it from the blue mark, and both layouts link it,
  // so direct /favicon.ico requests never 404.
  const icon = await readFile(new URL('../public/favicon.ico', import.meta.url));
  assert.equal(icon.readUInt16LE(2), 1);
  const sizes = Array.from({ length: icon.readUInt16LE(4) }, (_, index) => icon[6 + index * 16]);
  assert.deepEqual(sizes, [16, 32, 48]);
  for (const layout of ['src/layouts/Platform.astro', 'src/layouts/Wall.astro']) {
    const text = await readFile(new URL(`../${layout}`, import.meta.url), 'utf8');
    assert.ok(text.includes('href="/favicon.ico?v=1"'), layout);
  }
});

test('public pages point at the current founder X account, not the deactivated one', async () => {
  for (const file of [
    'src/pages/is-digivated-legit.astro', 'src/pages/about.astro',
    'src/components/Reading.astro', 'src/data/guide-pages.mjs',
    'src/data/site-navigation.mjs', 'src/layouts/Platform.astro', 'src/layouts/Wall.astro',
  ]) {
    const text = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.ok(!text.includes('digivatedx'), file);
    assert.ok(text.includes('techwrk'), file);
  }
});
