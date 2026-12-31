import { launchSummary } from '../src/lib/launch-summary.mjs';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { INK, BLUE } from '../src/lib/brand.mjs';
import { lockup } from '../src/lib/digi.mjs';

const fontfile = fileURLToPath(new URL('./inter-latin-variable.ttf', import.meta.url));
const svg = (w,h,body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`);
const muted = '#565e69';
const pilots = [571,527,563,515,550].map((y,i) => {
  const x = 611 + i*116;
  return `<g transform="translate(${x} ${y})">
    <rect x="-53" width="106" height="172" rx="53" fill="${i===3 ? INK : '#c3cfdd'}"/>
    <circle cy="40" r="16" fill="white"/><circle cx="${i<2?6:-6}" cy="34" r="7"/>
  </g>`;
}).join('');
const backdrop = svg(1200,630,`
  <rect width="1200" height="630" fill="#edf0f5"/>
  <g transform="translate(556 50) scale(.04)">${lockup('#2258dc', INK)}</g>
  <rect x="556" y="398" width="464" height="72" rx="36" fill="${INK}"/>
  <path d="M604 448v-28m-13 13 13-13 13 13" stroke="white" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  ${pilots}`);
const outline = 'M26 1H378Q403 1 403 26V304a22 22 0 0 0 0 44V498Q403 523 378 523H26Q1 523 1 498V348a22 22 0 0 0 0-44V26Q1 1 26 1Z';
const ticket = svg(404,524,`
  <path d="${outline}" fill="white" stroke="#c7cdd6" stroke-width="2"/>
  <path d="M30 342H374" stroke="#b4b9c1" stroke-width="2" stroke-dasharray="9 9"/>
  <circle cx="299" cy="44" r="8" fill="${BLUE}"/>
  <path d="M35 32h18v8a9 9 0 0 1-18 0zM35 35h-6q0 11 8 11m16-11h6q0 11-8 11m-7 4v7m-7 0h14" fill="none" stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`);
const transparent = {r:0,g:0,b:0,alpha:0};

async function typeset(value, size, width, height, color, weight) {
  const clean = value.replace(/[\u0000-\u001f]/g, ' ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  for (;;) {
    const text = `<span foreground="${color}" weight="${weight}" letter_spacing="-${Math.round(size * 32)}">${clean}</span>`;
    const image = sharp({text:{text, fontfile, font:'Inter '+size, rgba:true, width, wrap:'word-char'}});
    const {data,info} = await image.png().toBuffer({resolveWithObject:true});
    if (info.height <= height && info.width <= width) return {input:data, ...info};
    if (size <= 22) return {input:await sharp(data).resize(width,height,{fit:'inside'}).png().toBuffer(),height,width};
    size = Math.max(22,Math.floor(size * .9));
  }
}

async function logoImage(source, storage) {
  const url = new URL(source,'https://digivated.com');
  const local = url.origin==='https://digivated.com' && ((url.pathname==='/api/projects' && url.searchParams.has('image')) || url.pathname.startsWith('/media/project-logos/'));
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

async function label(text, size, width, height, x, y, weight=700, color=INK, centered=false) {
  const line = await typeset(text,size,width,height,color,weight);
  return {input:line.input,left:Math.round(centered ? x-line.width/2 : x),top:Math.round(y-line.height/2)};
}

async function makeTicket(product,storage) {
  const ranked = Number(product.rank)>0 && product.total_points!=null;
  const layers = [
    label(ranked?'The Floor':'Launch',24,206,30,72,44),
    label('Live',23,70,28,317,44),
    logoImage(product.logo_url,storage)
      .then(input=>({input,left:70,top:70}))
      .catch(()=>label(Array.from(product.name.trim())[0] || 'D',150,242,200,202,200,800,BLUE,true))
  ];
  if (ranked) {
    layers.push({input:svg(2,92,'<rect width="2" height="92" fill="#dce0e5"/>'),left:201,top:384});
    for (const [x,value,name] of [[102,'#'+product.rank,'Rank'],[302,Number(product.total_points).toLocaleString('en-US'),'Points']]) {
      layers.push(label(value,70,168,72,x,409,800,INK,true),label(name,26,164,32,x,468,500,muted,true));
    }
  } else {
    layers.push(label('digivated.com',32,340,55,202,433,700,muted,true));
  }
  const flat = await sharp(ticket).composite(await Promise.all(layers)).png().toBuffer();
  return sharp(flat).rotate(-4,{background:transparent}).png().toBuffer();
}

export async function launchCard(product, storage) {
  const [paper,title,description,cta] = await Promise.all([
    makeTicket(product,storage),
    typeset(product.name.trim(),102,585,133,INK,800),
    typeset(launchSummary(product)||'Discover this project on Digivated',46,575,124,muted,500),
    label('Upvote on Digivated',33,355,42,645,434,700,'#ffffff')
  ]);
  const shade = await sharp(svg(510,630,`<path transform="translate(276 332) rotate(-4) translate(-202 -262)" d="${outline}" fill="#132137" opacity=".23"/>`)).blur(14).png().toBuffer();
  const top = Math.round(241-(title.height+description.height+26)/2);
  return sharp(backdrop).composite([
    {input:shade,left:0,top:0},
    {input:paper,left:57,top:40},
    {input:title.input,left:556,top},
    {input:description.input,left:556,top:top+title.height+26},cta
  ]).png().toBuffer();
}
