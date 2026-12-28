import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROJECT_LINK_REFERRER, PROJECT_LINK_REL, projectLinkAttrs, projectVisitHref, setProjectLink } from '../src/lib/project-links.mjs';
import { clipPhrase } from '../src/lib/public-slug.mjs';
import { launchHeadline, makeLaunchHandler, projectMetaDescription } from '../server/launch-pages.mjs';
import { categoryDescription } from '../server/category-page.mjs';
import { renderHome } from '../server/home-render.mjs';
import { faq } from '../src/data/public-answers.mjs';
import { renderLlmsTxt } from '../server/llms-txt.mjs';

const blocked = /\b(?:nofollow|ugc|sponsored|noreferrer)\b/;
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFJkAAAAASUVORK5CYII=';
const record = {
  id: 'project-one', slug: 'tldw', name: 'TLDW', creator: 'Ada', category: 'AI Agents', status: 'approved', consent: true, image: png,
  url: 'https://tldw.example/start?plan=free', date: '2026-02-02T00:00:00.000Z', pagePublished: true, page: { consent: true, ctaUrl: 'https://app.tldw.example/' },
  description: 'Watch a long video as a short brief you can skim in under a minute, with timestamps for every key point.',
};
const template = '<html><head><title>LAUNCH_TITLE | Digivated</title><meta name="description" content="LAUNCH_DESCRIPTION"><link rel="canonical" href="https://digivated.com/launch-template"></head><body><!--LAUNCH_BODY--></body></html>';
const redis = async ([op, key]) => {
  if (op === 'ZCARD') return 1;
  if (op === 'ZREVRANGE') return [record.id];
  if (op === 'MGET') return [JSON.stringify(record)];
  if (op === 'GET') return String(key).endsWith(record.id) || String(key).endsWith(record.slug) ? (String(key).includes('launch-slug') ? record.id : JSON.stringify(record)) : null;
  return null;
};
const response = () => ({ headers: {}, statusCode: 0, setHeader(k, v) { this.headers[k] = v; }, end(body) { this.body = body; } });
const anchorsTo = (html, host) => [...html.matchAll(/<a\b[^>]*>/g)].map(([tag]) => tag).filter(tag => tag.includes(`href="https://${host}`));

test('project links are plain followed links that still credit Digivated as the referrer', () => {
  assert.equal(PROJECT_LINK_REL, 'noopener');
  assert.doesNotMatch(projectLinkAttrs(), blocked);
  assert.match(projectLinkAttrs(), new RegExp(`referrerpolicy="${PROJECT_LINK_REFERRER}"`));
  const anchor = setProjectLink({}, 'https://maker.example/');
  assert.deepEqual(anchor, { href: 'https://maker.example/', target: '_blank', rel: 'noopener', referrerPolicy: PROJECT_LINK_REFERRER });
  assert.equal(projectVisitHref('https://maker.example/app?x=1'), 'https://maker.example/app?x=1&ref=digivated');
  assert.equal(projectVisitHref('https://maker.example/?ref=own'), 'https://maker.example/?ref=own');
  assert.equal(projectVisitHref('javascript:alert(1)'), '');
  assert.equal(projectVisitHref(''), '');
});

test('every live launch page gives the maker a dofollow link to the exact submitted URLs', async () => {
  const page = response();
  await makeLaunchHandler({ redis, template })({ method: 'GET', url: '/projects/tldw', headers: {} }, page);
  assert.equal(page.statusCode, 200);
  const cta = anchorsTo(page.body, 'app.tldw.example');
  const website = anchorsTo(page.body, 'tldw.example/start');
  assert.equal(cta.length, 1);
  assert.equal(website.length, 1);
  for (const tag of [...cta, ...website]) {
    assert.match(tag, /rel="noopener"/);
    assert.match(tag, /referrerpolicy="strict-origin-when-cross-origin"/);
    assert.doesNotMatch(tag, blocked);
  }
  assert.match(website[0], /href="https:\/\/tldw\.example\/start\?plan=free"/);
  assert.doesNotMatch(page.body, /<meta name="robots"[^>]*nofollow/);
});

