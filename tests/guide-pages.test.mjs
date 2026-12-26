import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { publicPagePaths } from '../src/data/public-pages.mjs';
import { alternativesFaq, launchPlatforms, legitFaq } from '../src/data/guide-pages.mjs';
import { buildSitemapEntries } from '../server/sitemap.mjs';
import { renderLlmsTxt } from '../server/llms-txt.mjs';
import { newsIsIndexable } from '../src/lib/news-editorial.mjs';

const guides = [
  '/product-hunt-alternatives',
  '/where-to-launch-an-indie-product',
  '/digivated-vs-product-hunt',
  '/how-to-get-first-users',
  '/how-to-launch-an-ai-tool',
  '/tool-directory',
  '/how-the-floor-works',
  '/launch-platforms-no-long-queue',
  '/indie-launch-data',
  '/is-digivated-legit',
  '/where-to-launch-a-saas', '/where-to-launch-a-side-project', '/get-feedback-before-product-hunt',
  '/ranking-integrity', '/sponsor-digivated', '/launch-readiness-checklist',
  '/digivated-vs-uneed', '/digivated-vs-fazier', '/digivated-vs-peerlist',
];

test('launch guides are public pages with sitemap and llms entries', () => {
  const locs = buildSitemapEntries({}).map(entry => entry.loc);
  const llms = renderLlmsTxt();
  for (const path of guides) {
    assert.ok(publicPagePaths.includes(path), path);
    assert.ok(locs.includes(`https://digivated.com${path}`), path);
    assert.ok(llms.includes(`https://digivated.com${path}`), path);
    assert.ok(existsSync(new URL(`../src/pages${path}.astro`, import.meta.url)), path);
  }
  assert.equal(locs.some(loc => loc.endsWith('.txt')), false);
});

test('comparison data is complete and disclosed on the page', () => {
  assert.equal(launchPlatforms.length, 15);
  assert.equal(new Set(launchPlatforms.map(platform => platform.name)).size, 15);
  for (const platform of launchPlatforms) {
    assert.ok(platform.free && platform.paid && platform.best && platform.catch, platform.name);
    assert.match(platform.url, /^https:\/\//);
  }
  const page = readFileSync(new URL('../src/pages/product-hunt-alternatives.astro', import.meta.url), 'utf8');
  assert.match(page, /Digivated runs this site/);
  assert.match(page, /alternativesFaq\.map/);
  assert.ok(alternativesFaq.length >= 5);
});

test('only original news writing is indexable', () => {
  assert.equal(newsIsIndexable({ summary: 'word '.repeat(200) }), false);
  assert.equal(newsIsIndexable({}), false);
  assert.equal(newsIsIndexable({ summary: 'Short original note.', summaryMethod: 'editorial-summary' }), true);
  assert.equal(newsIsIndexable({ summary: 'Owner note.', ownerEdited: true }), true);
});

test('competitor comparisons disclose Digivated and checked date', () => {
  for (const slug of ['digivated-vs-uneed', 'digivated-vs-fazier', 'digivated-vs-peerlist']) {
    const page = readFileSync(new URL(`../src/pages/${slug}.astro`, import.meta.url), 'utf8');
    assert.match(page, /disclosed comparison/);
    assert.match(page, /December 2026/);
  }
});

test('December launch data downloads agree on values, units, sources and limitations', () => {
  const path = 'public/data/digivated-queue-2026-12-26';
  const { observations, source } = JSON.parse(readFileSync(path + '.json', 'utf8'));
  assert.equal(source, 'https://digivated.com/indie-launch-data#wait-times');
  const [header, ...rows] = readFileSync(path + '.csv', 'utf8').trim().split(/\r?\n/);
  assert.deepEqual(observations.map(row => header.split(',').map(key => String(row[key]))),
    rows.map(line => line.split(',').map((value, i) =>
      i === 2 && Number.isFinite(Number(value)) ? String(Number(value)) : value)));
});

test('trust guide FAQ links do not collide with section headings', () => {
  const page = readFileSync('src/pages/is-digivated-legit.astro', 'utf8');
  const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
  ids.push(...legitFaq.map(item => item.id));
  assert.equal(new Set(ids).size, ids.length);
});

test('answer engine references explain visitor limits and direct reports to Digivated', () => {
  const text = renderLlmsTxt();
  assert.match(text, /100 visitor points per listing per UTC day/);
  assert.match(text, /ranking-integrity#report/);
  assert.doesNotMatch(text, /producthunt\.com\/products\/digivated/);
});

test('comparison counts Product Hunt once and preserves dated source evidence', () => {
  const names = launchPlatforms.map(item => item.name);
  assert.equal(names.filter(name => name !== 'Product Hunt').length, 14);
  const csv = readFileSync('public/data/launch-platforms-2026-12-26.csv', 'utf8').trim().split(/\r?\n/);
  assert.equal(csv.length, 11);
  for (const row of csv.slice(1)) {
    assert.match(row, /^"2026-12-26","[^"]+",.*,"https:\/\/[^"]+"$/);
    assert.equal(row.split('","').length, 6);
  }
  assert.equal(new Set(csv.slice(1).map(row => row.split('","')[1])).size, 10);
});
