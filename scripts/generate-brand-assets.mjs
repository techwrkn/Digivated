// Renders the current blue Digivated brand mark into the PNG assets search
// engines and social cards read, so the repo never ships a stale black icon.
// Source of truth is the same path data as public/digivated-tab.svg.
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const mark = (size) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><rect width="100" height="100" fill="#ffffff"/><path fill="#1d9bf0" d="M0 50C0 12 12 0 50 0S100 12 100 50 88 100 50 100 0 88 0 50Z"/><g transform="translate(26.663 10.6)scale(0.467)"><path fill="#ffffff" d="M0 50A50 50 0 0 1 100 50V92.8Q100 97.7 95 97.7H5Q0 97.7 0 92.8ZM50 29.7A16.7 16.7 0 1 0 50 63.1 16.7 16.7 0 1 0 50 29.7Z"/><path fill="#0a0b0d" d="M23.8 109.6H76.2C76.2 136.6 60.2 148.6 50 171.4 39.8 148.6 23.8 136.6 23.8 109.6Z"/></g></svg>`);

const icons = [
  ['digivated-daylight-mark.png', 96],
  ['apple-touch-icon.png', 180],
  ['digivated-favicon.png', 64],
  ['digivated-icon-192.png', 192],
  ['digivated-icon-512.png', 512],
  ['digivated-logo-blue.png', 1024],
  ['digivated-logo-transparent.png', 1024],
];

await mkdir('dist', { recursive: true });
for (const [name, size] of icons) {
  await sharp(mark(size)).png().toFile(`dist/${name}`);
}

const card = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#ffffff"/>
<text x="72" y="108" font-family="sans-serif" font-size="44" font-weight="700" fill="#0a0b0d">Digivated</text>
<text x="72" y="252" font-family="sans-serif" font-size="76" font-weight="700" fill="#0a0b0d">Launch your</text>
<text x="72" y="340" font-family="sans-serif" font-size="76" font-weight="700" fill="#0a0b0d">product.</text>
<text x="72" y="428" font-family="sans-serif" font-size="76" font-weight="700" fill="#0a0b0d">Climb The Floor.</text>
<text x="72" y="518" font-family="sans-serif" font-size="32" fill="#464c56">Free daily queue, no badge required.</text>
<text x="72" y="564" font-family="sans-serif" font-size="32" fill="#464c56">Or launch today for $1.</text>
<g transform="translate(820 90) scale(3)"><path fill="#1d9bf0" d="M0 50C0 12 12 0 50 0S100 12 100 50 88 100 50 100 0 88 0 50Z"/><g transform="translate(26.663 10.6)scale(0.467)"><path fill="#ffffff" d="M0 50A50 50 0 0 1 100 50V92.8Q100 97.7 95 97.7H5Q0 97.7 0 92.8ZM50 29.7A16.7 16.7 0 1 0 50 63.1 16.7 16.7 0 1 0 50 29.7Z"/><path fill="#0a0b0d" d="M23.8 109.6H76.2C76.2 136.6 60.2 148.6 50 171.4 39.8 148.6 23.8 136.6 23.8 109.6Z"/></g></g>
<rect y="616" width="1200" height="14" fill="#1d9bf0"/>
</svg>`);
await sharp(card).png().toFile('dist/digivated-social-card-v10.png');
console.log('brand assets generated');
