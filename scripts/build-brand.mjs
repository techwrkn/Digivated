// Draws every icon, wordmark, link-preview card and banner in public/ from the shared logo (src/lib/brand.mjs).
// Run by hand after changing the logo or a card: node scripts/build-brand.mjs [icons|cards]
// The files are static, so previews cost nothing at runtime and never depend on a server's fonts.
// Nothing else draws brand art: the build only copies what is saved here.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { BLUE, INK, PAPER, ROCKET, ROW, flame, markSvg, rowBody, rowSvg, tileBody, tileSvg, wordSvg } from '../src/lib/brand.mjs';
import { mosaicBand } from '../src/lib/pixel-sky.mjs';
import { renderFloorBadge } from '../server/floor-badges.mjs';

const root = new URL('../public/', import.meta.url);
const save = (name, data) => writeFile(new URL(name, root), data);
const only = process.argv[2];
const square = 'M0 0H100V100H0Z';
const raster = (svg, width, height = width) => sharp(Buffer.from(svg), { density: 72 * Math.max(1, width / 100) }).resize(width, height);

// The names search engines and the brand page use.
const OFFICIAL = 'digivated-indie-product-launch-leaderboard';
const named = (svg, title) => svg.replace('<svg ', '<svg role="img" ').replace('>', `><title>${title}</title>`);

async function icons() {
  const small = tileSvg({ fill: .8 });
  for (const name of ['favicon.svg', 'digivated-tab.svg']) await save(name, small);
  for (const name of ['digivated-mark.svg', 'digivated-new-mark.svg']) await save(name, markSvg());
  await save('digivated-dark-mark.svg', markSvg(PAPER));
  await save('digivated-horizontal.svg', rowSvg());
  await save('digivated-wordmark.svg', wordSvg());
  await save('digivated-wordmark-dark.svg', wordSvg(PAPER));
  // Phones round the corners themselves, so touch icons are full squares.
  const full = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${tileBody({ shape: square })}</svg>`;
  const png = (svg, size) => raster(svg, size).png({ compressionLevel: 9, palette: size > 200 }).toBuffer();
  const tile = small;
  await save('apple-touch-icon.png', await png(full, 180));
  await save('digivated-daylight-mark.png', await png(small, 96));
  await save(`${OFFICIAL}-logo.png`, await png(tile, 1024));
  await save(`${OFFICIAL}-logo.svg`, named(tile, 'Digivated logo'));
  for (const size of [192, 512]) for (const name of [`${OFFICIAL}-icon-${size}.png`, `digivated-icon-${size}.png`]) await save(name, await png(tile, size));
  await save('digivated-favicon.png', await png(small, 64));
  // /favicon.ico is requested directly by browsers and search engines.
  const icoPngs = [];
  for (const size of [16, 32, 48]) icoPngs.push({ size, data: await png(small, size) });
  const icoHeader = Buffer.alloc(6 + icoPngs.length * 16);
  icoHeader.writeUInt16LE(1, 2); icoHeader.writeUInt16LE(icoPngs.length, 4);
  let icoOffset = icoHeader.length;
  icoPngs.forEach(({ size, data }, i) => {
    const at = 6 + i * 16;
    icoHeader[at] = size; icoHeader[at + 1] = size; icoHeader.writeUInt16LE(1, at + 4); icoHeader.writeUInt16LE(32, at + 6);
    icoHeader.writeUInt32LE(data.length, at + 8); icoHeader.writeUInt32LE(icoOffset, at + 12); icoOffset += data.length;
  });
  await save('favicon.ico', Buffer.concat([icoHeader, ...icoPngs.map(({ data }) => data)]));
  // Older addresses that mail, feeds and other sites may still point at.
  for (const name of ['digivated-logo-transparent.png', 'digivated-logo-blue.png']) await save(name, await png(tile, 1024));
  await save('digivated-logo.png', await png(tile, 256));
  for (const name of ['digivated-ascii-icon.png', 'digivated-ascii-icon-transparent.png', 'digivated-ascii-touch.png', 'digivated-ascii-touch-transparent.png', 'digivated-ascii-art.png']) await save(name, await png(tile, 384));
  await save('digivated-logo.webp', await raster(tile, 384).webp({ quality: 92 }).toBuffer());
  for (const [name, size] of [['digivated-logo.jpg', 256], ['digivated-logo-site.jpg', 1024], ['email/digivated-profile.jpg', 144]]) await save(name, await raster(full, size).jpeg({ quality: 92 }).toBuffer());
  // Email apps don't draw SVG, so the badge shown in emails is a picture of the real one.
  await save('email/badge.png', await sharp(Buffer.from(renderFloorBadge({ style: 'eyes', still: true })), { density: 288 }).png().toBuffer());
  await wordmarks();
  // Pictures without words, for places that still ask for an SVG.
  for (const [name, width, height] of [['digivated-social-card.svg', 1200, 630], ['membership-cover.svg', 1600, 900]]) {
    await save(name, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Digivated"><defs><linearGradient id="sky" x2="0" y2="1">${SKY_STOPS.map(([at, color]) => `<stop offset="${at}" stop-color="${color}"/>`).join('')}</linearGradient></defs><path fill="url(#sky)" d="M0 0H${width}V${height}H0Z"/>${scene(width, height, { climb: .2 })}<g transform="translate(72 72)scale(.8)">${rowBody()}</g></svg>`);
  }
  console.log('icons drawn');
}

