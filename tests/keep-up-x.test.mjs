import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const component = await readFile(new URL('../src/components/KeepUpOnX.astro', import.meta.url), 'utf8');
const home = await readFile(new URL('../src/pages/index.astro', import.meta.url), 'utf8');

test('homepage has one minimal Keep up on X line under the launch form', () => {
  assert.equal(home.match(/<KeepUpOnX\/>/g)?.length, 1);
  assert.ok(home.indexOf('</form>') < home.indexOf('<KeepUpOnX/>'));
  assert.match(component, /width: fit-content/);
  assert.match(component, /height: 30px/);
  assert.match(component, /font-size: 13px/);
  assert.match(component, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(component, /border:|background:|box-shadow:|border-radius: var/);
  assert.doesNotMatch(component, /<small|@techwrk|height: 54px|520px/);
});

test('Keep up on X line uses the real logo and descriptive link semantics', () => {
  assert.match(component, /href="https:\/\/x\.com\/techwrk"/);
  assert.match(component, /target="_blank"/);
  assert.match(component, /rel="me noopener"/);
  assert.match(component, /src="\/digivated-indie-product-launch-leaderboard-logo\.png"/);
  assert.match(component, /alt="Digivated indie product launch leaderboard logo"/);
  assert.match(component, /width="18"/);
  assert.match(component, />Keep up with Digivated on X</);
  assert.match(component, /aria-label="Keep up with Digivated, the indie product launch leaderboard, on X at techwrk"/);
  assert.match(component, /title="Digivated indie product launches and The Floor leaderboard updates on X"/);
});
