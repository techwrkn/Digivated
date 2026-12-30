import { test, expect, type Page } from '@playwright/test';

// The Home Screen guide: shown once on a phone, with an arrow to the browser's own button.
const base = 'http://127.0.0.1:4321';
const safari = (version: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${version} Mobile/15E148 Safari/604.1`;
const pixel = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36';
const phone = { viewport: { width: 440, height: 780 }, hasTouch: true, isMobile: true };
const guide = (page: Page) => page.locator('.home-guide');
async function visit(page: Page, path = '/', consent = true) {
  await page.route('**/api/**', route => route.fulfill({ status: 404, json: {} }));
  if (consent) await page.addInitScript(() => localStorage.setItem('digivated:consent:analytics', 'denied'));
  await page.goto(base + path);
}
/** Where the arrow ends, in page pixels. */
const tip = (page: Page) => page.locator('.home-guide-line').evaluate(node => {
  const path = node as SVGPathElement;
  const point = path.getPointAtLength(path.getTotalLength());
  const box = path.ownerSVGElement!.getBoundingClientRect();
  return { x: point.x + box.left, y: point.y + box.top };
});

for (const [name, version, x] of [['iOS 27', '27.1', 115], ['iOS 26', '26.2', 382], ['iOS 18', '18.6', 220]] as const) {
  test.describe(name, () => {
    test.use({ ...phone, userAgent: safari(version) });
    test('the arrow ends at the button, and it shows once', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await visit(page);
      await expect(guide(page)).toBeVisible();
      await expect(page.locator('.live-dock')).toBeHidden();
      const end = await tip(page);
      expect(Math.abs(end.x - x)).toBeLessThan(1);
      expect(end.y).toBeGreaterThan(765);
      expect(end.y).toBeLessThanOrEqual(780);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
      await page.getByRole('button', { name: 'Close', exact: true }).last().tap();
      await expect(guide(page)).toHaveCount(0);
      await expect(page.locator('.live-dock')).toBeVisible();
      await page.reload();
      await page.waitForTimeout(3000);
      await expect(guide(page)).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  });
}

test.describe('manners', () => {
  test.use({ ...phone, userAgent: safari('27.0') });
  test('it waits for the cookie answer', async ({ page }) => {
    await visit(page, '/', false);
    await expect(page.locator('.dg-consent')).toBeVisible();
    await page.waitForTimeout(3000);
    await expect(guide(page)).toHaveCount(0);
    await page.locator('[data-consent-decline]').tap();
    await expect(guide(page)).toBeVisible();
  });
  test('it stays off the launch form', async ({ page }) => {
    await visit(page, '/submit');
    await page.waitForTimeout(3000);
    await expect(guide(page)).toHaveCount(0);
  });
  test('scrolling on closes it', async ({ page }) => {
    await visit(page);
    await expect(guide(page)).toBeVisible();
    await page.evaluate(() => scrollTo(0, 400));
    await expect(guide(page)).toHaveCount(0);
  });
  test('it stands still under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await visit(page);
    await expect(guide(page)).toBeVisible();
    expect(await guide(page).evaluate(node => node.getAnimations({ subtree: true }).length)).toBe(0);
  });
});

test.describe('Android', () => {
  test.use({ ...phone, userAgent: pixel });
  test('one button opens the browser’s own prompt', async ({ page }) => {
    await visit(page);
    await page.evaluate(() => dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: () => { document.title = 'Prompted'; } })));
    await page.locator('.home-guide-add').tap();
    await expect(page).toHaveTitle('Prompted');
    await expect(guide(page)).toHaveCount(0);
  });
});

test('a computer never sees it', async ({ page }) => {
  await visit(page);
  await page.waitForTimeout(3000);
  await expect(guide(page)).toHaveCount(0);
});
