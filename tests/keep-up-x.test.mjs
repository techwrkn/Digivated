import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const component = await readFile(new URL('../src/components/KeepUpOnX.astro', import.meta.url), 'utf8');
const home = await readFile(new URL('../src/pages/index.astro', import.meta.url), 'utf8');

test('homepage has one slim Keep up on X bar under the launch form', () => {
  assert.equal(home.match(/<KeepUpOnX\/>/g)?.length, 1);
  assert.ok(home.indexOf('</form>') < home.indexOf('<KeepUpOnX/>'));
  assert.match(component, /height: 54px/);
  assert.match(component, /width: min\(100%, 520px\)/);
  assert.match(component, /prefers-reduced-motion: reduce/);
});

test('Keep up on X bar uses the real logo and descriptive link text', () => {
  assert.match(component, /href="https:\/\/x\.com\/techwrk"/);
  assert.match(component, /rel="me noopener"/);
  assert.match(component, /src="\/digivated-indie-product-launch-leaderboard-logo\.png"/);
  assert.match(component, /alt="Digivated indie product launch leaderboard logo"/);
  assert.match(component, /Keep up with Digivated on X/);
  assert.match(component, /Indie product launches and The Floor leaderboard updates/);
  assert.match(component, /aria-label="Keep up with Digivated, the indie product launch leaderboard, on X at techwrk"/);
});
