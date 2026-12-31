import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import { makeProductsHandler } from '../../server/products-page.mjs';
import { seedMember } from './member-fixture';

const base = 'http://127.0.0.1:4321';
const id = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
const topics = ['ai', 'developer-tools', 'design'];
const listings = Array.from({ length: 53 }, (_, index) => ({
  id: id(index), slug: `fixture-${index}`, name: index === 40 ? 'Quiet Ledger with a name that is far too long for one line on a small phone' : `Fixture ${index}`,
  tagline: 'One clear sentence about what this product does and who it was made for, long enough to need two lines.',
  url: `https://fixture-${index}.example/`, logo_url: '', category_slug: topics[index % 3], total_points: index, badge_active: index % 5 === 0, is_dofollow: index === 1,
  launched_at: new Date(Date.UTC(2026, 11, 20) - index * 86400000).toISOString(), created_at: '2026-01-01T00:00:00Z',
}));
const db = { from: (table: string) => {
  const all = table === 'listings' ? listings : [{ id: 'v1', listing_id: id(52), points: 7 }];
  const query: Record<string, unknown> = { range: async (from: number, to: number) => ({ data: all.slice(from, to + 1), error: null }) };
  for (const step of ['select', 'eq', 'order']) query[step] = () => query;
  return query;
} };

