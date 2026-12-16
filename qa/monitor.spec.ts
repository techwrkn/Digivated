import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

// Read-only public checks. Do not submit forms, cast votes, verify purchases, or
// call authenticated endpoints from the monitor.
const routes = [
  '/', '/discover', '/creators', '/news', '/resources', '/resources/guides',
  '/membership', '/submit-project', '/about', '/privacy', '/terms',
  '/login', '/account', '/creator', '/notifications', '/emails', '/admin',
];
const viewports = [{ name: 'mobile', width: 390, height: 900 }, { name: 'desktop', width: 1440, height: 900 }];
const dynamic = new Map([
  ['/discover', 'main a[href^="/projects/"]'],
  ['/news', '[data-news-feed] > *'],
  // /creators now serves the Threads page: a thread, or the empty state's "Start the first one" link.
  ['/creators', '[data-thread-list] > *, [data-forum-status] a[href^="/threads/new"], [data-forum-empty] a[href^="/threads/new"]'],
]);

async function ready(page: Page, route: string) {
  const started = Date.now();
  const response = await page.goto(route, { waitUntil: 'domcontentloaded', timeout: 15000 });
  const expectedStatus = route === '/creator' ? 404 : 200;
  expect(response?.status(), `${route} must return ${expectedStatus}`).toBe(expectedStatus);
  if (route === '/creator') expect(response?.headers()['x-robots-tag']).toContain('noindex');
  expect(new URL(page.url()).hostname, `${route} must not become a Vercel login page`)
    .toBe(new URL(test.info().project.use.baseURL as string).hostname);
  await expect(page.locator('main').first()).toBeVisible({ timeout: 4000 });
  await expect(page.locator('h1').first()).toBeVisible({ timeout: 4000 });
  const selector = dynamic.get(route);
  if (selector) await expect(page.locator(selector).first(), `${route} must load its public content`).toBeVisible({ timeout: 8000 });
  return Date.now() - started;
}

for (const viewport of viewports) {
  test.describe(viewport.name, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });
    for (const route of routes) {
      const name = route === '/' ? 'home' : route.slice(1).replaceAll('/', '_');
      test(`${name} renders without regressions`, async ({ page }) => {
        const errors: string[] = [];
        const assets: string[] = [];
        page.on('pageerror', error => errors.push(`${error.name}: ${error.message}`));
        page.on('response', response => {
          const url = new URL(response.url());
          if (url.origin === new URL(page.url()).origin && response.status() >= 400 &&
              /\.(?:css|js|png|jpe?g|webp|svg|woff2?)(?:\?|$)/i.test(url.pathname)) {
            assets.push(`${response.status()} ${url.pathname}`);
          }
        });
        const usableMs = await ready(page, route);
        expect(usableMs, `${route} should be usable within four seconds`).toBeLessThanOrEqual(4000);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2),
          `${route} must not scroll sideways`).toBe(true);
        expect(errors, `${route} browser errors`).toEqual([]);
        expect(assets, `${route} missing site assets`).toEqual([]);
        const brokenImages = await page.locator('img').evaluateAll(images => images
          .filter(image => {
            const box = image.getBoundingClientRect();
            return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight &&
              image instanceof HTMLImageElement && image.complete && image.naturalWidth === 0;
          }).map(image => image.getAttribute('src')));
        expect(brokenImages, `${route} visible images must load`).toEqual([]);
        const capturePath = test.info().outputPath(`${name}-${viewport.name}.png`);
        const screenshot = await page.screenshot({ path: capturePath, animations: 'disabled',
          mask: [page.locator('time[role="timer"], [data-site-visits], [data-news-checked]')],
          maskColor: '#111111' });
        await test.info().attach(`${name}-${viewport.name}`, { path: capturePath, contentType: 'image/png' });
        // The committed baseline is production. A preview of a branch that changes the design always
        // differs from it, so previews keep every functional check and skip only this comparison.
        const isProduction = new URL(test.info().project.use.baseURL as string).hostname === 'digivated.com';
        if (isProduction) expect(screenshot).toMatchSnapshot({ name: `${name}-${viewport.name}.png`, maxDiffPixelRatio: 0.22 });
      });
    }
    test('public navigation and search controls work', async ({ page }) => {
      await ready(page, '/');
      // The Wall: the claim form, the live board and the main sections are reachable.
      await expect(page.locator('#claim')).toBeVisible();
      const product = page.locator('.wall-row h3 a[href^="/p/"]').first();
      await expect(product, 'The Wall must load live listings').toBeVisible({ timeout: 8000 });
      for (const href of ['/daily', '/threads', '/news', '/tools']) await expect(page.locator(`a[href="${href}"]`).first()).toBeAttached();
      await page.goto((await product.getAttribute('href'))!);
      await expect(page.locator('h1').first()).toBeVisible();
      await page.goto('/discover');
      await expect(page.locator('main a[href^="/projects/"]').first()).toBeVisible({ timeout: 8000 });
      await page.goto('/news');
      await expect(page.locator('[data-news-feed] > *').first()).toBeVisible({ timeout: 8000 });
      await page.locator('[data-news-category="markets"]').click();
      await expect(page.locator('[data-news-category="markets"]')).toHaveAttribute('aria-pressed', 'true');
      await page.goto('/pricing');
      await expect(page.locator('h1').first()).toContainText('Pricing');
      await page.goto('/submit');
      await expect(page.locator('input[name="url"], input[type="url"]').first()).toBeVisible();
    });
  });
}

