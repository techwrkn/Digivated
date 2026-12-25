import { parse } from 'parse5';
import { readProjectSite, readPublicImage, siteExtras } from './project-site.mjs';
import { visitorHash, V2Error } from './v2-store.mjs';

const clean = (s, max = 500) => String(s || '').replace(/\s+/g,' ').trim().slice(0,max);
function absolute(value, base) {
  if (!value) return '';
  try {
    const url = new URL(value, base);
    return url.protocol === 'https:' && !url.username && !url.password && url.href.length <= 500 ? url.href : '';
  } catch { return ''; }
}

export function extractProfile(html, url) {
  const tags = new Map();
  const text = new Map();
  const root = parse(html);
  const pending = [root];
  let canonical = '', cta = '';
  while (pending.length) {
    const node = pending.pop();
    const tag = node.tagName;
    if (['script','style','svg','template','noscript'].includes(tag)) continue;
    const attrs = Object.fromEntries((node.attrs || []).map(a => [a.name,a.value]));
    if (tag === 'meta') {
      const key = (attrs.property || attrs.name || '').toLowerCase();
      if (attrs.content && !tags.has(key)) tags.set(key, clean(attrs.content));
    }
    if (tag === 'link' && attrs.rel === 'canonical') canonical = absolute(attrs.href,url);
    if (['title','h1','a','button'].includes(tag) && (!text.has(tag) || !cta)) {
      const nodes = [node];
      let value = '';
      while (nodes.length && value.length < 600) {
        const n = nodes.pop();
        if (n.attrs?.some(a=>a.name==='aria-hidden' && a.value==='true')) continue;
        if (n.nodeName === '#text') value += n.value;
        else if (!['svg','script','style'].includes(n.tagName)) nodes.push(...(n.childNodes || []).slice().reverse());
      }
      value = clean(value);
      if (value && !text.has(tag)) text.set(tag,value);
      if (!cta && !/^try again/i.test(value) && ['a','button'].includes(tag) && /^(try|join|start|get started|download|sign up|create|book|launch|install|request|subscribe|take a spot)\b/i.test(value)) cta = value.slice(0,90);
    }
    for (let i=(node.childNodes?.length || 0)-1;i>=0;i--) pending.push(node.childNodes[i]);
  }
  const title = text.get('title') || '';
  const heading = text.get('h1') || '';
  const description = tags.get('description') || '';
  const ogTitle = tags.get('og:title') || '';
  const ogDescription = tags.get('og:description') || '';
  const image = absolute(tags.get('og:image') || tags.get('twitter:image'),url);
  const host = new URL(url).hostname.replace(/^www\./,'').split('.')[0];
  const brand = tags.get('og:site_name') || tags.get('application-name') || siteExtras(html,url).name;
  const product = clean(brand && brand.length <= 55 ? brand : host,70);
  const pitch = description || ogDescription || heading;
  const people = /\b(?:founders?|developers?|makers?|teams?|businesses|students?|teachers?|designers?|creators?|builders?|startups?|marketers?|agencies|freelancers?|engineers?|writers?|owners?|managers?|professionals?|entrepreneurs?|researchers?|customers?|users?|parents?|companies|artists?|sellers?|recruiters?|musicians?|photographers?|coaches|retailers?|doctors?|consultants?|educators?|shops?|restaurants?)\b/i;
  const audience = [pitch,heading,title,ogDescription].flatMap(line => [...line.matchAll(/\b(?:for|helps?|lets?|enables?)\s+([a-z][a-z &-]{1,58})/gi)])
    .map(match=>match[1].match(new RegExp('^.*?' + people.source,'i'))?.[0])
    .find(value=>value && value.split(' ').length <= 6) || '';
  let benefit = pitch.match(/\b(?:helps?|lets?) [^.!?]{1,60}? (?:to )?((?:build|create|launch|track|manage|save|find|automate|grow|ship|share|discover|design|write|sell|turn|make)\b[^.!?]*)/i)?.[1] ||
    [heading,pitch].find(line => /^(build|create|launch|track|manage|save|find|automate|grow|ship|share|discover|design|write|sell|turn|make)\b/i.test(line))?.split(/[.!?]/)[0] || '';
  if (audience && benefit.toLowerCase().endsWith(' for ' + audience.toLowerCase())) benefit = benefit.slice(0,-audience.length-5);
  if (!benefit) {
    const tagline = title.split(/\s+[|·–—-]\s+/).find(part=>part.length>9 && !part.toLowerCase().includes(product.toLowerCase()));
    benefit = tagline && /^(manage|design|launch|track|save|build|create|sell|find|grow|share|make|plan|automate|edit|organize|generate)\b/i.test(tagline) ? tagline : '';
  }
  return { url, product, title, description, ogTitle, ogDescription, image, heading, cta, canonical,
    ogImage: absolute(tags.get('og:image'),url), card: tags.get('twitter:card') || '',
    audience:clean(audience,100), benefit:clean(benefit,180).replace(/^[A-Z]/,letter=>letter.toLowerCase()) };
}

export async function inspectSite(req,input,redis) {
  const visitor = visitorHash(req);
  if (!visitor) throw new V2Error(503,'Website import is unavailable. Enter your details manually.');
  const key = 'digivated:tools:scan:' + Math.floor(Date.now()/3600000) + ':' + visitor;
  const used = Number(await redis(['INCR',key]));
  if (used === 1) await redis(['EXPIRE',key,7200]);
  if (!Number.isFinite(used) || used > 20) throw new V2Error(429,'Hourly scan limit reached. You can still edit your details manually.');
  let site;
  try {
    const address = new URL(String(input.url));
    if (address.protocol !== 'https:' || address.href.length > 500 || address.username || address.password) throw Error();
    site = await readProjectSite(address.href);
  } catch { throw new V2Error(400,'Couldn’t read that page. Try the final public HTTPS link or enter the details below.'); }
  const profile = extractProfile(site.html,site.url);
  if (profile.image) {
    try {
      const image = await readPublicImage(profile.image,{maxBytes:1024*1024});
      if (/^image\/(jpeg|png|webp|gif)$/.test(image.type)) profile.preview = 'data:' + image.type + ';base64,' + image.data;
    } catch { /* A blocked image should not prevent the rest of the import. */ }
  }
  return profile;
}