/** The real server code draws the page; only the products behind it are made up. */
async function open(page: Page, path: string, before = async () => {}) {
  const template = await readFile(new URL('../../dist/products/index.html', import.meta.url), 'utf8');
  const categoryDirectoryTemplate = await readFile(new URL('../../dist/categories/index.html', import.meta.url), 'utf8');
  const handler = makeProductsHandler({ template, categoryDirectoryTemplate, db, env: {}, sources: async () => ({ creators: [{ name: 'Ada', path: '/creator/ada' }], wallDays: [{ snapshot_date: '2026-01-01' }] }) });
  await page.route('**/api/**', route => route.fulfill({ status: 404, json: { error: 'Not in this test.' } }));
  await page.route(url => url.origin === base && /^\/(products|categories(?:\/[^/]+)?)\/?$/.test(url.pathname), async route => {
    const url = route.request().url().slice(base.length);
    const headers: Record<string, string> = {};
    const res = { statusCode: 200, body: '', setHeader(key: string, value: string) { headers[key] = value; }, end(body = '') { this.body = body; } };
    await handler({ method: 'GET', url, headers: {} }, res);
    await route.fulfill({ status: res.statusCode, headers, body: res.body });
  });
  await before();
  await page.goto(base + path);
}
const names = (page: Page) => page.locator('.product-card h3 a');

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`the product list fits and reads well at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await open(page, '/categories?sort=newest');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
    await expect(names(page)).toHaveCount(24);
    await expect(page.locator('.product-vote button')).toHaveCount(24);
    const shape = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        columns: getComputedStyle(document.querySelector('.product-grid')!).gridTemplateColumns.split(' ').length,
        small: [...document.querySelectorAll('.product-visit,.product-vote button,.product-sort select')].filter(node => (node as HTMLElement).offsetHeight < 40).length,
        aligned: Math.abs(box('.product-search').left - box('.product-grid').left) < 1 && Math.abs(box('.product-search').right - box('.product-grid').right) < 1,
      };
    });
    expect(shape).toEqual({ overflow: 0, columns: width >= 1100 ? 2 : shape.columns, small: 0, aligned: true });
    if (width < 700) expect(shape.columns).toBe(1);
    expect(errors).toEqual([]);
  });
}

test('search, categories and orders work together, keep their address and survive Back', async ({ page }) => {
  await open(page, '/categories?sort=newest');
  const field = page.getByRole('searchbox', { name: 'Search products' });
  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
  await field.pressSequentially('ledger');
  await expect(names(page)).toHaveCount(1);
  await expect(names(page)).toContainText('Quiet Ledger');
  await expect(page).toHaveURL(base + '/categories?q=ledger');
  await expect(field).toBeFocused();
  await expect(page.locator('[data-product-count]')).toHaveText('1 result for “ledger”');
  await expect(page.locator('[data-product-sort]')).toHaveValue('match');
  await expect(page.getByRole('combobox', { name: 'Product category' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Clear', exact: true }).click();
  await expect(names(page)).toHaveCount(24);
  await expect(field).toHaveValue('');
  await expect(page).toHaveURL(base + '/categories?sort=newest');

  await breadcrumb.getByRole('link', { name: 'Categories' }).click();
  await expect(page).toHaveURL(base + '/categories');
  await page.getByRole('list', { name: 'Product categories' }).getByRole('link', { name: /Design/ }).click();
  await expect(page).toHaveURL(base + '/categories/design');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Design');
  await expect(page).toHaveTitle('Design products launched by indie makers | Digivated');
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://digivated.com/categories/design');
  await expect(breadcrumb.locator('[aria-current]')).toHaveText('Design');
  await expect(names(page)).toHaveCount(17);

  await page.locator('[data-product-sort]').selectOption('points');
  await expect(names(page).first()).toHaveText('Fixture 50');
  await expect(page).toHaveURL(base + '/categories/design?sort=points');
  await expect(page.locator('.product-card').first()).toContainText('50 points');

  await page.goBack();
  await expect(names(page).first()).toHaveText('Fixture 2');
  await expect(page.locator('[data-product-sort]')).toHaveValue('newest');
  await page.goBack();
  await expect(page).toHaveURL(base + '/categories');
  await page.goBack();
  await expect(page).toHaveURL(base + '/categories?sort=newest');
  await expect(names(page)).toHaveCount(24);
  await expect(page.getByRole('heading', { name: 'Good to know' })).toBeVisible();
});

test('nothing found offers a way back', async ({ page }) => {
  await open(page, '/categories/design?q=fixture+1');
  await expect(names(page).first()).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search products' }).fill('ledger');
  await expect(page.getByRole('heading', { name: 'Nothing here matches “ledger”' })).toBeVisible();
  await page.getByRole('link', { name: 'search every category' }).click();
  await expect(names(page)).toHaveCount(1);
});

test('Show more adds the next products until all are shown', async ({ page }) => {
  await open(page, '/categories?sort=newest');
  await page.getByRole('link', { name: 'Show more products' }).click();
  await expect(names(page)).toHaveCount(48);
  await expect(page.locator('.product-more p')).toHaveText('Showing 48 of 53');
  const more = page.getByRole('link', { name: 'Show more products' });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(names(page)).toHaveCount(53);
  await expect(names(page).nth(48)).toBeFocused();
  await expect(more).toHaveCount(0);
  await expect(page).toHaveURL(base + '/categories?sort=newest');
  expect(new Set(await names(page).allTextContents()).size).toBe(53);
  await page.getByRole('link', { name: 'Page 2', exact: true }).click();
  await expect(names(page)).toHaveCount(24);
  await expect(names(page).first()).toHaveText('Fixture 24');
  await expect(page).toHaveURL(base + '/categories?page=2');
  await expect(page.locator('.product-more p')).toHaveText('Showing 25 to 48 of 53');
  await expect(page.locator('.product-bar')).toBeInViewport();
});

test('a visitor sees where each link goes, and a guest upvote asks them to sign in and come back', async ({ page }) => {
  await open(page, '/categories?sort=newest');
  await page.route('**/api/wall?view=upvote', route => route.fulfill({ status: 401, json: { error: 'Sign in to upvote.' } }));
  const cards = page.locator('.product-card');
  await expect(cards.nth(0).getByRole('link', { name: 'Visit Fixture 0' })).toHaveAttribute('href', '/api/ref/fixture-0');
  await expect(cards.nth(1).getByRole('link', { name: 'Visit Fixture 1' })).toHaveAttribute('href', 'https://fixture-1.example/');
  await cards.nth(0).locator('.product-vote button').click();
  await expect(cards.nth(0).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login?next=/categories');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test('a member sees what they upvoted, and their own product cannot be', async ({ page }) => {
  let sent = '';
  await open(page, '/categories?sort=newest', async () => {
    await seedMember(page);
    await page.route('**/api/wall?view=account', route => route.fulfill({ json: { wallet: 0, listings: [] } }));
    await page.route('**/api/wall?view=votes*', route => { sent = new URL(route.request().url()).searchParams.get('ids') || ''; return route.fulfill({ json: { upvoted: [id(2)], owned: [id(3)] } }); });
  });
  await expect(page.locator(`[data-upvote="${id(2)}"] button`)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator(`[data-upvote="${id(3)}"] .is-own`)).toBeVisible();
  expect(sent.split(',')).toHaveLength(24);
});

test('without scripts every filter, search and page is still a plain link or form', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await open(page, '/categories?sort=newest');
  await page.getByRole('link', { name: 'Show more products' }).click();
  await expect(page).toHaveURL(base + '/categories?page=2');
  await expect(names(page).first()).toHaveText('Fixture 24');
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Categories' }).click();
  await page.getByRole('list', { name: 'Product categories' }).getByRole('link', { name: /^AI tools/ }).click();
  await expect(page).toHaveURL(base + '/categories/ai-tools');
  await page.getByRole('searchbox').fill('ledger');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/categories\/ai-tools\?q=ledger/);
  await expect(page.getByRole('heading', { name: /Nothing here matches/ })).toBeVisible();
  await context.close();
});

test('Categories is in the menu on a phone and on a computer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/categories?sort=newest');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  const menu = page.getByRole('navigation', { name: 'Mobile navigation' });
  await expect(menu.getByRole('link', { name: 'Categories', exact: true })).toHaveAttribute('href', '/categories');
  await expect(menu.getByRole('link', { name: 'Categories', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();
  await expect(page.locator('.wall-nav, .wall-side, header').getByRole('link', { name: 'Categories', exact: true }).first()).toBeVisible();
});

test('product sorting uses one native picker on touch screens', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await open(page, '/categories?sort=newest');
    const sort = page.getByRole('combobox', { name: 'Sort by' });
    await sort.tap();
    await expect(page.locator('.pick')).toHaveCount(0);
    await expect(sort).not.toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await sort.selectOption('points');
    await expect(page).toHaveURL(base + '/categories?sort=points');
    await expect(names(page).first()).toHaveText('Fixture 52');
  } finally {
    await context.close();
  }
});