test('all public sitemap pages respond without redirecting to an error', async () => {
  test.setTimeout(180000);
  const base = process.env.QA_BASE_URL || 'https://digivated.com';
  test.skip(new URL(base).hostname !== 'digivated.com', 'Sitemap canonical URLs belong to production');
  const read = async (url: string | URL) => {
    const response = await fetch(url, { headers: { 'User-Agent': 'Digivated-monitor-bot' }, signal: AbortSignal.timeout(12000) });
    expect(response.status, `${url} must return 200`).toBe(200);
    return response.text();
  };
  const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  // /sitemap.xml is an index of smaller sitemaps (core pages, news). Check every page they list.
  const root = await read(new URL('/sitemap.xml', base));
  const urls = /<sitemapindex\b/.test(root)
    ? (await Promise.all(locs(root).map(async child => locs(await read(child))))).flat()
    : locs(root);
  expect(urls.length).toBeGreaterThan(20);
  const failures: string[] = [];
  for (let i = 0; i < urls.length; i += 5) {
    await Promise.all(urls.slice(i, i + 5).map(async url => {
      try {
        const result = await fetch(url, {
          headers: { 'User-Agent': 'Digivated-monitor-bot' }, signal: AbortSignal.timeout(12000),
        });
        if (result.status !== 200 || new URL(result.url).hostname !== 'digivated.com')
          failures.push(`${result.status} ${url} -> ${result.url}`);
        // Text files such as llms.txt are listed too; only HTML pages carry a canonical link.
        if (result.status === 200 && /text\/html/i.test(result.headers.get('content-type') || '')) {
          const html = await result.text();
          const canonical = html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"[^>]*>/i)?.[1];
          if (canonical !== url) failures.push(`Canonical mismatch: ${url} -> ${canonical}`);
          if (/<meta\b[^>]*name="robots"[^>]*content="[^"]*noindex/i.test(html)) failures.push(`Sitemap URL is noindex: ${url}`);
        }
      } catch (error) { failures.push(`${url}: ${String(error)}`); }
    }));
  }
  expect(failures).toEqual([]);
});

// Pages that regressed once without a screenshot baseline: keep their content visible on a phone.
test.describe('phone content guards', () => {
  test.use({ viewport: { width: 390, height: 900 } });
  test('tools link every resource category and the full directory', async ({ page }) => {
    await page.goto('/tools', { waitUntil: 'domcontentloaded', timeout: 15000 });
    expect(await page.locator('.wall-tool-categories a[href^="/tools/"]').count(), '/tools must link its categories').toBeGreaterThan(20);
    await page.goto('/tool-directory', { waitUntil: 'domcontentloaded', timeout: 15000 });
    expect(await page.locator('[data-link-item]').count(), '/tool-directory must list its tools').toBeGreaterThan(100);
    await expect(page.locator('.rl-card').first()).toBeVisible({ timeout: 8000 });
  });
  test('category names and related products stay on readable lines', async ({ page }) => {
    // A piece of text squeezed into a narrow column wraps onto several short lines ("Zipor" / "a").
    // Short names that fit on one line, and longer text that wraps across a wide line, are fine.
    const narrow = (selector: string) => page.locator(selector).evaluateAll(nodes => nodes
      .filter(node => {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        for (let text = walker.nextNode(); text; text = walker.nextNode()) {
          if (!(text.textContent || '').trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(text);
          const rects = [...range.getClientRects()].filter(rect => rect.width > 0);
          const lines = new Set(rects.map(rect => Math.round(rect.top))).size;
          if (lines > 1 && Math.max(...rects.map(rect => rect.width)) < 100) return true;
        }
        return false;
      })
      .map(node => (node.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)));
    await page.goto('/categories', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await expect(page.locator('#category-list a').first()).toBeVisible({ timeout: 8000 });
    expect(await narrow('#category-list a'), 'category names must not wrap into a narrow column').toEqual([]);
    await page.goto('/discover', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await expect(page.locator('main a[href^="/projects/"]').first()).toBeVisible({ timeout: 8000 });
    const listing = await page.locator('main a[href^="/projects/"]').first().getAttribute('href');
    await page.goto(listing!, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await expect(page.locator('h1').first()).toBeVisible();
    expect(await narrow('.launch-related-list a'), 'related product names must not wrap into a narrow column').toEqual([]);
    const related = await page.locator('.launch-related-list a').count();
    if (related) expect(await page.locator('.launch-related-list a .launch-related-art').count(), 'each related product has its thumbnail').toBe(related);
  });
});
