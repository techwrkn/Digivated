// Tells Bing and the search engines that share its feed which pages changed. The key file in public/ is public by
// design. This does not run during the site build, because a build is not proof the new pages are live.
// .github/workflows/search-engines.yml runs it once a day with --changed, which reads the live sitemap. By hand, after the
// deployment is Ready: INDEXNOW_PING=1 node scripts/indexnow.mjs, with the changed paths as arguments, or none for all.
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { indexablePublicPagePaths } from '../src/data/public-pages.mjs';
import { resourceGroups } from '../src/data/link-resources.mjs';

const ORIGIN = 'https://digivated.com';
const blockedPath = /^\/(?:admin|api|dashboard|login|account|inbox|checkout|notifications|saved|emails|rankings|invstr)(?:\/|$)|^\/resources\/guides$/;

export function indexNowKey() {
  const names = readdirSync(new URL('../public/', import.meta.url)).filter(name => /^[a-f0-9]{32}\.txt$/.test(name));
  if (names.length !== 1) throw new Error('Expected one IndexNow key file in public/.');
  const key = names[0].slice(0, -4);
  const body = readFileSync(new URL(`../public/${names[0]}`, import.meta.url), 'utf8').trim();
  if (body !== key) throw new Error('IndexNow key file does not match its name.');
  return key;
}

export function indexNowPaths() {
  return [...indexablePublicPagePaths, ...resourceGroups.map(group => `/tools/${group.slug}`)];
}

export function indexNowPayload(key = indexNowKey(), paths = indexNowPaths()) {
  const seen = new Set();
  const urlList = [];
  for (const path of paths) {
    if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) continue;
    let url;
    try { url = new URL(path, ORIGIN); } catch { continue; }
    if (url.origin !== ORIGIN || url.search || url.hash) continue;
    if (blockedPath.test(url.pathname)) continue;
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    urlList.push(url.href);
  }
  return { host: 'digivated.com', key, keyLocation: `${ORIGIN}/${key}.txt`, urlList };
}

/** The pages that the live sitemap dates today or yesterday. Fixed pages have no date there, so name those yourself. */
export async function changedPaths(fetchImpl = fetch, now = new Date()) {
  const since = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
  const paths = [];
  for (const file of ['/sitemap-core.xml', '/sitemap-news.xml']) {
    const response = await fetchImpl(ORIGIN + file, { signal: AbortSignal.timeout(20000) });
    if (response.status !== 200) throw new Error(`${file} answered ${response.status}.`);
    for (const [, loc, date] of (await response.text()).matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([\d-]+)<\/lastmod>/g)) {
      if (date >= since && loc.startsWith(`${ORIGIN}/`)) paths.push(loc.slice(ORIGIN.length).replaceAll('&amp;', '&'));
    }
  }
  return paths;
}

export async function pingIndexNow(fetchImpl = fetch, paths) {
  const payload = indexNowPayload(indexNowKey(), paths);
  if (!payload.urlList.length) throw new Error('IndexNow has no indexable URLs to submit.');
  const response = await fetchImpl('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000),
  });
  if (response.status !== 200 && response.status !== 202) {
    const detail = typeof response.text === 'function' ? (await response.text().catch(() => '')).slice(0, 200) : '';
    throw Object.assign(new Error(`IndexNow rejected the submission with status ${response.status}${detail ? `: ${detail}` : ''}`), { status: response.status });
  }
  return { status: response.status, count: payload.urlList.length };
}

/** Only a refusal needs someone to look: a wrong key or address. A busy or silent service gets the same pages tomorrow. */
export const needsAttention = error => error.status >= 400 && error.status < 500 && error.status !== 429;

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  if (process.env.INDEXNOW_PING !== '1') {
    console.info('IndexNow ping skipped. Set INDEXNOW_PING=1 after deployment to notify Bing.');
  } else {
    const named = process.argv.slice(2).filter(arg => arg.startsWith('/'));
    try {
      const paths = process.argv.includes('--changed') ? [...named, ...await changedPaths()] : named.length ? named : undefined;
      if (paths && !paths.length) console.info('No page changed since yesterday.');
      else {
        const result = await pingIndexNow(fetch, paths);
        console.info(`IndexNow accepted ${result.count} URLs with status ${result.status}.`);
      }
    } catch (error) {
      console.error(error.message || 'IndexNow ping failed.');
      if (needsAttention(error) || !process.argv.includes('--changed')) process.exitCode = 1;
    }
  }
}
