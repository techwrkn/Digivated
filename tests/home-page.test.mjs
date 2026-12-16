import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { renderHome } from '../server/home-render.mjs';
import { makeHomePageHandler } from '../server/home-page.mjs';

const section = (key, extra = '') => `<section id="${key}" class="dg-list" data-section-reveal data-board-section="${key}" aria-labelledby="dg-list-${key}"${extra}><header class="dg-list-head"><h2 id="dg-list-${key}"><span class="dg-list-title">T</span></h2><span class="dg-list-count" data-section-count></span></header><p class="dg-list-note" data-section-note>Loading launches…</p><ul class="dg-list-rows dg-project-list" data-section-list><li class="dg-row is-loading" aria-hidden="true"><span class="dg-logo"></span><span class="dg-main"></span></li></ul><div class="dg-list-foot"></div></section>`;
const template = `<html><body><p><time datetime="2026-01-01" data-stats-asof>Jan 1, 2026</time></p><div data-board>${section('current')}${section('upcoming', ' hidden')}${section('previous')}${section('top', ' hidden')}${section('archive')}</div></body></html>`;
const now = Date.parse('2026-11-30T16:00:00Z');
const projects = [
  { id: 'a1', name: 'Noro <x>', pageUrl: '/projects/listing/a1', url: 'https://noro.example', image: '/api/projects?image=a1', category: 'Data', creator: 'Ana', description: 'Research notes that stay organised.', publishedAt: '2026-11-30T14:00:00Z', votes: { weekly: 3, all: 3 }, comments: 2 },
  { id: 'b2', name: 'Wavly', pageUrl: '/projects/listing/b2', category: 'Audio', description: 'Voice notes.', publishedAt: '2026-11-24T14:00:00Z', votes: { all: 9 } },
  { id: 'c3', name: 'Old', pageUrl: '/projects/listing/c3', category: 'Tools', description: 'Earlier.', publishedAt: '2026-11-02T14:00:00Z', votes: { all: 1 } },
  { id: 'bad', name: 'Hidden', pageUrl: 'javascript:alert(1)', publishedAt: '2026-11-30T14:00:00Z' },
];

test('homepage HTML carries launches, links and dates for crawlers', () => {
  const html = renderHome(template, projects, { now });
  assert.match(html, /<h3><a href="\/projects\/listing\/a1">Noro &lt;x&gt;<\/a>/);
  assert.match(html, /Research notes that stay organised\./);
  assert.match(html, /<a href="\/projects\/listing\/b2">Wavly<\/a>/);
  assert.match(html, /board-date-label">Week of Nov 2</);
  assert.match(html, /href="https:\/\/noro\.example\/\?ref=digivated"/);
  assert.match(html, /<time datetime="2026-11-30" data-stats-asof>Nov 30, 2026<\/time>/);
  assert.doesNotMatch(html, /javascript:/);
  assert.equal(html.match(/is-loading/g).length, 2); // only the hidden Launching next and Top voted keep placeholders
  // Hidden sections are left alone for home-board.js.
  assert.match(html, /data-board-section="top"[\s\S]*?is-loading/);
});

test('fair start hides counts', () => {
  const html = renderHome(template, projects, { now, fair: true });
  assert.match(html, /dg-vote is-hidden-count[^>]*><svg class="ic dg-vote-caret"[^>]*>[\s\S]*?<\/svg><strong>·<\/strong>/);
  assert.match(html, /launches rotate hourly/);
});

test('an unrecognised template is returned unchanged', () => {
  assert.equal(renderHome('<html>plain</html>', projects, { now }), '<html>plain</html>');
});

function run(handler) {
  return new Promise(resolve => {
    const headers = {};
    const res = { statusCode: 0, setHeader: (k, v) => { headers[k] = v; }, end: body => resolve({ status: res.statusCode, headers, body }) };
    handler({ method: 'GET', url: '/' }, res);
  });
}

test('handler serves the static page when the board cannot load', async () => {
  const out = await run(makeHomePageHandler({ template, env: {}, loadProjects: async () => { throw new Error('down'); } }));
  assert.equal(out.status, 200);
  assert.equal(out.body, template);
  const ok = await run(makeHomePageHandler({ template, env: {}, loadProjects: async () => projects, now: () => now }));
  assert.match(ok.body, /Wavly/);
  assert.match(ok.headers['Cache-Control'], /s-maxage=60/);
});

test('built legacy homepage template matches the render patterns', { skip: !existsSync(new URL('../server/generated/home.html', import.meta.url)) }, () => {
  const built = readFileSync(new URL('../server/generated/home.html', import.meta.url), 'utf8');
  const html = renderHome(built, projects, { now });
  assert.match(html, /<a href="\/projects\/listing\/a1">Noro/);
  assert.match(html, /<a href="\/projects\/listing\/b2">Wavly/);
  assert.match(html, /data-stats-asof>Nov 30, 2026</);
});
