import { test, expect } from '@playwright/test';

for (const width of [320, 390, 1440]) for (const theme of ['light', 'dark']) {
  test(`guide step markers have readable numbers and clear headings at ${width}px in ${theme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: theme as 'light' | 'dark', reducedMotion: 'reduce' });
    await page.addInitScript(theme => localStorage.setItem('dg-theme', theme), theme);
    await page.goto('http://127.0.0.1:4321/how-to-launch');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const steps = page.locator('.guide-steps > li');
    await expect(steps).toHaveCount(5);
    const layout = await steps.evaluateAll(items => items.map(item => {
      const marker = getComputedStyle(item, '::before');
      const rect = item.getBoundingClientRect();
      const title = item.querySelector('h3')!.getBoundingClientRect();
      return {
        content: marker.content, increment: getComputedStyle(item).counterIncrement,
        foreground: marker.color, background: marker.backgroundColor,
        markerRight: rect.left + parseFloat(marker.left) + parseFloat(marker.width),
        titleLeft: title.left, titleRight: title.right,
      };
    }));
    for (const step of layout) {
      expect(step.content).toBe('counter(step)');
      expect(step.increment).toBe('step 1');
      expect(step.foreground).not.toBe(step.background);
      expect(step.titleLeft - step.markerRight).toBeGreaterThanOrEqual(12);
      expect(step.titleRight).toBeLessThanOrEqual(width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
