import { test, expect } from '@playwright/test';

for (const width of [375, 1440]) test(`Floor listings and legacy overview are separate at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  let queuedName = 'Queued fixture';
  await page.route('**/api/admin*', async route => {
    const query = new URL(route.request().url()).searchParams;
    const action = query.get('action');
    if (route.request().method() === 'POST') {
      expect(route.request().headers()['x-admin-csrf']).toBe('fixture');
      const body = route.request().postDataJSON();
      expect(body).toEqual({ action: 'wall-queue-save', id: 'queued-id', revision:'fixture-version', patch: { name: 'Edited fixture' } });
      queuedName = body.patch.name;
      return route.fulfill({ json: { record: { name: queuedName } } });
    }
    if (action === 'wall-queue-detail') {
      expect(query.get('id')).toBe('queued-id');
      return route.fulfill({ json: { record: { name: queuedName, tagline: 'A test listing to edit', category_slug:'other', description:'A draft', url:'https://example.com', queue_release_date:'2026-12-18' }, revision:'fixture-version' } });
    }
    if (!action) return route.fulfill({ json: { csrf: 'fixture' } });
    if (action === 'overview') return route.fulfill({ json: { metrics: {}, generatedAt: '2026-12-17T00:00:00Z' } });
    expect(action).toBe('wall-listings');
    const queued = query.get('status') === 'queued';
    const items = query.get('search') ? [] : [{
      id: queued ? 'queued-id' : 'active-id', name: queued ? queuedName : 'Orbit', slug: 'orbit', status: queued ? 'queued' : 'active',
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
  await page.getByRole('button', { name: 'View or edit listing: Queued fixture' }).click();
  const editor = page.getByRole('dialog', { name: 'Queued fixture' });
  await expect(editor.getByLabel('Product name')).toHaveValue('Queued fixture');
  await expect(editor.getByText('https://example.com')).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  expect(await editor.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await editor.getByLabel('Product name').fill('Edited fixture');
  await editor.getByRole('button', { name: 'Save changes' }).click();
  await expect(editor).not.toBeVisible();
  await expect(page.getByRole('heading', { name: 'Edited fixture' })).toBeVisible();
  await expect(page.getByText('Queue date: Dec 18, 2026 UTC', {exact:false})).toBeVisible();
  await page.getByLabel('Listing name').fill('No match');
  await page.getByRole('button', { name: 'Search / Refresh' }).click();
  await expect(page.getByText('No Floor listings match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Legacy launch overview' })).toBeVisible();
  expect(errors).toEqual([]);
});
