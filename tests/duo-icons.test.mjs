import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { duoIcons } from '../src/lib/duo-icons.mjs';

test('every icon in the main menu is a real duotone drawing', async () => {
  const nav = await readFile(new URL('../src/components/WallNav.astro', import.meta.url), 'utf8');
  const names = [
    ...[...nav.matchAll(/\['[a-z]+', '\/[a-z]*', '[^']+', '([a-z-]+)'\]/g)].map(m => m[1]),
    ...[...nav.matchAll(/<DuoIcon name="([a-z-]+)"/g)].map(m => m[1]),
  ];
  assert.ok(names.length >= 12, `found ${names.length} icons`);
  for (const name of names) {
    assert.ok(duoIcons[name], `${name} exists`);
    assert.match(duoIcons[name], /^<g fill="currentColor" fill-opacity="\.2" stroke="none"><(path|rect|circle)\b.*<\/g><(path|rect|circle)\b/, name);
    assert.doesNotMatch(duoIcons[name], /undefined/, name);
  }
});