test('board cards keep their followed Visit link', () => {
  const section = key => `<section id="${key}" class="dg-list" data-board-section="${key}"><header class="dg-list-head"><h2><span class="dg-list-title">T</span></h2><span class="dg-list-count" data-section-count></span></header><p class="dg-list-note" data-section-note>Loading</p><ul class="dg-list-rows dg-project-list" data-section-list><li class="dg-row is-loading" aria-hidden="true"></li></ul><div class="dg-list-foot"></div></section>`;
  const html = renderHome(`<div data-board>${['current', 'upcoming', 'previous', 'top', 'archive'].map(section).join('')}</div>`, [
    { id: 'a1', name: 'Noro', pageUrl: '/projects/noro', url: 'https://noro.example', category: 'Data', publishedAt: '2026-11-30T14:00:00Z', votes: { all: 1 } },
  ], { now: Date.parse('2026-11-30T16:00:00Z') });
  const [visit] = anchorsTo(html, 'noro.example');
  assert.ok(visit);
  assert.doesNotMatch(visit, blocked);
  assert.match(visit, /referrerpolicy=/);
});

test('public scripts never add nofollow, ugc, sponsored or noreferrer to project links', () => {
  for (const file of ['src/scripts/home-board.js', 'src/scripts/all-time-directory.js', 'server/home-render.mjs']) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.match(source, /projectVisitHref/, file);
    assert.doesNotMatch(source, /rel\s*=\s*['"][^'"]*(?:nofollow|ugc|sponsored)/, file);
  }
  const creator = readFileSync(new URL('../src/scripts/creator-profile.js', import.meta.url), 'utf8');
  // Creator profiles list the maker's products by their Wall pages, with no rel restrictions.
  assert.match(creator, /link\.href='\/p\/'\+slug/);
  assert.doesNotMatch(creator, /(?:nofollow|ugc|sponsored)/);
  const launch = readFileSync(new URL('../server/launch-pages.mjs', import.meta.url), 'utf8');
  assert.equal((launch.match(/\$\{projectLinkAttrs\(\)\}\$\{visitAttrs\}/g) || []).length, 2);
});

test('titles and descriptions end on whole phrases and fit search results', () => {
  assert.equal(clipPhrase('Short and complete.', 60), 'Short and complete.');
  assert.equal(clipPhrase('Notes for teams. Shared boards keep every decision in one place for later.', 40), 'Notes for teams.');
  const cut = clipPhrase('Watch a long video as a short brief you can skim in under a minute', 52);
  assert.equal(cut, 'Watch a long video as a short brief you can skim');
  const headline = launchHeadline(record);
  assert.equal(headline, 'TLDW: Watch a long video as a short brief you can skim');
  assert.ok(`${headline} | Digivated`.length <= 70);
  assert.equal(launchHeadline({ name: 'Fieldnotes', description: 'Fieldnotes keeps research tidy.' }), 'Fieldnotes keeps research tidy.');
  assert.equal(launchHeadline({ name: 'X'.repeat(50), description: 'Something useful.' }), 'X'.repeat(50));
  const short = projectMetaDescription({ description: 'Voice notes that turn into tasks', creator: 'Ana' }, 'Productivity');
  assert.equal(short, 'Voice notes that turn into tasks. Made by Ana. Listed in Productivity on Digivated.');
  const long = projectMetaDescription(record, 'AI Agents');
  assert.ok(long.length <= 160 && long.startsWith('Watch a long video'));
  const names = ['Alpha', 'Bravo', 'Charlie Delta Echo', 'Foxtrot', 'Golf Hotel India Juliet', 'Kilo', 'Lima'];
  const category = categoryDescription('Entertainment & Games', names);
  assert.ok(category.length <= 160, category);
  assert.match(category, /^Browse 7 Entertainment & Games products launched by indie makers on Digivated, including Alpha/);
  assert.doesNotMatch(category, /…|, and |including\.$/);
});

test('the FAQ, its schema source and the AI site guide agree on which listings get a dofollow link', () => {
  const answer = faq.find(item => item.id === 'backlink');
  assert.match(answer.question, /dofollow backlink/);
  assert.match(answer.answer, /Instant Launch.*direct dofollow link/);
  assert.match(answer.answer, /Other free listings link through Digivated’s referral redirect/);
  assert.match(answer.answer, /can’t guarantee traffic/);
  assert.match(renderLlmsTxt(), /Paid listings and listings with a verified site badge link to the maker’s site with a dofollow link; other free listings use a tracked nofollow link/);
  assert.match(readFileSync(new URL('../src/pages/pricing.astro', import.meta.url), 'utf8'), /Dofollow link to your site/);
});
