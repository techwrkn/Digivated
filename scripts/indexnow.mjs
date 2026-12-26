// Optional IndexNow ping after a production deploy. The key file in public/
// is public by design. This does not run during the site build, because a
// build is not proof the new pages are live. Run INDEXNOW_PING=1 after the
// deployment is Ready, or pass specific changed paths as arguments.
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
    throw new Error(`IndexNow rejected the submission with status ${response.status}${detail ? `: ${detail}` : ''}`);
  }
  return { status: response.status, count: payload.urlList.length };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  if (process.env.INDEXNOW_PING !== '1') {
    console.info('IndexNow ping skipped. Set INDEXNOW_PING=1 after deployment to notify Bing.');
  } else {
    const paths = process.argv.slice(2).filter(arg => arg.startsWith('/'));
    pingIndexNow(fetch, paths.length ? paths : undefined)
      .then(result => console.info(`IndexNow accepted ${result.count} URLs with status ${result.status}.`))
      .catch(error => {
        console.error(error.message || 'IndexNow ping failed.');
        process.exitCode = 1;
      });
  }
}
