import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';
import { icon, lockup } from '../src/lib/digi.mjs';

const save = (name, data) => writeFile('public/' + name, data);
const base = 'digivated-indie-product-launch-leaderboard';
const svg = (w,h,body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`;
const png = (source,w) => sharp(Buffer.from(source), {density: Math.max(72,Math.ceil(w*72/Number(source.match(/width="(\d+)"/)[1]))) }).resize(w).png().toBuffer();
const blue = '#2258dc', pale = '#98b7ff';
for (const dark of [false,true]) {
  const color = dark ? pale : blue, ink = dark ? '#f3f5f8' : '#131928';
  const bg = dark ? '#101318' : '#ffffff';
  const id = base + (dark ? '-logo-dark' : '-logo');
  const word = base + (dark ? '-wordmark-white' : '-wordmark');
  const standalone = svg(110,110,icon(color));
  const full = svg(5600,1100,lockup(color, ink));
  await save(id+'.svg',standalone);
  await save(id+'.png',await png(standalone,1024));
  await save(word+'.svg',full);
  await save(word+'-transparent.png',await png(full,2400));
  const plate = svg(7200,3780,`<rect width="7200" height="3780" fill="${bg}"/><g transform="translate(800 1340)">${lockup(color,ink)}</g>`);
  await save(word+'.png',await png(plate,2400));
  if (!dark) {
    const card = await png(plate,1200);
    await save(base+'-social-card.png',card);
    await save(base+'-social-card-large.png',await png(plate,2400));
    await save('digivated-x-card-old-dec30.png',card);
  }
}
const small = svg(110,110,icon(blue));
await save('digivated-tab.svg',svg(110,110,'<style>@media(prefers-color-scheme:dark){path{fill:'+pale+'}}</style>'+icon(blue)));
for (const size of [192,512]) {
  const data = await png(small,size);
  await save(base+'-icon-'+size+'.png',data);
  await save('digivated-icon-'+size+'.png',data);
}
for (const [name,size] of Object.entries({'digivated-daylight-mark':96,'digivated-favicon':64,'digivated-logo':256,'digivated-logo-transparent':512,'digivated-logo-blue':512}))
  await save(name+'.png',await png(small,size));
await save('apple-touch-icon.png',await png(svg(140,140,'<rect width="140" height="140" fill="white"/><g transform="translate(15 15)">'+icon(blue)+'</g>'),180));
const sizes=[16,32,48], header=Buffer.alloc(6+16*sizes.length), frames=[header];
header.writeUInt16LE(1,2);
header.writeUInt16LE(sizes.length,4);
let offset=header.length;
for (const [i,size] of sizes.entries()) {
  const buf=await png(small,size), p=6+16*i;
  header[p]=header[p+1]=size;
  header.writeUInt16LE(1,p+4);
  header.writeUInt16LE(32,p+6);
  header.writeUInt32LE(buf.length,p+8);
  header.writeUInt32LE(offset,p+12);
  frames.push(buf);
  offset+=buf.length;
}
await save('favicon.ico',Buffer.concat(frames));

// Email clients need a raster version of the same still badge.
const { renderFloorBadge } = await import('../server/floor-badges.mjs');
await save('email/badge.png', await png(renderFloorBadge({style:'eyes',still:true}),572));
