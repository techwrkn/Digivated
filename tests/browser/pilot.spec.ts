import { test, expect } from '@playwright/test';

for (const width of [390, 1280]) test('MCP replaces Pilot and launch autofill is available at ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await page.goto('http://127.0.0.1:4321/submit');
  await expect(page.locator('#wall-pilot, [data-helper-open]')).toHaveCount(0);
  await expect(page.locator('a[href="/developers/mcp"]').first()).toHaveText('MCP');
  await expect(page.locator('#submit-url').first()).toBeAttached();
});
