// Renders the current blue Digivated brand mark into the PNG assets search
// engines and social cards read, so the repo never ships a stale black icon.
// Source of truth is the same path data as public/digivated-tab.svg.
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import { renderFloorBadge } from '../server/floor-badges.mjs';

const mark = (size) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><rect width="100" height="100" fill="#ffffff"/><path fill="#1d9bf0" d="M0 50C0 12 12 0 50 0S100 12 100 50 88 100 50 100 0 88 0 50Z"/><g transform="translate(26.663 10.6)scale(0.467)"><path fill="#ffffff" d="M0 50A50 50 0 0 1 100 50V92.8Q100 97.7 95 97.7H5Q0 97.7 0 92.8ZM50 29.7A16.7 16.7 0 1 0 50 63.1 16.7 16.7 0 1 0 50 29.7Z"/><path fill="#0a0b0d" d="M23.8 109.6H76.2C76.2 136.6 60.2 148.6 50 171.4 39.8 148.6 23.8 136.6 23.8 109.6Z"/></g></svg>`);

// Email apps don't draw SVG, so the badge shown in emails is a picture of the real one.
await mkdir('dist/email', { recursive: true });
await sharp(Buffer.from(renderFloorBadge({ style: 'eyes', still: true })), { density: 288 }).png().toFile('dist/email/badge.png');

// Canonical descriptive names for search and AI answers, plus every legacy
// logo filename regenerated blue in place so old hotlinks and Google Images
// results update instead of breaking.
const icons = [
  ['digivated-indie-product-launch-leaderboard-logo.png', 1024],
  ['digivated-indie-product-launch-leaderboard-icon-512.png', 512],
  ['digivated-indie-product-launch-leaderboard-icon-192.png', 192],
  ['digivated-daylight-mark.png', 96],
  ['apple-touch-icon.png', 180],
  ['digivated-favicon.png', 64],
  ['digivated-icon-192.png', 192],
  ['digivated-icon-512.png', 512],
  ['digivated-logo-blue.png', 1024],
  ['digivated-logo-transparent.png', 1024],
  ['digivated-logo.png', 256],
  ['digivated-ascii-art.png', 384],
  ['digivated-ascii-icon.png', 384],
  ['digivated-ascii-icon-transparent.png', 384],
  ['digivated-ascii-touch.png', 384],
  ['digivated-ascii-touch-transparent.png', 384],
  ['email/digivated-profile.jpg', 144],
];

await mkdir('dist/email', { recursive: true });
for (const [name, size] of icons) {
  const image = sharp(mark(size));
  await (name.endsWith('.jpg') ? image.jpeg({ quality: 92 }) : image.png()).toFile(`dist/${name}`);
}
await sharp(mark(256)).jpeg({ quality: 92 }).toFile('dist/digivated-logo.jpg');
await sharp(mark(1024)).jpeg({ quality: 92 }).toFile('dist/digivated-logo-site.jpg');
await sharp(mark(512)).webp({ quality: 92 }).toFile('dist/digivated-logo.webp');

const wordmark = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#ffffff"/><path fill="#1d9bf0" d="M120 315C190 255 250 240 300 245V385C250 390 190 375 120 315Z"/><text x="330" y="385" font-family="sans-serif" font-size="150" font-weight="800" letter-spacing="-6" fill="#0a0b0d">Digivated | Launch Indie Apps</text></svg>`);
await sharp(wordmark).png().toFile('dist/digivated-indie-product-launch-leaderboard-wordmark.png');
const card = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#ffffff"/>
<text x="72" y="96" font-family="sans-serif" font-size="34" font-weight="700" fill="#0a0b0d">Digivated | Launch Indie Apps</text>
<text x="72" y="252" font-family="sans-serif" font-size="68" font-weight="700" fill="#0a0b0d">and AI Tools</text>
<text x="72" y="340" font-family="sans-serif" font-size="68" font-weight="700" fill="#0a0b0d">Free or for $1.</text>
<text x="72" y="428" font-family="sans-serif" font-size="68" font-weight="700" fill="#0a0b0d">Climb The Floor.</text>
<text x="72" y="518" font-family="sans-serif" font-size="32" fill="#464c56">Free daily queue, no badge required.</text>
<text x="72" y="564" font-family="sans-serif" font-size="32" fill="#464c56">Instant Launch is live today with 10 points.</text>
<g transform="translate(850 105) scale(2.7)"><path fill="#1d9bf0" d="M0 50C0 12 12 0 50 0S100 12 100 50 88 100 50 100 0 88 0 50Z"/><g transform="translate(26.663 10.6)scale(0.467)"><path fill="#ffffff" d="M0 50A50 50 0 0 1 100 50V92.8Q100 97.7 95 97.7H5Q0 97.7 0 92.8ZM50 29.7A16.7 16.7 0 1 0 50 63.1 16.7 16.7 0 1 0 50 29.7Z"/><path fill="#0a0b0d" d="M23.8 109.6H76.2C76.2 136.6 60.2 148.6 50 171.4 39.8 148.6 23.8 136.6 23.8 109.6Z"/></g></g>
<rect y="616" width="1200" height="14" fill="#1d9bf0"/>
</svg>`);
for (const name of [
  'digivated-indie-product-launch-leaderboard-social-card.png',
  'digivated-social-card-v10.png', 'digivated-social-card-v9.png',
  'digivated-social-card-v8.png', 'digivated-social-card-v7.png',
  'digivated-social-card-v6.png', 'digivated-social-card-v5.png',
  'digivated-social-card-v4.png', 'digivated-social-card-v3.png',
  'digivated-social-card-v2.png', 'digivated-og-card.png',
]) await sharp(card).png().toFile(`dist/${name}`);

// Browsers and search engines still request /favicon.ico directly, so ship a
// real multi-size blue icon there instead of a 404.
const icoPngs = [];
for (const size of [16, 32, 48]) icoPngs.push({ size, data: await sharp(mark(size)).png().toBuffer() });
const icoHeader = Buffer.alloc(6 + icoPngs.length * 16);
icoHeader.writeUInt16LE(0, 0); icoHeader.writeUInt16LE(1, 2); icoHeader.writeUInt16LE(icoPngs.length, 4);
let icoOffset = icoHeader.length;
icoPngs.forEach(({ size, data }, i) => {
  const at = 6 + i * 16;
  icoHeader[at] = size; icoHeader[at + 1] = size; icoHeader.writeUInt16LE(1, at + 4); icoHeader.writeUInt16LE(32, at + 6);
  icoHeader.writeUInt32LE(data.length, at + 8); icoHeader.writeUInt32LE(icoOffset, at + 12); icoOffset += data.length;
});
await writeFile('dist/favicon.ico', Buffer.concat([icoHeader, ...icoPngs.map(({ data }) => data)]));

console.log('brand assets generated');
