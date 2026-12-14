import { expect, test } from '@playwright/test';

const base = 'http://127.0.0.1:4321';
const heroLink = '.dg-home-hero .dg-launch-cta';

for (const width of [320, 390, 1440]) {
  test(`the Launch My Product rocket stays readable and opens /launch at ${width}px`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      isMobile: width < 500,
      hasTouch: width < 500,
      javaScriptEnabled: false,
    });
    const page = await context.newPage();
    await page.goto(base + '/');
    const link = page.locator('.dg-home-hero').getByRole('link', { name: 'Launch My Product', exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveText('Launch My Product');
    await expect(link).toHaveAttribute('href', '/launch');
    await expect(link.locator('.dg-launch-cta-rocket')).toBeVisible();
    await expect(link.locator('svg')).toHaveAttribute('aria-hidden', 'true');
    const box = (await link.boundingBox())!;
    for (const textSize of ['100%', '135%']) {
      const separation = await link.evaluate((node, size) => {
        const label = node.querySelector<HTMLElement>('.dg-launch-cta-label')!;
        label.style.setProperty('font-size', size, 'important');
        const range = document.createRange();
        range.selectNodeContents(label);
        const rightmostInk = Math.max(...Array.from(range.getClientRects(), rect => rect.right));
        return node.querySelector('.dg-launch-cta-bay')!.getBoundingClientRect().left - rightmostInk;
      }, textSize);
      expect(separation).toBeGreaterThanOrEqual(8);
    }
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width < 500) await link.tap();
    else await link.click();
    await expect(page).toHaveURL(base + '/launch');
    await context.close();
  });
}

test('the rocket lifts on hover and keyboard focus, without shifting the button', async ({ page }) => {
  await page.goto(base + '/');
  const link = page.locator(heroLink);
  const rocket = link.locator('svg');
  // Measure hover movement only after the hero has finished sliding into place.
  await page.locator('.dg-home-hero .dg-hero-actions').evaluate(async actions => {
    await document.fonts.ready;
    await Promise.all(actions.getAnimations().map(animation => animation.finished));
  });
  const original = await link.boundingBox();
  expect(await link.evaluate(node => getComputedStyle(node).backgroundImage)).toContain('linear-gradient');
  await expect(link).toHaveCSS('color', 'rgb(255, 255, 255)');
  await link.hover();
  await expect(rocket).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 2, -2)');
  expect(await link.boundingBox()).toEqual(original);
  await page.mouse.move(0, 0);
  await page.keyboard.press('Tab');
  await link.focus();
  await expect(link).toHaveCSS('outline-style', 'solid');
  await expect(rocket).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 2, -2)');
  await expect(link).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(base + '/launch');
});

test('reduced motion and forced colors keep the native link usable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(base + '/');
  const link = page.locator(heroLink);
  const rocket = link.locator('svg');
  await link.hover();
  await expect(rocket).toHaveCSS('transform', 'none');
  expect(await rocket.evaluate(node => Math.max(...getComputedStyle(node).transitionDuration.split(',').map(parseFloat)))).toBeLessThan(.001);
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(link).toBeVisible();
  await expect(link.locator('svg')).toBeHidden();
  await expect(link).toHaveAttribute('href', '/launch');
});