/* The name as it stands in the header, with the clear space it needs on every side. */
async function wordmarks() {
  const [width, height] = ROW.box, clear = 62;
  const padded = ink => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width + clear * 2} ${height + clear * 2}"><g transform="translate(${clear} ${clear})">${rowBody(ink)}</g></svg>`;
  const plate = (ink, paper) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630"><path fill="${paper}" d="M0 0H1200V630H0Z"/><g transform="translate(${(1200 - width * 1.12) / 2} ${(630 - height * 1.12) / 2})scale(1.12)">${rowBody(ink)}</g></svg>`;
  const flat = (svg, wide, high) => sharp(Buffer.from(svg), { density: 72 * wide / Number(svg.match(/viewBox="0 0 (\S+)/)[1]) }).resize(wide, high).png({ compressionLevel: 9, palette: true }).toBuffer();
  for (const [name, ink, paper] of [['wordmark', INK, PAPER], ['wordmark-white', PAPER, INK]]) {
    // On a plain background for pages and image search, and with none for placing on a design.
    await save(`${OFFICIAL}-${name}.png`, await flat(plate(ink, paper), 2400, 1260));
    await save(`${OFFICIAL}-${name}-transparent.png`, await flat(padded(ink), 2400, Math.round(2400 * (height + clear * 2) / (width + clear * 2))));
    await save(`${OFFICIAL}-${name}.svg`, named(padded(ink), 'Digivated'));
  }
}

/* The homepage's morning sky (--sky in tokens.css). */
const SKY_STOPS = [[0, '#c9e4ff'], [.32, '#d9ebff'], [.6, '#e8f2ff'], [1, '#fff2e4']];

/* The scene on every card: a row of Ds, and the one that has lifted off. */
function scene(width, height, { d = 84, gap = 20, at = .8, climb = .34, dark = false } = {}) {
  const step = d + gap, count = Math.ceil(width / step) + 1, hero = Math.round(at * width / step);
  const offset = (width - (count * step - gap)) / 2, k = d / 100;
  const row = Array.from({ length: count }, (_, index) => index === hero ? '' : `<path transform="translate(${offset + index * step} ${height - d * .8})scale(${k})" d="${ROCKET}"/>`).join('');
  const top = height * climb, length = (height * 1.02 - top) / k - 109.6;
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g fill="${dark ? '#2b303a' : '#b7cdee'}">${row}</g><g transform="translate(${offset + hero * step} ${top})scale(${k})"><path fill="${dark ? PAPER : INK}" d="${ROCKET}"/><path fill="${BLUE}" d="${flame(length)}"/></g></svg>`;
}

const cards = {
  home: ['Launch your product.<br><em>Climb The Floor.</em>', 'Launch indie apps and AI tools, free or for $1.'],
  default: ['Launch your product.<br><em>Climb The Floor.</em>', 'Launch indie apps and AI tools, free or for $1.'],
  threads: ['Talk shop with indie makers.', 'Ask questions, share progress and get feedback.'],
  thread: ['Join the discussion.', 'Read the thread and add your reply.'],
  projects: ['See what makers are building.', 'Independent products and the people behind them.'],
  news: ['Tech, AI and markets, in short.', 'The stories worth a maker’s time.'],
  launch: ['A product worth a look.', 'See it, upvote it and tell the maker what you think.'],
  creator: ['Meet the maker behind the work.', 'Profiles and products from independent makers.'],
  community: ['Meet the people behind the products.', 'Independent makers, their work and what they need.'],
  pro: ['More room<br>to launch.', 'More products, each live the moment you publish.'],
};
const places = { threads: .87, thread: .87, projects: .8, news: .87, launch: .72, creator: .8, community: .87, pro: .8 };

function cardHtml(key, width, height, font) {
  const [title, sub] = cards[key], unit = Math.min(width / 1200, height / 630);
  // The homepage's pixel sky, kept to the side the rocket is flying into.
  const band = mosaicBand({ cols: 100, rows: 13, twinkle: 0 });
  const pixels = `<svg class="pixels" viewBox="0 0 ${band.width} ${band.height}" shape-rendering="crispEdges">${band.rows.flatMap(row => row.paths).map(({ fill, d }) => `<path fill="${fill}" d="${d}"/>`).join('')}</svg>`;
  return `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:G;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 900}
*{margin:0;box-sizing:border-box}body{position:relative;width:${width}px;height:${height}px;overflow:hidden;background:radial-gradient(75% 80% at 26% 55%,#ffffffb8,#fff0),linear-gradient(${SKY_STOPS.map(([at, color]) => `${color} ${at * 100}%`)});color:#131928;font-family:G;-webkit-font-smoothing:antialiased}
.pixels{position:absolute;top:0;left:0;width:100%;height:auto;-webkit-mask:linear-gradient(90deg,#0000 38%,#000 82%)}
.scene{position:absolute;inset:0}.say{position:absolute;left:${72 * unit}px;top:${64 * unit}px;width:${760 * unit}px}
.say>svg{display:block;height:${42 * unit}px;width:auto}h1{margin-top:${74 * unit}px;font-size:${78 * unit}px;line-height:1.05;letter-spacing:-.05em;font-weight:740;text-wrap:balance}
em{font-style:normal;color:#2258dc}
p{margin-top:${22 * unit}px;font-size:${29 * unit}px;line-height:1.35;color:#343c49;letter-spacing:-.012em}
</style>${pixels}<div class="scene">${scene(width, height, { d: 84 * unit, gap: 20 * unit, at: places[key] || .84, climb: key === 'thread' || key === 'launch' ? .26 : .2 })}</div>
<div class="say">${rowSvg()}<h1>${title}</h1><p>${sub}</p></div>`;
}

async function drawCards() {
  const { chromium } = await import('@playwright/test');
  const font = (await readFile(new URL('fonts/geist-variable.woff2', root))).toString('base64');
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  const page = await browser.newPage();
  const shoot = async (key, width, height) => {
    await page.setViewportSize({ width, height });
    await page.setContent(cardHtml(key, width, height, font));
    await page.evaluate(() => document.fonts.ready);
    return page.screenshot();
  };
  const banner = async (width, height) => {
    await page.setViewportSize({ width, height });
    await page.setContent(`<style>body{margin:0;background:linear-gradient(${SKY_STOPS.map(([at, color]) => `${color} ${at * 100}%`)})}svg{display:block}</style>${scene(width, height, { d: 136, gap: 31, at: .74, climb: .25 })}`);
    return page.screenshot();
  };
  // Full colour: a palette would turn the sky into stripes.
  const png = shot => sharp(shot).png({ compressionLevel: 9, effort: 10 }).toBuffer();
  await mkdir(new URL('share/', root), { recursive: true });
  for (const key of ['default', 'threads', 'thread', 'projects', 'news', 'launch', 'creator', 'community']) await save(`share/${key}.png`, await png(await shoot(key, 1200, 630)));
  // Link previews read the first; the second is for press and print.
  await save(`${OFFICIAL}-social-card-large.png`, await png(await shoot('home', 2400, 1260)));
  const home = await png(await shoot('home', 1200, 630));
  await save(`${OFFICIAL}-social-card.png`, home);
  // Every earlier card keeps its address, for links that were shared before.
  for (const version of [2, 6, 7, 8, 9, 10]) await save(`digivated-social-card-v${version}.png`, home);
  const older = await png(await shoot('home', 1200, 628));
  for (const name of ['digivated-social-card-v3.png', 'digivated-social-card-v4.png', 'digivated-og-card.png']) await save(name, older);
  await save('digivated-social-card-v5.png', await png(await shoot('home', 1200, 675)));
  await save('email/digivated-homepage-desktop.png', await png(await shoot('home', 1440, 900)));
  await save('membership-cover.png', await png(await shoot('pro', 1600, 900)));
  await save('digivated-tech-markets-banner.png', await png(await banner(2172, 724)));
  await save('membership-thumbnail.png', await raster(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${tileBody({ shape: square })}</svg>`, 1000).png({ palette: true }).toBuffer());
  await browser.close();
  console.log('cards drawn');
}

if (only !== 'cards') await icons();
if (only !== 'icons') await drawCards();
