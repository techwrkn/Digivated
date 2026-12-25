import { test, expect } from '@playwright/test';

const base = 'http://127.0.0.1:4321';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ json: { ready: false, items: [], next: null } }));
});

for (const width of [320, 390, 768, 920, 921, 1023]) {
  test(`site menu fits and keeps its destinations at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(base + '/');
    const trigger = page.locator('.drawer-toggle');
    const menu = page.locator('#explore-navigation');

    await expect(trigger).toHaveAccessibleName('Menu');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(menu).toBeHidden();
    await trigger.click();
    await expect(menu).toBeVisible();
    await expect(menu).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(menu.locator('.nav-tree a')).toHaveText(['Launches','Directory','Categories','News','Threads','Community','Tools','Submit launch','My launches','Saved','Feedback Points','How to launch','Pricing','FAQ','About'], {useInnerText:true});
    const current = menu.getByRole('link', { name: 'Launches', exact: true });
    await expect(current).toHaveAttribute('aria-current','page');
    await expect(current).toHaveCSS('background-color','rgb(245, 245, 246)');
    await expect(menu.getByRole('button', { name: 'Close menu' })).toBeVisible();
    const bounds = (await menu.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(900);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('header supports keyboard navigation and search', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(base + '/community');
  const trigger = page.locator('.drawer-toggle');
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  const menu = page.locator('#explore-navigation');
  await expect(menu.getByRole('link', { name: 'Digivated home', exact: true })).toBeFocused();
  await expect(menu.getByRole('link', { name: 'Community', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');

  await page.keyboard.press('/');
  await expect(page.locator('#discovery-search')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#discovery-search')).toBeHidden();
});

test('the menu opens without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto(base + '/');
    await page.locator('.drawer-toggle').click();
    const menu = page.locator('#explore-navigation');
    await expect(menu.getByRole('link', { name: 'Categories', exact: true })).toHaveAttribute('href', '/categories');
    await expect(menu.getByRole('link', { name: 'Pricing', exact: true })).toHaveAttribute('href', '/pricing');
  } finally {
    await context.close();
  }
});

test('the drawer close button restores focus', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto(base + '/dashboard');
  const trigger = page.locator('.drawer-toggle');
  await trigger.click();
  const menu = page.getByRole('navigation', { name: 'Site menu' });
  await expect(menu.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
  await menu.getByRole('button', { name: 'Close menu' }).click();
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('the phone menu stays inside a short viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 360 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(base + '/');
  await page.locator('.drawer-toggle').click();
  const menu = page.locator('#explore-navigation');
  const bounds = (await menu.boundingBox())!;
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(360);
  await menu.getByRole('link', { name: 'Submit launch', exact: true }).click();
  await expect(page).toHaveURL(/\/launch$/);
});


test('the docked header stays frosted and its menu stays opaque', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 850 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(base + '/');
  const bar = page.locator('.topbar');
  const trigger = page.locator('.drawer-toggle');
  await page.addStyleTag({ content: 'body.platform::before{content:"";position:absolute;inset:0 0 auto;height:100px;z-index:-1;background:repeating-linear-gradient(120deg, #fff 0 5px,#171817 5px 10px)!important}' });
  const glass = await bar.evaluate(el=>getComputedStyle(el,'::before').backdropFilter);
  expect(glass).toBe('saturate(1.6) blur(14px)');
  expect(await bar.evaluate(el=>getComputedStyle(el,'::before').backgroundColor)).toContain('0.88');
  await trigger.click();
  const menu = page.locator('#explore-navigation');
  await expect(menu).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(menu).toHaveCSS('backdrop-filter', 'none');
  await expect(menu.getByRole('link', { name: 'Categories' })).toHaveCSS('color', 'rgb(42, 42, 46)');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});
