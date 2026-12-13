import { expect, test } from '@playwright/test';

const base = 'http://127.0.0.1:4321';
for (const width of [320, 390, 1440]) {
  test(`light and dark use the same launch and navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
    await page.route('**/api/**', route => route.fulfill({ json: { ready:false, items:[], next:null, views:{}, counts:{} } }));
    await page.goto(base);
    const root = page.locator('html');
    const control = page.getByRole('button', { name: 'Dark mode', exact: true });
    await expect(control).toHaveAttribute('aria-pressed', 'false');
    await expect(root).toHaveCSS('color-scheme', 'light');
    const action = page.getByRole('link', { name:'Launch My Product',exact:true });
    await expect(action).toHaveAttribute('href', '/launch');
    await expect(action).toHaveCSS('background-color', 'rgb(11, 11, 12)');
    await control.focus();
    await page.keyboard.press('Space');
    await expect(control).toHaveAttribute('aria-pressed', 'true');
    await expect(root).toHaveCSS('color-scheme', 'dark');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(21, 21, 26)');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await action.click();
    await expect(page).toHaveURL(base + '/launch');
    await expect(root).toHaveAttribute('data-night', '');
    await expect(page.locator('.launch-start')).toHaveCSS('background-color', 'rgb(29, 29, 36)');
    await page.goto(base + '/login');
    await expect(page.getByLabel('Password', {exact:true})).toHaveCSS('background-color', 'rgb(39, 39, 49)');
    await page.reload();
    await expect(control).toHaveAttribute('aria-pressed', 'true');
    await control.evaluate((button: HTMLButtonElement) => button.click());
    await expect(root).not.toHaveAttribute('data-night', '');
    await expect(root).toHaveCSS('color-scheme','light');
  });
}

test('a nonfunctional control is never shown without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(base);
  await expect(page.locator('[data-color-mode]')).toBeHidden();
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
  await context.close();
});

test('the miniature sky scene switches without moving the footer layout', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(base + '/pricing');
  const control = page.getByRole('button', { name: 'Dark mode', exact: true });
  const scene = control.locator('.dg-mode-sky');
  const orb = scene.locator('.dg-mode-orb');
  const lightBounds = await control.boundingBox();
  expect(lightBounds).toMatchObject({ width: 52, height: 44 });
  await expect(scene).toHaveCSS('width', '50px');
  await expect(orb).toHaveCSS('transform', 'none');
  await expect(scene).toHaveCSS('background-image', /linear-gradient/);
  await expect(orb).toHaveCSS('background-color', 'rgb(255, 218, 100)');
  await expect(orb).toHaveCSS('transition-property', 'none');
  await control.press('Enter');
  await expect(scene.locator('.dg-mode-clouds')).toHaveCSS('opacity', '0');
  await expect(scene.locator('.dg-mode-stars')).toHaveCSS('opacity', '1');
  await expect(scene.locator('.dg-mode-craters')).toHaveCSS('opacity', '1');
  await expect(scene.locator('.dg-mode-craters')).toHaveCSS('background-image', /radial-gradient/);
  expect(await scene.evaluate(node => getComputedStyle(node, '::before').backgroundImage)).toMatch(/linear-gradient/);
  await expect(orb).toHaveCSS('background-color', 'rgb(240, 243, 254)');
  await expect(orb).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 30, 0)');
  const nightBounds = await control.boundingBox();
  expect(nightBounds?.x).toBe(lightBounds?.x);
  expect(nightBounds?.width).toBe(lightBounds?.width);
});

test('site routes use the same persistent theme and miniature switch', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/**', route => route.fulfill({ json: { ready:false, items:[], next:null, views:{}, counts:{} } }));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('theme-initialized')) {
      sessionStorage.setItem('theme-initialized', '1');
      localStorage.setItem('digivated:color-mode', 'dark');
    }
  });
  for (const path of ['/discover','/categories','/category-template','/launch-template','/creator','/dashboard','/news','/news/story','/resources/guides','/tools','/pricing','/about','/privacy','/terms']) {
    await page.goto(base + path, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: 'Dark mode', exact: true }), path).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.dg-mode-stars'), path).toHaveCSS('opacity','1');
    await expect(page.locator('html'), path).toHaveCSS('color-scheme','dark');
  }
});
