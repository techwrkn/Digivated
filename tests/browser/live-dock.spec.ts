import { test, expect, type Page } from '@playwright/test';

// The live dock: the bar at the bottom of every page on a phone, and in the margin of The Floor on a computer.
const base = 'http://127.0.0.1:4321';
const names = ['Fieldnotes', 'Shippy', 'A product with a very long name that cannot fit on one line', 'Tamefile', 'Zipora', 'Arogo'];
const items = (more: (i: number) => object = () => ({})) => names.map((name, i) => ({ name, slug: 'product-' + i, logo_url: null, value: 9 - i, ...more(i) }));
const minutes = (count: number) => new Date(Date.now() + count * 60000).toISOString();
const live = {
  activity: items(i => ({ value: 1, bucket: 'referral_visit', at: minutes(-7 - i * 90) })), today: items().slice(0, 2),
  fresh: items(() => ({ at: minutes(-130) })), fresh_today: 6, upvoted: items(), clicked: items(),
  expiring: items(i => ({ at: minutes(1440 * (i + 2) - 60) })), products: 83, clicks: 1234,
};
const views = [['activity', 'Latest activity'], ['today', 'Today’s ranking'], ['fresh', 'New today'], ['upvoted', 'Most upvoted'], ['clicked', 'Most clicks sent'], ['expiring', 'Points expiring soon']];

async function mock(page: Page, answer: () => object | null = () => live) {
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/wall' && url.searchParams.get('view') === 'live') {
      const json = answer();
      return json ? route.fulfill({ json }) : route.fulfill({ status: 503, json: { error: 'Temporary failure.' } });
    }
    return route.fulfill({ status: 404, json: {} });
  });
}
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const panel = (page: Page) => page.locator('[data-live-panel]');

test.describe('on a phone', () => {
  test.use(phone);

  test('each icon opens its own list, and the tile follows', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await mock(page);
    await page.goto(base + '/');
    await expect(panel(page)).toBeHidden();
    for (const [view, label] of views) {
      const key = page.locator(`[data-live=${view}]`);
      await key.tap();
      await expect(key).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator('[data-live][aria-expanded=true]')).toHaveCount(1);
      await expect(page.locator('[data-live-title]')).toHaveText(label);
      await expect(panel(page).locator('li')).toHaveCount(view === 'today' ? 2 : 6);
      await expect(panel(page).locator('li a').first()).toHaveAttribute('href', '/p/product-0');
      // The raised tile settles under the chosen icon.
      await expect.poll(() => key.evaluate(node => {
        const row = node.parentElement!;
        const tile = new DOMMatrix(getComputedStyle(row, '::before').transform).e + (row.clientWidth / 6) / 2;
        return Math.abs(tile - ((node as HTMLElement).offsetLeft + (node as HTMLElement).offsetWidth / 2));
      })).toBeLessThan(1.5);
    }
    await expect(panel(page).locator('.live-worth').first()).toHaveText('−9in 2 days');
    await expect(panel(page).locator('[data-live-total=clicks]')).toHaveText('1,234');
    expect(errors).toEqual([]);
  });

  test('a finger can slide along the icons, and the tap that ends it does not close the list', async ({ page }) => {
    await mock(page);
    await page.goto(base + '/');
    const at = async (view: string) => { const box = (await page.locator(`[data-live=${view}]`).boundingBox())!; return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
    const touch = await page.context().newCDPSession(page);
    const [from, middle, to] = [await at('activity'), await at('fresh'), await at('clicked')];
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (const point of [middle, to]) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('[data-live-title]')).toHaveText('Most clicks sent');
    await expect(panel(page)).toBeVisible();
    await page.locator('[data-live=clicked]').tap();
    await expect(panel(page)).toBeHidden();
  });

  test('it closes from the icon, the cross, Escape and a tap outside, and hands focus back', async ({ page }) => {
    await mock(page);
    await page.goto(base + '/');
    const key = page.locator('[data-live=upvoted]');
    await key.tap();
    await key.tap();
    await expect(panel(page)).toBeHidden();
    await key.tap();
    await page.getByRole('button', { name: 'Close', exact: true }).tap();
    await expect(panel(page)).toBeHidden();
    await expect(key).toBeFocused();
    await key.press('Enter');
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press('Tab'); // the rest of the icons, never the hidden list first
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(key).toBeFocused();
    await key.tap();
    await page.touchscreen.tap(195, 75);
    await expect(panel(page)).toBeHidden();
    // Closed, its links cannot be reached with the keyboard.
    expect(await panel(page).evaluate(node => (node as HTMLElement).inert)).toBe(true);
  });

  test('it says so when the numbers are away, and tries again', async ({ page }) => {
    let up = false;
    await mock(page, () => up ? live : null);
    await page.goto(base + '/');
    await page.locator('[data-live=fresh]').tap();
    await expect(panel(page)).toContainText('Live numbers are unavailable right now.');
    await expect(page.locator('[data-live-now]')).toBeHidden();
    up = true;
    await panel(page).getByRole('button', { name: 'Try again' }).tap();
    await expect(panel(page).locator('li')).toHaveCount(6);
    await expect(panel(page)).toContainText('6 launched since 00:00 UTC');
  });

  test('empty lists explain themselves and the green light tells the truth', async ({ page }) => {
    await mock(page, () => ({ ...live, activity: [{ ...live.activity[0], at: minutes(-300) }], today: [], expiring: [], fresh_today: 0 }));
    const answered = page.waitForResponse('**/api/wall?view=live');
    await page.goto(base + '/');
    await answered;
    await expect(page.locator('[data-live-now]')).toBeHidden(); // nothing landed in the last hour
    await page.locator('[data-live=today]').tap();
    await expect(panel(page)).toContainText('Nobody has scored today yet.');
    await page.locator('[data-live=expiring]').tap();
    await expect(panel(page)).toContainText('No points run out in the next 30 days.');
    await page.locator('[data-live=fresh]').tap();
    await expect(panel(page)).toContainText('Nothing new yet today.');
  });

  test('launching and every main page stay one tap away', async ({ page }) => {
    await mock(page);
    await page.goto(base + '/news');
    await expect(page.locator('[data-live-dock]').getByRole('link', { name: 'Launch a product' })).toHaveAttribute('href', '/submit');
    await expect(page.locator('[data-live-now]')).toBeVisible();
    await page.getByRole('button', { name: 'Open navigation' }).tap();
    const menu = page.getByRole('navigation', { name: 'Mobile navigation' });
    for (const [name, href] of [['The Floor', '/'], ['Products', '/products'], ['Daily', '/daily'], ['Community', '/community'], ['News', '/news'], ['Directories', '/directories'], ['Pricing', '/pricing']]) {
      await expect(menu.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
    }
  });
});

