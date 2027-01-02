import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { renderProductPage } from '../../server/wall-page.mjs';

const base = 'http://127.0.0.1:4321';
const template = readFileSync(new URL('../../server/generated/wall-product.html', import.meta.url), 'utf8');
const item = {
  id: '22222222-2222-4222-8222-222222222222', slug: 'fieldnotes', name: 'Fieldnotes',
  url: 'https://fieldnotes.example/', status: 'active', category_slug: 'productivity',
  tagline: 'Take notes in the field. Sync your…',
  description: 'Take notes in the field. Sync your notebook when you get back to the office. ' + 'Use it offline. '.repeat(14),
  price_model: 'free', launched_at: '2026-12-27T00:00:00Z', rank: 3, total_points: 12,
  purchased: 10, earned: 2, subscription: 0, badge: 0, upvotes: 2, outbound_clicks: 6,
};

for (const width of [320, 390, 768, 1280]) {
  test('category search preserves all links after clearing at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await page.goto(base + '/categories/');
    const search = page.getByRole('searchbox', { name: 'Find a category' });
    const rows = page.locator('#category-results a:visible');
    const links = () => rows.evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
    const original = await links();
    expect(original.length).toBeGreaterThan(1);
    await search.fill('  DeSiGn ');
    await expect(rows).toHaveCount(1);
    await expect(rows).toHaveAttribute('href', '/categories/design');
    await search.fill('no-match-found');
    await expect(page.locator('.category-filter [role=status]')).toHaveText('No matches');
    await search.fill('');
    expect(await links()).toEqual(original);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });

  test('product facts, review jump and referral controls at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await page.route('**/api/**', route => route.fulfill({ json: route.request().url().includes('view=product') ? { product: item, reviews: [] } : {} }));
    await page.route(base + '/p/fieldnotes', route => route.fulfill({ contentType: 'text/html', body: renderProductPage(template, item) }));
    const response = await page.goto(base + '/p/fieldnotes');
    expect(await response!.text()).toContain('https://digivated.com/p/fieldnotes');
    await expect(page.locator('[data-product-status]')).toHaveText('Take notes in the field.');
    await expect(page.locator('[data-description]')).toContainText(/^Sync your notebook/);
    await expect(page.locator('[data-listing-facts]')).toContainText('Dec 27, 2026');
    await expect(page.locator('[data-product-links] a')).toHaveAttribute('href', '/api/ref/fieldnotes');
    await page.locator('[data-share-link] summary').click();
    await expect(page.locator('[data-referral]')).toHaveValue(base + '/api/ref/fieldnotes');
    if (width <= 900) await page.locator('[data-launch-points] summary').click();
    await expect(page.locator('[data-performance]')).toContainText('#3');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.locator('[data-jump-reviews]').click();
    await expect(page.locator('#reviews')).toBeInViewport();
    await page.locator('[data-review-form] label').first().click();
    await expect(page.locator('[data-review-form] textarea')).toBeVisible();
  });
}
