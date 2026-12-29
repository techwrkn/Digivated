import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CATEGORIES } from '../server/v2-store.mjs';
import { dropLink, filled, keepLink, LAUNCH_LINK, launchLink, LINK_FIELDS, readLaunchLink, waitingLink } from '../src/lib/launch-link.mjs';
import { returnPath } from '../src/lib/return-path.mjs';

const read = link => { const { listing, query } = readLaunchLink(new URL(link).search); return { listing, rest: query.toString() }; };

test('a launch link says exactly what its fields said', () => {
  const listing = { name: 'Lanternfish', tagline: 'Read later, calmly: 100% quiet & free', category: 'developer-tools', description: 'Saves articles.\n\nReads them in the evening + at night #calm “quoted”.' };
  const link = launchLink({ url: 'https://example.com/?a=1&b=2', ...listing, launch: 'instant' });
  assert.deepEqual(read(link), { listing, rest: 'url=https%3A%2F%2Fexample.com%2F%3Fa%3D1%26b%3D2&launch=instant' });
  assert.deepEqual(read(link.replaceAll('+', '%20')).listing, listing);
  assert.equal(LAUNCH_LINK, 'https://digivated.com/submit{?url,name,tagline,category,description,launch}');
  // What stays in the address is what someone comes back to after signing in.
  assert.equal(returnPath('/submit?' + read(link).rest).submit, true);
});

test('a link written by hand still works, and too much text is cut where a word ends', () => {
  const { listing, rest } = read('https://digivated.com/submit?website=example.com&plan=free&name=%20Lantern%0Afish%20&category=Developer%20Tools&description=One%0D%0Atwo&utm_source=x');
  assert.deepEqual(listing, { name: 'Lantern fish', category: 'developer-tools', description: 'One\ntwo' });
  assert.equal(rest, 'utm_source=x&url=https%3A%2F%2Fexample.com&launch=free');
  assert.ok(CATEGORIES.includes(listing.category));
  const long = read(launchLink({ name: 'x'.repeat(90), tagline: 'word '.repeat(40), description: 'letter '.repeat(700) })).listing;
  assert.deepEqual([long.name.length, long.tagline, long.description.length <= 4000], [70, 'word '.repeat(26).trim(), true]);
  assert.match(long.description, /letter$/);
  for (const plain of ['', '?', '?url=https%3A%2F%2Fexample.com&launch=instant&boost=20', '?payment=success&launchId=x', '?name=%20&tagline=']) assert.equal(filled(readLaunchLink(plain).listing), false, plain);
});

test('the text waits for a day, and only for the website it came with', t => {
  const kept = new Map();
  globalThis.localStorage = { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: key => kept.delete(key) };
  t.after(() => { delete globalThis.localStorage; });
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-29T00:00:00Z') });
  assert.deepEqual(waitingLink(null), {});
  keepLink({ name: 'Lanternfish' }, 'https://example.com');
  assert.deepEqual([waitingLink('https://example.com'), waitingLink('https://example.org'), waitingLink(null)], [{ name: 'Lanternfish' }, {}, {}]);
  t.mock.timers.tick(86_400_000);
  assert.deepEqual(waitingLink('https://example.com'), {});
  keepLink({ name: 'Lanternfish' }, null);
  assert.deepEqual(waitingLink(null), { name: 'Lanternfish' });
  dropLink();
  assert.deepEqual(waitingLink(null), {});
});

test('a link can hold every text of the launch form', () => {
  const page = readFileSync(new URL('../src/pages/submit.astro', import.meta.url), 'utf8');
  for (const name of Object.keys(LINK_FIELDS)) assert.match(page, new RegExp(`name="${name}"`), name);
  for (const [name, most] of [['name', 70], ['tagline', 130], ['description', 4000]]) assert.match(page, new RegExp(`name="${name}"[^>]*maxlength="${most}"`));
  assert.deepEqual([...page.matchAll(/<option value="([a-z-]+)"/g)].map(found => found[1]), CATEGORIES);
});
