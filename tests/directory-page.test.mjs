import test from 'node:test';
import assert from 'node:assert/strict';
import { renderDirectory } from '../server/directory-page.mjs';
import { buildSitemapEntries } from '../server/sitemap.mjs';

test('directory links only to canonical sitemap entries and encodes public text', () => {
  const template = '<main><div id="directory-entries"></div></main>';
  const sources = {
    wallListings: [{ slug: 'safe', name: 'A & B', tagline: '<script>hello</script>', category_slug: 'ai' }, { slug: 'not-in-sitemap', name: 'Private' }],
    creators: [{ name: 'Ada', path: '/creator/ada' }, { name: 'Other', path: '/admin' }],
    wallDays: [{ snapshot_date: '2026-01-01' }],
    threads: [{ slug: 'first-thread', title: 'Questions & answers' }],
  };
  const entries = buildSitemapEntries(sources).filter(e => !e.loc.endsWith('not-in-sitemap'));
  const html = renderDirectory(template, entries, sources);
  for (const path of ['/p/safe', '/creator/ada', '/daily/2026-01-01', '/threads/first-thread']) assert.ok(html.includes('href="' + path + '"'), path);
  assert.match(html, /A &amp; B/);
  assert.doesNotMatch(html, /Private|admin|<script>/);
});

test('old directory categories resolve to a known topic and retain campaign tags', async () => {
  const { categoryDestination } = await import('../server/category-links.mjs');
  for (const [old, target] of [['AI Agents','ai-tools'], ['Apps','productivity'], ['Design & Creative','design'], ['Developer Tools','developer-tools'], ['Marketing & SEO','marketing'], ['Business & Operations','business'], ['Other','other-products']]) {
    const params = new URLSearchParams({ category: old, part: 'directory', utm_source: 'old link' });
    assert.equal(categoryDestination(params), '/categories/' + target + '?utm_source=old+link');
  }
  for (const category of ['', 'unknown', 'constructor', '//example.com']) {
    assert.equal(categoryDestination(new URLSearchParams({ category })), '');
  }
});
