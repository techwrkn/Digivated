import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import ipaddr from 'ipaddr.js';
import { parse } from 'parse5';

// Resolve each hop ourselves and pin the connection to a public IPv4 answer.
// Never allow arbitrary ports, URL credentials, or platform proxy headers.
const badgeHost = value => new URL(value).hostname.replace(/^www\./, '');

async function htmlPage(target, listingUrl, hops = 0) {
  const url = new URL(target);
  if (badgeHost(url) !== badgeHost(listingUrl) || url.protocol !== 'https:' || url.port || url.username || url.password || hops > 3) return '';
  const answers = await lookup(url.hostname, { all: true, family: 4 });
  if (!answers.length || answers.some(({address}) => ipaddr.parse(address).range() !== 'unicast')) return '';
  const pinned = answers[0];
  return new Promise((resolve, reject) => {
    const req = request(url, {
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': 'Digivated Badge Check', Accept: 'text/html', 'Accept-Encoding': 'identity' },
      lookup(_hostname, options, callback) {
        if (options.all) callback(null, [pinned]);
        else callback(null, pinned.address, pinned.family);
      },
    }, res => {
      res.on('error', reject);
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.destroy();
        if (hops === 3) return resolve('');
        try { return resolve(htmlPage(new URL(res.headers.location, url).href, listingUrl, hops + 1)); }
        catch { return resolve(''); }
      }
      if (res.statusCode !== 200 || !/^text\/html\b/i.test(res.headers['content-type'] || '')) {
        res.destroy();
        return resolve('');
      }
      const chunks = [];
      let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > 1024 * 1024) { resolve(''); res.destroy(); return; }
        chunks.push(chunk);
      });
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });
    req.on('error', reject);
    req.end();
  });
}

// A badge links to the product's Wall page. Badges installed before The Floor
// link to /projects/listing/<legacy id>; those still count for imported listings.
const LEGACY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function hasBadge(html, slug, legacyRef = null) {
  const paths = new Set(['/p/' + slug]);
  if (LEGACY_ID.test(legacyRef || '')) paths.add('/projects/listing/' + legacyRef.toLowerCase());
  const remaining = [parse(html)];
  while (remaining.length) {
    const node = remaining.pop();
    if (node.tagName === 'a') {
      const href = node.attrs.find(attr => attr.name === 'href')?.value;
      try {
        const url = new URL(href);
        if (url.origin === 'https://digivated.com' && !url.username && !url.password &&
            paths.has(url.pathname.replace(/\/$/, '').toLowerCase())) return true;
      } catch { /* A relative link cannot establish the backlink. */ }
    }
    if (node.childNodes) remaining.push(...node.childNodes);
  }
  return false;
}

export async function checkBadge(url, slug, legacyRef, listingUrl) {
  try { return hasBadge(await htmlPage(url, listingUrl), slug, legacyRef); }
  catch { return false; }
}
