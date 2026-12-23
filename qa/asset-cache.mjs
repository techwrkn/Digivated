// The monitor opens every page in a fresh browser, which used to download the same
// scripts, styles, fonts and logos once per page. Each worker now downloads a file once
// and answers later pages from memory. Pages and live data always come from the site.
// Playwright starts a new worker after a failure, so retries begin with an empty cache.
const STATIC_FILE = /\.(?:css|js|mjs|json|woff2?|png|jpe?g|webp|avif|gif|svg|ico)$/i;

export function reusable(address, origin, method = 'GET') {
  const url = new URL(address);
  if (method !== 'GET' || url.origin !== origin) return false;
  if (url.pathname === '/api/projects') return url.searchParams.has('image');
  if (url.pathname === '/api/creator-profile') return url.searchParams.has('logo');
  return !url.pathname.startsWith('/api/') && STATIC_FILE.test(url.pathname);
}

async function download(route) {
  const response = await route.fetch();
  const headers = { ...response.headers() };
  // The body is already decoded, so its transfer headers no longer describe it.
  delete headers['content-encoding'];
  delete headers['content-length'];
  delete headers['transfer-encoding'];
  return { status: response.status(), headers, body: await response.body() };
}

export async function reuseAssets(context, baseURL, cache) {
  const origin = new URL(baseURL).origin;
  await context.route(url => reusable(url.href, origin), async route => {
    if (route.request().method() !== 'GET') return route.fallback();
    const key = route.request().url();
    let asset;
    try {
      if (!cache.has(key)) cache.set(key, download(route));
      asset = await cache.get(key);
    } catch {
      // A dropped connection must reach the page as a normal request, never as a cached failure.
      cache.delete(key);
      return route.continue().catch(() => {});
    }
    // Broken files are always asked for again.
    if (asset.status !== 200) cache.delete(key);
    await route.fulfill(asset).catch(() => {});
  });
}
