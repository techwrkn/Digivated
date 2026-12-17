import { test, expect } from '@playwright/test';

for (const width of [375, 1440]) test(`Floor listings and legacy overview are separate at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/admin*', async route => {
    const query = new URL(route.request().url()).searchParams;
    const action = query.get('action');
    if (!action) return route.fulfill({ json: { csrf: 'fixture' } });
    if (action === 'overview') return route.fulfill({ json: { metrics: {}, generatedAt: '2026-12-17T00:00:00Z' } });
    expect(action).toBe('wall-listings');
    const queued = query.get('status') === 'queued';
    const items = query.get('search') ? [] : [{
      name: queued ? 'Queued fixture' : 'Orbit', slug: 'orbit', status: queued ? 'queued' : 'active',
      queue_release_date: '2026-12-18', is_paid: !queued, badge_active: !queued, total_points: 45, today_points: 12,
    }];
    return route.fulfill({ json: { items, counts: { queued: 1, active: 1, paused: 0, deleted: 0 }, next: null } });
  });
  await page.goto('http://127.0.0.1:4321/admin');
  await expect(page.getByRole('heading', { name: 'Orbit', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'View listing: Orbit' })).toHaveAttribute('href', '/p/orbit');
  await expect(page.getByText('45 total pts / 12 today')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('#owner-wall-filter').selectOption('queued');
  await expect(page.getByText('Queue date: Dec 18, 2026 UTC', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: /View listing:/ })).toHaveCount(0);
  await page.getByLabel('Listing name').fill('No match');
  await page.getByRole('button', { name: 'Search / Refresh' }).click();
  await expect(page.getByText('No Floor listings match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Legacy launch overview' })).toBeVisible();
  expect(errors).toEqual([]);
});
