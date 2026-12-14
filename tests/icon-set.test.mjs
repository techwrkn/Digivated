import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { iconStrokes } from '../src/lib/card-icons.mjs';
import { lineIcons } from '../src/lib/line-icons.mjs';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('every icon name in the shell resolves to a line icon', async () => {
  const sources = await Promise.all(['src/components/NavigationTree.astro', 'src/components/MobileTabBar.astro', 'src/components/SiteHeader.astro', 'src/components/WorkspaceSidebar.astro', 'src/components/SiteRail.astro', 'src/components/ThemeSwitch.astro', 'src/data/site-navigation.mjs'].map(read));
  const names = new Set();
  for (const source of sources) {
    for (const [, name] of source.matchAll(/<Icon name="([a-z-]+)"/g)) names.add(name);
    for (const [, name] of source.matchAll(/icon:\s*'([a-z-]+)'/g)) names.add(name);
    for (const [, name] of source.matchAll(/\['\/[a-z-/]*',\s*'[^']+',\s*'([a-z-]+)'\]/g)) names.add(name);
  }
  assert.ok(names.size >= 20, `found ${names.size} icon names`);
  for (const name of names) assert.ok(lineIcons[name], `${name} has a line icon`);
  for (const [name, body] of Object.entries(lineIcons)) assert.match(body, /^<(path|circle|rect)\b/, `${name} is plain outline artwork`);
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
