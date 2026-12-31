import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { brandAssets, brandColors, brandFaq } from '../src/data/brand-assets.mjs';
import { SOCIAL_IMAGE, SOCIAL_IMAGE_ALT } from '../src/lib/page-title.mjs';
import { siteSchema } from '../src/lib/site-schema.mjs';
import { renderSitemap } from '../server/sitemap.mjs';
import { renderFloorBadge } from '../server/floor-badges.mjs';

const file = path => new URL(`../public${path}`, import.meta.url);

test('every official file exists at the size the page and structured data give', async () => {
  for (const { src, width, height, files } of Object.values(brandAssets)) {
    const size = await sharp(await readFile(file(src))).metadata();
    assert.deepEqual([size.width, size.height], [width, height], src);
    for (const [, download] of files) await access(file(download));
  }
});

test('the wordmark is whole, with clear space on every side', async () => {
  for (const { src } of [brandAssets.wordmark, brandAssets.white]) {
    const { info } = await sharp(await readFile(file(src))).trim({ threshold: 10 }).toBuffer({ resolveWithObject: true });
    const left = -info.trimOffsetLeft, top = -info.trimOffsetTop;
    const right = 2400 - left - info.width, bottom = 1260 - top - info.height;
    for (const space of [left, right, top, bottom]) assert.ok(space > 200, `${src} has ${space}px`);
    assert.ok(Math.abs(left - right) < 6 && Math.abs(top - bottom) < 6, `${src} is off centre`);
  }
});

test('the build never draws brand art with whatever font the server has', async () => {
  const { scripts } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.doesNotMatch(scripts.build, /brand/);
  for (const { files } of Object.values(brandAssets)) for (const [, download] of files) {
    if (download.endsWith('.svg')) assert.doesNotMatch(await readFile(file(download), 'utf8'), /<text|font-family/);
  }
});

test('the shared homepage card is the official one, at the size the layouts declare', async () => {
  assert.ok(SOCIAL_IMAGE.startsWith(`https://digivated.com${brandAssets.card.src}?v=`));
  assert.equal(SOCIAL_IMAGE_ALT, brandAssets.card.alt);
  for (const layout of ['Platform', 'Wall']) {
    const text = await readFile(new URL(`../src/layouts/${layout}.astro`, import.meta.url), 'utf8');
    assert.match(text, /og:image:width" content="2400"/);
    assert.match(text, /og:image:height" content="1260"/);
  }
});

test('the badge picture in emails matches the live badge', async () => {
  const pixels = input => sharp(input, { density: 288 }).resize(286, 60).flatten({ background: '#fff' }).raw().toBuffer();
  const [live, saved] = await Promise.all([pixels(Buffer.from(renderFloorBadge({ style: 'eyes', still: true }))), pixels(await readFile(file('/email/badge.png')))]);
  const difference = live.reduce((sum, value, index) => sum + Math.abs(value - saved[index]), 0) / live.length;
  assert.ok(difference < 4, `Run node scripts/build-brand.mjs icons (difference ${difference})`);
});

test('search engines get the logo, its pictures and the answers', async () => {
  const graph = siteSchema({ path: '/brand', canonicalUrl: 'https://digivated.com/brand', faq: brandFaq })['@graph'];
  const page = graph.find(node => node['@type'] === 'WebPage');
  assert.equal(page.primaryImageOfPage.contentUrl, 'https://digivated.com/digivated-indie-product-launch-leaderboard-logo.png');
  assert.equal(page.about['@id'], graph.find(node => node['@type'] === 'Organization')['@id']);
  assert.equal(graph.find(node => node['@type'] === 'FAQPage').mainEntity.length, brandFaq.length);
  const xml = renderSitemap([{ loc: '/brand' }]);
  for (const { src } of Object.values(brandAssets)) assert.ok(xml.includes(`<image:loc>https://digivated.com${src}</image:loc>`), src);
  const brandPage = await readFile(new URL('../src/pages/brand.astro', import.meta.url), 'utf8');
  assert.match(brandPage, /faq=\{brandFaq\}/);
  assert.equal(brandColors[0][1], '#1d9bf0');
});
