// Draws every icon, link-preview card and banner in public/ from the shared logo (src/lib/brand.mjs).
// Run by hand after changing the logo or a card: node scripts/build-brand.mjs [icons|cards]
// The files are static, so previews cost nothing at runtime and never depend on a server's fonts.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { BLUE, INK, MIST, PAPER, ROCKET, flame, markSvg, rowBody, rowSvg, tileBody, tileSvg, wordSvg } from '../src/lib/brand.mjs';

const root = new URL('../public/', import.meta.url);
const save = (name, data) => writeFile(new URL(name, root), data);
const only = process.argv[2];
const square = 'M0 0H100V100H0Z';
const raster = (svg, width, height = width) => sharp(Buffer.from(svg), { density: 72 * Math.max(1, width / 100) }).resize(width, height);

async function icons() {
  // Browser tabs are tiny, so the mark fills more of the tile there.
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
  const tile = tileSvg();
  await save('apple-touch-icon.png', await png(full, 180));
  await save('digivated-daylight-mark.png', await png(tileSvg({ fill: .74 }), 96));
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
  await save('digivated-logo-transparent.png', await png(tile, 1024));
  await save('digivated-logo.png', await png(tile, 256));
  for (const name of ['digivated-ascii-icon.png', 'digivated-ascii-icon-transparent.png', 'digivated-ascii-touch.png', 'digivated-ascii-touch-transparent.png', 'digivated-ascii-art.png']) await save(name, await png(tile, 384));
  await save('digivated-logo.webp', await raster(tile, 384).webp({ quality: 92 }).toBuffer());
  for (const [name, size] of [['digivated-logo.jpg', 256], ['digivated-logo-site.jpg', 1024], ['email/digivated-profile.jpg', 144]]) await save(name, await raster(full, size).jpeg({ quality: 92 }).toBuffer());
  // Pictures without words, for places that still ask for an SVG.
  for (const [name, width, height] of [['digivated-social-card.svg', 1200, 630], ['membership-cover.svg', 1600, 900]]) {
    await save(name, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Digivated"><path fill="${MIST}" d="M0 0H${width}V${height}H0Z"/>${scene(width, height, { climb: .2 })}<g transform="translate(72 72)scale(.8)">${rowBody()}</g></svg>`);
  }
  console.log('icons drawn');
}

/* The scene on every card: a row of Ds, and the one that has lifted off. */
function scene(width, height, { d = 84, gap = 20, at = .8, climb = .34, dark = false } = {}) {
  const step = d + gap, count = Math.ceil(width / step) + 1, hero = Math.round(at * width / step);
  const offset = (width - (count * step - gap)) / 2, k = d / 100;
  const row = Array.from({ length: count }, (_, index) => index === hero ? '' : `<path transform="translate(${offset + index * step} ${height - d * .8})scale(${k})" d="${ROCKET}"/>`).join('');
  const top = height * climb, length = (height * 1.02 - top) / k - 109.6;
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g fill="${dark ? '#2b303a' : '#cdd5e1'}">${row}</g><g transform="translate(${offset + hero * step} ${top})scale(${k})"><path fill="${dark ? PAPER : INK}" d="${ROCKET}"/><path fill="${BLUE}" d="${flame(length)}"/></g></svg>`;
}

const cards = {
  home: ['Launch your product.<br>Climb The Floor.', 'The indie leaderboard. Start free or for $1.'],
  default: ['Launch your product.<br>Climb The Floor.', 'The indie leaderboard. Start free or for $1.'],
  threads: ['Talk shop with indie makers.', 'Ask questions, share progress and get feedback.'],
  thread: ['Join the discussion.', 'Read the thread and add your reply.'],
  projects: ['See what makers are building.', 'Independent products and the people behind them.'],
  news: ['Tech, AI and markets, in short.', 'The stories worth a maker’s time.'],
  launch: ['A product worth a look.', 'See it, upvote it and tell the maker what you think.'],
  creator: ['Meet the maker behind the work.', 'Profiles and products from independent makers.'],
  community: ['Meet the people behind the products.', 'Independent makers, their work and what they need.'],
  pro: ['More room to launch.', 'More products, each live the moment you publish.'],
};
const places = { threads: .87, thread: .87, projects: .8, news: .87, launch: .72, creator: .8, community: .87, pro: .8 };

function cardHtml(key, width, height, font) {
  const [title, sub] = cards[key], unit = Math.min(width / 1200, height / 630);
  return `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:G;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 900}
*{margin:0;box-sizing:border-box}body{position:relative;width:${width}px;height:${height}px;overflow:hidden;background:${MIST};color:${INK};font-family:G;-webkit-font-smoothing:antialiased}
.scene{position:absolute;inset:0}.say{position:absolute;left:${72 * unit}px;top:${64 * unit}px;width:${730 * unit}px}
.say>svg{display:block;height:${40 * unit}px;width:auto}h1{margin-top:${58 * unit}px;font-size:${78 * unit}px;line-height:1.02;letter-spacing:-.05em;font-weight:740;text-wrap:balance}
p{margin-top:${24 * unit}px;font-size:${27 * unit}px;line-height:1.35;color:#4c5564;letter-spacing:-.01em}
</style><div class="scene">${scene(width, height, { d: 84 * unit, gap: 20 * unit, at: places[key] || .8, climb: key === 'thread' || key === 'launch' ? .24 : .17 })}</div>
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
  const png = shot => sharp(shot).png({ compressionLevel: 9, palette: true, quality: 95 }).toBuffer();
  await mkdir(new URL('share/', root), { recursive: true });
  for (const key of ['default', 'threads', 'thread', 'projects', 'news', 'launch', 'creator', 'community']) await save(`share/${key}.png`, await png(await shoot(key, 1200, 630)));
  await save('digivated-social-card-v9.png', await png(await shoot('home', 2400, 1260)));
  // Every earlier card keeps its address and size, for links that were shared before.
  const home = await png(await shoot('home', 1200, 630));
  for (const version of [2, 6, 7]) await save(`digivated-social-card-v${version}.png`, home);
  await save('digivated-social-card-v8.png', await png(await shoot('home', 2400, 1260)));
  const older = await png(await shoot('home', 1200, 628));
  for (const name of ['digivated-social-card-v3.png', 'digivated-social-card-v4.png', 'digivated-og-card.png']) await save(name, older);
  await save('digivated-social-card-v5.png', await png(await shoot('home', 1200, 675)));
  await save('email/digivated-homepage-desktop.png', await png(await shoot('home', 1440, 900)));
  await save('membership-cover.png', await png(await shoot('pro', 1600, 900)));
  await save('digivated-tech-markets-banner.png', await png(Buffer.from(scene(2172, 724, { d: 136, gap: 31, at: .74, climb: .25 }).replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" style="background:${MIST}" `).replace('>', `><path fill="${MIST}" d="M0 0H2172V724H0Z"/>`))));
  await save('membership-thumbnail.png', await raster(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${tileBody({ shape: square })}</svg>`, 1000).png({ palette: true }).toBuffer());
  await browser.close();
  console.log('cards drawn');
}

if (only !== 'cards') await icons();
if (only !== 'icons') await drawCards();
