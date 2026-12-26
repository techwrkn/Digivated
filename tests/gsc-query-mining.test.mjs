import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderNewsStoryPage } from '../server/news-story-page.mjs';
import { newsArticleMarkup } from '../src/lib/news-story.mjs';

const page = name => readFileSync(new URL(`../src/pages/${name}.astro`, import.meta.url), 'utf8');

test('launch and submit metadata use current free and Instant Launch facts', () => {
  for (const source of [page('launch'), page('submit')]) {
    assert.match(source, /title="Submit your product free or launch today"/);
    assert.match(source, /free daily queue with no badge required/);
    assert.match(source, /Instant Launch for \$1 to go live today with 10 permanent points and a dofollow link/);
    assert.match(source, /href="\/how-the-floor-works"/);
    assert.match(source, /href="\/product-hunt-alternatives"/);
    assert.match(source, /href="\/directory"/);
    assert.match(source, /href="\/tool-directory"/);
  }

  const launchIntro = page('launch').split('<div class="submission-layout')[0];
  assert.match(launchIntro, /<h1>Submit your product free<\/h1>/);
  assert.match(launchIntro, /Up to three projects per maker/);
  assert.match(launchIntro, /Up to five free launches go live each day just after midnight UTC/);
  assert.match(launchIntro, /stay listed for 30 days/);
  assert.match(launchIntro, /Each additional project costs \$5 with Instant Launch included/);
  assert.doesNotMatch(launchIntro, /weekly board|pick a day|Free with a verified badge|Free with a badge|Starter and Pro/);
});

test('directory pages distinguish launched products from tools makers use', () => {
  const discover = page('discover');
  assert.match(discover, /title="AI startup and indie product directory"/);
  assert.match(discover, /<h1 id="dg-dir-title">AI startup and indie product directory<\/h1>/);
  assert.match(discover, /href="\/submit">Submit your product free or launch today<\/a>/);
  assert.match(discover, /href="\/tool-directory">AI tools directory<\/a>/);

  const tools = page('tool-directory');
  assert.match(tools, /title="AI tools directory for indie makers"/);
  assert.match(tools, /<PageHead title="AI tools directory">/);
  assert.match(tools, /separate from products launched on Digivated/);
  assert.match(tools, /href="\/directory">AI startup and indie product directory<\/a>/);
  assert.match(tools, /href="\/submit">Submit your product free or launch today<\/a>/);
});

test('homepage, about and alternatives state the brand and current launch rules clearly', () => {
  const home = page('index');
  assert.match(home, /title="Startup launch leaderboard and product directory"/);
  assert.match(home, /Digivated is a startup launch leaderboard and product directory/);
  assert.match(home, /href="\/directory">AI startup and indie product directory<\/a>/);
  assert.match(home, /href="\/tool-directory">AI tools directory<\/a>/);

  const about = page('about');
  assert.match(about, /title="About Digivated and The Floor leaderboard"/);
  assert.match(about, /Digivated is a startup launch leaderboard and product directory/);
  assert.match(about, /up to three projects per maker/);
  assert.match(about, /no badge required/);
  assert.match(about, /Each additional project costs \$5 with Instant Launch included/);

  const alternatives = page('product-hunt-alternatives');
  assert.match(alternatives, /title="14 Product Hunt alternatives compared by cost and wait"/);
  assert.match(alternatives, /Up to three projects per maker can join the free daily queue/);
  assert.match(alternatives, /30 days listed and no badge required/);
  assert.match(alternatives, /href="\/directory">AI startup and indie product directory<\/a>/);
});

test('news stories expose a distinct updated date without changing the source facts', () => {
  const story = {
    id: 'a'.repeat(24),
    headline: 'Example company ships a product update',
    summary: 'Example company shipped the update. The source explains what changed.',
    category: 'ai-tech',
    sourceName: 'Example Source',
    sourceUrl: 'https://example.com/story',
    sourcePublishedAt: '2026-12-20T12:00:00.000Z',
    publishedAt: '2026-12-20T12:05:00.000Z',
    updatedAt: '2026-12-21T09:30:00.000Z',
  };
  const template = '<html><head><title>News | Digivated</title><meta name="description" content="x"><link rel="canonical" href="https://digivated.com/news"><meta property="og:url" content="https://digivated.com/news"><meta property="og:type" content="website"><meta property="og:title" content="x"><meta property="og:description" content="x"><meta name="twitter:title" content="x"><meta name="twitter:description" content="x"><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage","url":"https://digivated.com/news"}]}</script></head><body><div data-news-story-root><p data-news-story-status>Loading story…</p></div></body></html>';
  const html = renderNewsStoryPage(template, { id: story.id, story, related: [], status: 200 });
  assert.match(html, /<title>Example company ships a product update \| Digivated News<\/title>/);
  assert.match(html, /property="article:published_time" content="2026-12-20T12:00:00\.000Z"/);
  assert.match(html, /property="article:modified_time" content="2026-12-21T09:30:00\.000Z"/);
  assert.match(html, /<dt>Updated<\/dt>/);
  assert.match(html, /Read the full story on Example Source/);

  const data = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
  const article = data['@graph'].find(node => node['@type'] === 'NewsArticle');
  assert.equal(article.datePublished, story.sourcePublishedAt);
  assert.equal(article.dateModified, story.updatedAt);
  assert.match(newsArticleMarkup(story), /Example company shipped the update\./);
});
