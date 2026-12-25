import test from 'node:test';
import assert from 'node:assert/strict';
import { ROCKET } from '../src/lib/brand.mjs';
import { makeBadgeHandler, renderBadge, compactCount } from '../server/badge.mjs';
import { BADGE_STYLES, badgeSnippet, badgeSnippets } from '../server/badge-snippets.mjs';
import { hasProjectBadge } from '../server/project-site.mjs';
import { makePublicRouter, defaultPublicHandlers } from '../server/public-router.mjs';

const id = '4ad90c9b-5666-482d-899c-d0d3ef41ee46';
function call(handler, url, method = 'GET') {
  return new Promise(resolve => {
    const headers = {};
    const res = { statusCode: 200, setHeader: (k, v) => { headers[k.toLowerCase()] = v; }, end: body => resolve({ status: res.statusCode, headers, body: body ?? '' }) };
    handler({ method, url, headers: {} }, res);
  });
}

test('every badge style verifies, including the original text link', () => {
  assert.deepEqual(BADGE_STYLES.map(s => s.key), ['text']);
  assert.deepEqual(Object.keys(badgeSnippets(id)), ['text']);
  for (const [style, color] of Object.entries({ honey: '#ffedcf', mint: '#def4e9', iris: '#ede9ff' })) {
    const installed = badgeSnippet(id, style);
    assert.ok(installed.includes(color), style);
    assert.equal(hasProjectBadge(installed, id), true, style);
    assert.ok(renderBadge(style, 0).includes(color), style);
  }
  for (const [style, html] of Object.entries(badgeSnippets(id))) {
    assert.match(html, />\[ listed on Digivated \]<\/a>$/);
    assert.doesNotMatch(html, /<img|<script|onclick=/i);
    assert.equal(hasProjectBadge(`<footer>${html}</footer>`, id), true, style);
    assert.equal(hasProjectBadge(`<!--${html}-->`, id), false, style);
    assert.equal(hasProjectBadge(html, 'someone-else'), false, style);
  }
  assert.equal(badgeSnippet(id, 'text'), `<a href="https://digivated.com/projects/listing/${id}" data-digivated-project="${id}">[ listed on Digivated ]</a>`);
  assert.equal(badgeSnippet(id, 'nonsense'), badgeSnippet(id, 'text'));
  for (const theme of ['dark','light','terminal']) {
    const legacy = `<a href="https://digivated.com/projects/listing/${id}" data-digivated-project="${id}" target="_blank" rel="noopener"><img src="https://digivated.com/badge/${id}?theme=${theme}" alt="Featured on Digivated" width="250" height="54"></a>`;
    assert.equal(hasProjectBadge(legacy, id), true);
    assert.equal(hasProjectBadge(legacy, 'wrong-id'), false);
  }
});

test('installed image links return minimal text SVG without exposing vote totals or querying storage', async () => {
  assert.equal(compactCount(482), '482');
  assert.equal(compactCount(1234), '1.2k');
  assert.equal(compactCount(25000), '25k');
  for (const theme of ['dark', 'light', 'terminal']) {
    const svg = renderBadge(theme, 482);
    assert.match(svg, /^<svg[^>]+width="250" height="54"/);
    assert.match(svg, />\[ listed on Digivated \]</);
    assert.doesNotMatch(svg, /<script|\son\w+=/i);
    assert.doesNotMatch(svg, /<image|482|upvotes/i);
  }
  assert.doesNotMatch(renderBadge('dark', 0), />0</);
  let reads = 0;
  const ok = await call(makeBadgeHandler({ redis: async () => { reads++; } }), `/api/badge?id=${id}&theme=light`);
  assert.equal(reads, 0);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers['content-type'], 'image/svg+xml; charset=utf-8');
  assert.equal(ok.headers['cross-origin-resource-policy'], 'cross-origin');
  assert.match(ok.headers['content-security-policy'], /img-src data:/, 'the embedded logo must be allowed');
  assert.match(ok.headers['cache-control'], /max-age=300/);
  assert.match(ok.body, /listed on Digivated/);
  assert.match(ok.body, /fill="#ffedcf"/);
  const down = await call(makeBadgeHandler({ redis: async () => { throw Error('offline'); } }), `/api/badge?id=${id}`);
  assert.equal(down.status, 200);
  assert.match(down.body, /listed on Digivated/);
  assert.equal((await call(makeBadgeHandler({ redis: async () => '1' }), '/api/badge?id=../x')).status, 404);
  assert.equal((await call(makeBadgeHandler({ redis: async () => '1' }), `/api/badge?id=${id}`, 'POST')).status, 405);
});

test('the public router serves badges without adding a serverless function', async () => {
  const router = makePublicRouter(defaultPublicHandlers({ badge: makeBadgeHandler({ redis: async () => '5' }) }));
  for (const url of [`/api/badge?id=${id}&theme=terminal`, `/badge/${id}?theme=terminal`, `/badge/${id}.svg?theme=terminal`]) {
    const res = await call(router, url);
    assert.equal(res.status, 200, url);
    assert.equal(res.headers['content-type'], 'image/svg+xml; charset=utf-8', url);
    assert.match(res.body, /listed on Digivated/, url);
  }
  assert.equal((await call(router, '/badge/a/b')).status, 404);
});

test('monochrome embeds verify and display only public, unmasked upvote counts', async () => {
  const calls = [];
  const record = { id, name: 'Sample', status: 'approved', consent: true, url: 'https://example.com', image: 'logo' };
  const redis = async args => {
    calls.push(args);
    return args[1].includes(':likes:') ? '24' : JSON.stringify(record);
  };
  for (const theme of ['minimal-light', 'minimal-dark']) {
    const snippet = badgeSnippet(id, theme);
    assert.equal(hasProjectBadge(snippet, id), true);
    assert.match(snippet, new RegExp('/badge/' + id + '\\?theme=' + theme));
    const response = await call(makeBadgeHandler({ redis }), `/badge/${id}?theme=${theme}`);
    assert.match(response.body, /24 upvotes/);
    assert.equal(response.body.includes(`d="${ROCKET}"`), theme === 'minimal-dark');
    assert.equal(response.status, 200);
  }
  assert.equal(calls.filter(args => args[1].includes(':likes:')).length, 2);

  record.publishedAt = '2032-07-05T00:00:00Z';
  calls.length = 0;
  const fair = await call(makeBadgeHandler({ redis, now: () => Date.parse('2032-07-05T14:00:00Z') }), `/badge/${id}?theme=minimal-dark`);
  assert.doesNotMatch(fair.body, /24 upvotes/);
  assert.equal(calls.length, 1);

  record.status = 'pending';
  calls.length = 0;
  const hidden = await call(makeBadgeHandler({ redis }), `/badge/${id}?theme=minimal-dark`);
  assert.doesNotMatch(hidden.body, /24 upvotes/);
  assert.equal(calls.length, 1);

  const fallback = await call(makeBadgeHandler({ redis: async () => { throw Error('offline'); } }), `/badge/${id}?theme=minimal-light`);
  assert.equal(fallback.status, 200);
  assert.match(fallback.body, /Listed on Digivated/);
  assert.doesNotMatch(fallback.body, /upvotes/);
});
