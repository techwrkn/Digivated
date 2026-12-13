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
