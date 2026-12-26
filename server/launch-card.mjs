import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { ROCKET, BLUE, FLAME } from '../src/lib/brand.mjs';

const fontfile = fileURLToPath(new URL('../public/fonts/inter-latin-variable.woff2', import.meta.url));
const poster = Buffer.from(`<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
  <rect width="1200" height="630" fill="#0a0b0d"/>
  <path fill="${BLUE}" d="M828 630 Q980 604 980 350 Q980 604 1132 630Z"/>
  <path stroke="#31353c" d="M72 466H698"/>
  <g transform="translate(72 511) scale(.33)">
    <path fill="white" fill-rule="evenodd" d="${ROCKET}"/>
    <path fill="${BLUE}" d="${FLAME}"/>
  </g>
</svg>`);

async function typeset(value, size, width, height, color, weight) {
  const clean = value.replace(/[\u0000-\u001f]/g, ' ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  for (;;) {
    const text = `<span foreground="${color}" weight="${weight}" letter_spacing="-${Math.round(size * 32)}">${clean}</span>`;
    const image = sharp({text:{text, fontfile, font:'Inter '+size, rgba:true, width, wrap:'word-char'}});
    const {data,info} = await image.png().toBuffer({resolveWithObject:true});
    if (info.height <= height && info.width <= width) return {input:data, height:info.height};
    if (size <= 22) return {input:await sharp(data).resize(width,height,{fit:'inside'}).png().toBuffer(),height};
    size = Math.max(22,Math.floor(size * .9));
  }
}

async function logoImage(source, storage) {
  const url = new URL(source,'https://digivated.com');
  const local = url.origin==='https://digivated.com' && url.pathname==='/api/projects' && url.searchParams.has('image');
  if (!local && !(url.origin===storage && url.pathname.startsWith('/storage/v1/object/public/wall-logos/'))) throw Error('Unsupported logo');
  const response = await fetch(url,{redirect:'error',signal:AbortSignal.timeout(4500)});
  if (!response.ok) throw Error('Logo unavailable');
  const bytes = Buffer.from(await response.arrayBuffer());
  const mask = Buffer.from('<svg width="264" height="264"><rect width="264" height="264" rx="62" fill="white"/></svg>');
  const sourceImage = sharp(bytes,{limitInputPixels:25000000});
  const {width,height} = await sourceImage.metadata();
  const padding = width === height ? 0 : 14;
  const size = 264 - 2 * padding;
  return sourceImage.rotate().resize(size,size,{fit:'contain',background:'#ffffff'})
    .extend({top:padding,bottom:padding,left:padding,right:padding,background:'#ffffff'})
    .flatten({background:'#ffffff'}).ensureAlpha().composite([{input:mask,blend:'dest-in'}]).png().toBuffer();
}

export async function launchCard(product, storage) {
  const summary = (product.tagline || product.description || 'Discover this project on Digivated').trim().replace(/\s+/g,' ');
  const brief = summary.length>106 ? summary.slice(0,105).replace(/\s+\S*$/,'')+'…' : summary;
  const [logo,title,description,signature] = await Promise.all([
    logoImage(product.logo_url,storage),
    typeset(product.name.trim(),108,690,194,'#ffffff',800),
    typeset(brief,42,680,150,'#c5cbd5',500),
    typeset('Live on Digivated',30,400,42,'#ffffff',650)
  ]);
  const top = Math.round(235-(title.height+description.height+36)/2);
  return sharp(poster).composite([
    {input:logo,left:848,top:136},
    {input:title.input,left:72,top},
    {input:description.input,left:72,top:top+title.height+36},
    {input:signature.input,left:122,top:517}
  ]).png().toBuffer();
}