for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1024, 768]]) {
  test(`the dock and its list fit a ${width} by ${height} screen without motion`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mock(page);
    await page.goto(base + '/');
    for (const [view] of views) {
      await page.locator(`[data-live=${view}]`).click();
      await expect(panel(page).locator('li').first()).toBeVisible();
      const fit = await page.evaluate(() => {
        const list = document.querySelector('[data-live-panel]')!.getBoundingClientRect();
        const tray = document.querySelector('.live-tray')!.getBoundingClientRect();
        const header = document.querySelector('.wall-top')!.getBoundingClientRect();
        return {
          inside: list.left >= 0 && list.right <= innerWidth && tray.left >= 0 && tray.right <= innerWidth && tray.bottom <= innerHeight,
          clear: list.top >= header.bottom && list.bottom <= tray.top,
          names: [...document.querySelectorAll('.live-rows a')].every(row => row.scrollWidth <= row.clientWidth + 1),
          targets: [...document.querySelectorAll('[data-live]')].every(key => key.getBoundingClientRect().width >= 34 && key.getBoundingClientRect().height >= 44),
          still: document.querySelector('[data-live-dock]')!.getAnimations({ subtree: true }).length,
          sideways: document.documentElement.scrollWidth - innerWidth,
        };
      });
      expect(fit).toEqual({ inside: true, clear: true, names: true, targets: true, still: 0, sideways: 0 });
    }
  });
}

test('on a computer it stands clear of the ranking, only where the ranking is', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mock(page);
  for (const path of ['/', '/products', '/daily']) {
    await page.goto(base + path);
    const tray = page.locator('.live-tray');
    await expect(tray).toBeVisible();
    const gap = await page.evaluate(() => {
      const column = Math.max(...[...document.querySelectorAll('.wall-column,.wall-main>section')].filter(node => node.clientWidth < 1000).map(node => node.getBoundingClientRect().right), 0);
      return document.querySelector('.live-tray')!.getBoundingClientRect().left - column;
    });
    expect(gap).toBeGreaterThanOrEqual(0);
  }
  const key = page.locator('[data-live=clicked]');
  await key.hover();
  await expect(key.locator('.live-name')).toHaveCSS('opacity', '1');
  await key.click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toBeInViewport({ ratio: 1 });
  await page.goto(base + '/about');
  await expect(page.locator('[data-live-dock]')).toBeHidden();
});
