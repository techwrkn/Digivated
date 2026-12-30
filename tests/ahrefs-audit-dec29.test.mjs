import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { guideDates } from '../src/data/guide-dates.mjs';
import { siteSchema } from '../src/lib/site-schema.mjs';
import { threadPageTitle } from '../src/lib/threads-ui.mjs';
import { fillDescription } from '../server/page-head.mjs';
import { renderProductPage } from '../server/wall-page.mjs';
import { renderThreadPage } from '../server/thread-page.mjs';
import { robotDisallows } from '../server/robots-txt.mjs';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('the monitoring script keeps its name between deployments', async () => {
  const [config, script, platform, wall] = await Promise.all(['astro.config.mjs', 'src/scripts/monitoring.js', 'src/layouts/Platform.astro', 'src/layouts/Wall.astro'].map(read));
  assert.doesNotMatch(config + script, /PUBLIC_SENTRY_RELEASE|VERCEL_GIT_COMMIT_SHA/);
  assert.match(script, /meta\[name="release"\]/);
  for (const layout of [platform, wall]) assert.match(layout, /<meta name="release" content=\{process\.env\.VERCEL_GIT_COMMIT_SHA\}/);
});

test('every guide has a page and dated Article data', async () => {
  for (const [path, [published, modified]] of Object.entries(guideDates)) {
    await read(`src/pages${path}.astro`);
    assert.ok(published <= modified, path);
    const article = siteSchema({ path, title: 'A guide | Digivated', description: 'x', canonicalUrl: `https://digivated.com${path}` })['@graph'].find(node => node['@type'] === 'Article');
    assert.deepEqual([article.headline, article.datePublished, article.dateModified], ['A guide', published, modified]);
  }
  assert.ok(!siteSchema({ path: '/pricing' })['@graph'].some(node => node['@type'] === 'Article'));
});

test('short descriptions are filled and long ones are left alone', () => {
  const page = tagline => /name="description" content="([^"]*)"/.exec(renderProductPage('<head><title>x</title><meta name="description" content="x"></head>', { slug: 'kit', name: 'LiveTranslate', tagline, category_slug: 'ai' }))[1];
  for (const text of ['Real-time AI voice translation for meetings and events', 'Free SolidWorks and CAD tutorials, guides and learning resources for beginners and students.']) {
    assert.ok(page(text).startsWith(text.replace(/\.$/, '')));
    assert.ok(page(text).length >= 110 && page(text).length <= 160, page(text));
  }
  const long = 'word '.repeat(24).trim();
  assert.equal(fillDescription(long, ['More.']), long);
});

test('thread titles drop web addresses and fit a search result', () => {
  assert.equal(threadPageTitle('Welcome!'), 'Welcome! | Digivated Threads');
  const title = threadPageTitle('We built SmartStay Access (https://smartstayaccess.com), a self check-in tool for short-term rental hosts and property…');
  assert.ok(title.length <= 72 && title.startsWith('We built SmartStay Access, a self'), title);
  assert.doesNotMatch(title, /https?:/);
});

test('a thread is readable without scripts, and stays safe', async () => {
  const source = (await read('src/pages/threads/thread.astro')).split('<Platform')[1].replace(/^[^>]*>/, '');
  const template = `<html><head><title>x</title><link rel="canonical" href="x"></head>${source}</html>`;
  const thread = { slug: 'hello', title: 'Hello <b>', body: 'First <script>.\n\nSecond.', forum: 'general' };
  const html = renderThreadPage(template, { slug: 'hello', thread });
  assert.match(html, /<h1 data-thread-title>Hello &lt;b&gt;<\/h1>/);
  assert.match(html, /data-thread-body><p>First &lt;script&gt;\.<\/p><p>Second\.<\/p><\/div>/);
  assert.match(html, /<div data-thread-root>/);
  assert.match(html, /<p class="talk-status" data-thread-status role="status" hidden>/);
  assert.match(html, /data-thread-skeleton aria-hidden="true" hidden>/);
  const missing = renderThreadPage(template, { slug: 'hello', thread: null, status: 404 });
  assert.match(missing, /data-thread-root hidden>/);
});

test('form links do not create a new page for every listing or story', async () => {
  assert.ok(robotDisallows.includes('/threads/new'));
  assert.doesNotMatch(await read('src/components/Directory.astro'), /directories\/submit\?/);
  assert.match(await read('src/scripts/directories.js'), /location\.hash/);
});
