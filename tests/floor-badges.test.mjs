import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOOR_BADGES, directoryBadgeSnippet, floorBadgePreview, floorBadgeSnippet, floorBadgeStyle, floorBadgeUrl, rankSteps, renderFloorBadge } from '../server/floor-badges.mjs';
import { makeBadgeHandler } from '../server/badge.mjs';
import { badgeSnippet } from '../server/badge-snippets.mjs';
import { hasProjectBadge } from '../server/project-site.mjs';
import { hasBadge } from '../server/v2-badge.mjs';
import { makePublicRouter, defaultPublicHandlers } from '../server/public-router.mjs';

const looks = [{}, { dark: true }, { still: true }, { dark: true, still: true }];
function call(handler, url, method = 'GET') {
  return new Promise(resolve => {
    const headers = {};
    const res = { statusCode: 200, setHeader: (k, v) => { headers[k.toLowerCase()] = v; }, end: body => resolve({ status: res.statusCode, headers, body: body ?? '' }) };
    handler({ method, url, headers: {} }, res);
  });
}

test('every badge a maker can copy passes the daily check for their listing only', () => {
  assert.deepEqual(FLOOR_BADGES.map(badge => badge.key), ['rank', 'eyes', 'climb', 'text']);
  for (const { key } of FLOOR_BADGES) for (const look of looks) {
    const html = floorBadgeSnippet('indiepvp', { style: key, ...look });
    assert.equal(hasBadge(`<footer>${html}</footer>`, 'indiepvp'), true, html);
    assert.equal(hasBadge(html, 'someone-else'), false, html);
    assert.doesNotMatch(html, /<script|style="|onclick|&/i);
  }
  assert.equal(floorBadgeSnippet('indiepvp'), '<a href="https://digivated.com/p/indiepvp">Find us on Digivated</a>');
  assert.equal(floorBadgeSnippet('indiepvp', { style: 'climb', dark: true, still: true }),
    '<a href="https://digivated.com/p/indiepvp"><img src="https://digivated.com/badge/indiepvp.svg?style=climb-dark-still" alt="Find us on Digivated" height="46"></a>');
});

test('the same badges pass the older check for a project that is only in the directory', () => {
  const id = 'badge-fixture';
  for (const { key } of FLOOR_BADGES) for (const dark of [false, true]) for (const still of [false, true]) {
    const html = directoryBadgeSnippet(id, { style: key, dark, still });
    assert.ok(hasProjectBadge(html, id), html);
    assert.ok(!hasProjectBadge(html, 'someone-else'), html);
  }
  assert.equal(directoryBadgeSnippet(id), '<a href="https://digivated.com/projects/listing/badge-fixture" data-digivated-project="badge-fixture">Find us on Digivated</a>');
});

test('a badge address reads back as the badge that was picked', () => {
  for (const style of ['rank', 'eyes', 'climb']) for (const { dark = false, still = false } of looks) {
    const url = new URL(floorBadgeUrl('indiepvp', { style, dark, still }));
    assert.deepEqual(floorBadgeStyle(url.searchParams.get('style')), { style, dark, still });
  }
  for (const odd of ['', 'nonsense', '__proto__', 'constructor-dark', '<script>']) assert.equal(floorBadgeStyle(odd).style, 'eyes', odd);
});

test('artwork shows the rank, keeps its size, and can stay still', () => {
  const sizes = { rank: 30, eyes: 30, climb: 46 };
  for (const [style, height] of Object.entries(sizes)) for (const look of looks) for (const rank of [1, 9, 12, 128, 4096, null]) {
    const svg = renderFloorBadge({ style, ...look }, rank);
    assert.match(svg, new RegExp(`^<svg xmlns="http://www.w3.org/2000/svg" width="\\d+" height="${height}"`));
    assert.match(svg, rank && style !== 'eyes' ? new RegExp(`<title>#${rank} on Digivated</title>`) : /<title>Find us on Digivated<\/title>/);
    assert.doesNotMatch(svg, /undefined|NaN|<script|<image|https?:\/\/(?!www\.w3\.org)/);
    assert.equal(svg.includes('@keyframes'), !look.still);
    assert.equal(svg.includes('prefers-reduced-motion'), !look.still, 'moving badges stop when a visitor asks for less motion');
  }
  for (const bad of [0, -1, 1.5, NaN, '5', undefined]) assert.match(renderFloorBadge({ style: 'rank' }, bad), /<title>Find us on Digivated/);
  assert.match(floorBadgePreview({ style: 'rank' }, 5), /^data:image\/svg\+xml,%3Csvg/);
});

test('the number only rolls through ranks that fit the same D', () => {
  assert.deepEqual(rankSteps(5), [5, 8, 7, 6, 5]);
  assert.deepEqual(rankSteps(8), [8, 9, 8]);
  assert.deepEqual(rankSteps(9), [9, 9]);
  assert.deepEqual(rankSteps(98), [98, 99, 98]);
});

test('the image route serves live ranks and never breaks on someone’s site', async () => {
  const asked = [];
  const floorRank = async slug => { asked.push(slug); return slug === 'indiepvp' ? 5 : null; };
  const router = makePublicRouter(defaultPublicHandlers({ badge: makeBadgeHandler({ floorRank }) }));
  // Vercel keeps the visitor's address on a rewrite; the rewritten form has to work too.
  for (const url of ['/badge/indiepvp.svg?style=rank', '/api/badge?id=indiepvp.svg&style=rank', '/badge/indiepvp.svg?style=climb-dark&id=indiepvp.svg']) {
    const response = await call(router, url);
    assert.equal(response.status, 200, url);
    assert.match(response.body, /<title>#5 on Digivated<\/title>/, url);
    assert.equal(response.headers['content-type'], 'image/svg+xml; charset=utf-8');
    assert.equal(response.headers['cross-origin-resource-policy'], 'cross-origin');
    assert.match(response.headers['cache-control'], /max-age=300/);
  }
  assert.deepEqual([...new Set(asked)], ['indiepvp']);

  asked.length = 0;
  assert.match((await call(router, '/badge/indiepvp.svg?style=eyes')).body, /<title>Find us on Digivated/);
  assert.equal((await call(router, '/badge/indiepvp.svg?style=rank', 'HEAD')).body, '');
  assert.deepEqual(asked, [], 'badges without a number do not touch the database');

  assert.match((await call(router, '/badge/not-live-yet.svg?style=rank')).body, /<title>Find us on Digivated/);
  const down = await call(makeBadgeHandler({ floorRank: async () => { throw Error('offline'); } }), '/badge/indiepvp.svg?style=climb');
  assert.equal(down.status, 200);
  assert.match(down.body, /<title>Find us on Digivated/);
  assert.match(down.headers['cache-control'], /max-age=60/, 'an outage is retried sooner');
  assert.equal((await call(router, '/badge/../x.svg?style=rank')).status, 404);
  assert.equal((await call(router, '/badge/indiepvp.svg?style=rank', 'POST')).status, 405);
});

test('badges installed before these keep their own artwork and never ask for a rank', async () => {
  const id = '4ad90c9b-5666-482d-899c-d0d3ef41ee46';
  const handler = makeBadgeHandler({ redis: async () => null, floorRank: async () => assert.fail('old badges have no rank') });
  for (const url of [`/badge/${id}`, `/badge/${id}.svg`, `/badge/${id}?theme=dark`, `/badge/${id}?theme=terminal`]) {
    assert.match((await call(handler, url)).body, /width="250" height="54"[\s\S]*listed on Digivated/, url);
  }
  assert.match((await call(handler, `/badge/${id}?theme=minimal-dark`)).body, /Listed on Digivated/);
  assert.equal(hasBadge(badgeSnippet(id), 'indiepvp', id), true);
});
