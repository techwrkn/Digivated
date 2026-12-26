import { expect, test } from '@playwright/test';

const base = 'http://127.0.0.1:4321';
const launchButton = '.wall-hero [data-launch-cta]';

for (const width of [320, 390, 1440]) {
  test(`the Launch My Product rocket stays readable and opens /submit at ${width}px`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      isMobile: width < 500,
      hasTouch: width < 500,
      javaScriptEnabled: false,
    });
    const page = await context.newPage();
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    const button = page.locator('.wall-hero').getByRole('button', { name: /Launch My Product/ });
    await expect(button).toBeVisible();
    await expect(button.locator('[data-roll]')).toHaveText('Launch My Product');
    await expect(page.locator('#claim')).toHaveAttribute('action', '/submit');
    await expect(button.locator('.dg-launch-cta-rocket')).toBeVisible();
    await expect(button.locator('svg')).toHaveAttribute('aria-hidden', 'true');
    const box = (await button.boundingBox())!;
    for (const textSize of ['100%', '135%']) {
      const separation = await button.evaluate((node, size) => {
        const label = node.querySelector<HTMLElement>('.wall-cta-label')!;
        label.style.setProperty('font-size', size, 'important');
        const range = document.createRange();
        range.selectNodeContents(label);
        const rightmostInk = Math.max(...Array.from(range.getClientRects(), rect => rect.right));
        return node.querySelector('.launch-bay')!.getBoundingClientRect().left - rightmostInk;
      }, textSize);
      expect(separation).toBeGreaterThanOrEqual(8);
    }
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width < 500) await button.tap();
    else await button.click();
    await expect(page).toHaveURL(/\/submit\/?\?launch=instant/);
    await context.close();
  });
}

test('the rocket lifts on hover and keyboard focus, without shifting the button', async ({ page }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  const button = page.locator(launchButton);
  const rocket = button.locator('svg');
  // Measure hover movement only after the hero has finished sliding into place.
  await page.locator('#claim').evaluate(async actions => {
    await document.fonts.ready;
    await Promise.all(actions.getAnimations().map(animation => animation.finished));
  });
  const original = await button.boundingBox();
  expect(await button.evaluate(node => getComputedStyle(node).backgroundImage)).toContain('linear-gradient');
  await expect(button).toHaveCSS('color', 'rgb(255, 255, 255)');
  await button.hover();
  await expect.poll(() => rocket.evaluate(el => el.getAnimations().some(a => a.playState === 'running'))).toBe(true);
  expect(await button.boundingBox()).toEqual(original);
  await page.mouse.move(0, 0);
  await page.keyboard.press('Tab');
  await button.focus();
  await expect(button).toHaveCSS('outline-style', 'solid');
  await expect.poll(() => rocket.evaluate(el => el.getAnimations().some(a => a.playState === 'running'))).toBe(true);
  await expect(button).toBeFocused();
  const submit = page.waitForRequest(req => new URL(req.url()).pathname === '/submit');
  await page.keyboard.press('Enter');
  expect(new URL((await submit).url()).searchParams.get('launch')).toBe('instant');
});

test('reduced motion and forced colors keep the launch button usable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  const button = page.locator(launchButton);
  const rocket = button.locator('svg');
  await button.hover();
  await expect(rocket).toHaveCSS('transform', 'none');
  expect(await rocket.evaluate(node => Math.max(...getComputedStyle(node).transitionDuration.split(',').map(parseFloat)))).toBeLessThan(.001);
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(button).toBeVisible();
  await expect(button.locator('svg')).toBeHidden();
  await expect(page.locator('#claim')).toHaveAttribute('action', '/submit');
});
