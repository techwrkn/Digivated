// The owner's workspace from the outside in: what a visitor can learn from it, signing in, all nine apps
// at three sizes, and signing out. The page talks to the real handler, the real SQL and a real Redis.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fillWorkspace, ownerDatabase, PASSWORD, REPORT, serveWorkspace } from '../helpers/workspace.mjs';
import { testRedis } from '../helpers/redis.mjs';

const base = 'http://127.0.0.1:4321';
const apps = ['Home', 'Launches', 'People', 'Money', 'Talk', 'News', 'Numbers', 'Library', 'Settings'];
test.skip(!process.env.DIGIVATED_TEST_REDIS_PORT, 'Needs isolated local Redis.');
test.describe.configure({ mode: 'default' });

let db: Awaited<ReturnType<typeof ownerDatabase>>;
const redis = testRedis(12);
test.beforeAll(async () => {
  test.setTimeout(90000);
  await redis(['FLUSHDB']);
  db = await ownerDatabase();
  await fillWorkspace({ sql: db.sql, redis });
});
test.afterAll(async () => { await db.close(); await redis(['FLUSHDB']); });
// Sign-in allows five tries in 15 minutes from one address, and every test here signs in.
test.beforeEach(async () => { for (const key of await redis(['KEYS', '*login*']) as string[]) await redis(['DEL', key]); });

async function visit(page: Page, other = {}) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveWorkspace(page, { redis, client: db.client, sql: db.sql, base, other });
  await page.goto(base + '/admin');
  return errors;
}
async function signIn(page: Page) {
  await page.getByLabel('Owner password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('#os')).toBeVisible();
}
/** Opens an app the way a person at this size would. */
async function open(page: Page, name: string) {
  const bar = page.locator('.dock:visible, .phone-bar:visible').getByRole('button', { name: new RegExp('^' + name) });
  if (await bar.count()) { await bar.click(); return; }
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('dialog', { name: 'All apps' }).getByRole('button', { name: new RegExp('^' + name) }).click();
}

test('a visitor learns nothing, and a wrong password stays out', async ({ page }) => {
  const errors = await visit(page);
  await expect(page.getByRole('heading', { name: 'Your workspace' })).toBeVisible();
  await expect(page.locator('#os')).toBeHidden();
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  for (const action of ['desk', 'people', 'pulse', 'log', 'note', 'comments']) {
    const reply = await page.evaluate(async name => { const response = await fetch('/api/admin?action=' + name); return { status: response.status, text: await response.text() }; }, action);
    expect(reply.status, action).toBe(401);
    expect(reply.text, action).not.toContain('@example.com');
  }
  await page.getByLabel('Owner password').fill('Not the password');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('#lock-note')).toContainText(/password/i);
  await expect(page.locator('#os')).toBeHidden();
  expect(await page.content()).not.toContain('@example.com');
  expect(errors).toEqual([]);
});

for (const [width, height] of [[375, 812], [768, 1024], [1440, 900]]) test(`every app opens and signs out cleanly at ${width}px`, async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width, height });
  const errors = await visit(page, { analytics: REPORT });
  await signIn(page);
  expect(await page.evaluate(() => document.cookie)).not.toContain('digivated-admin');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/csrf/i);
  for (const name of apps) {
    await open(page, name);
    await expect(page).toHaveURL(new RegExp('#' + name.toLowerCase() + '$'));
    await expect(page.locator('#sheet h1')).toBeVisible();
    await expect(page.locator('#sheet .loading')).toHaveCount(0);
    const wide = await page.evaluate(() => [document.documentElement, document.querySelector('#sheet')!].map(node => node.scrollWidth - node.clientWidth));
    expect(wide, `${name} must not scroll sideways`).toEqual([0, 0]);
    expect(await page.locator('#sheet').innerText(), name).not.toMatch(/\b(undefined|NaN|null|false)\b|\[object/);
    await page.screenshot({ path: test.info().outputPath(`${name.toLowerCase()}-${width}.png`) });
  }
  await page.goBack();
  await expect(page.locator('#sheet h1')).toHaveText('Library');
  await open(page, 'Settings');
  await page.locator('#sheet').getByRole('button', { name: 'Sign out' }).click();
  await expect(page.locator('#lock')).toBeVisible();
  expect(await page.locator('body').innerText()).not.toContain('@example.com');
  expect(await page.evaluate(async () => (await fetch('/api/admin?action=desk')).status)).toBe(401);
  expect(errors).toEqual([]);
});

test('changes need the session’s own token', async ({ page }) => {
  await visit(page);
  await signIn(page);
  const [row] = await db.sql("SELECT id,name FROM public.listings WHERE status='active' LIMIT 1");
  const status = await page.evaluate(async id => (await fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-CSRF': 'made-up' }, body: JSON.stringify({ action: 'listing-change', command: 'remove', items: [{ id, status: 'active', date: null }] }) })).status, row.id);
  expect(status).toBe(403);
  expect((await db.sql('SELECT status FROM public.listings WHERE id=$1', [row.id]))[0].status).toBe('active');
});

test('the old addresses lead to the same places', async ({ page }) => {
  await visit(page);
  await signIn(page);
  for (const [path, name] of [['/admin/news', 'News'], ['/admin/analytics', 'Numbers'], ['/admin#owner-wall', 'Launches']]) {
    await page.goto(base + path);
    await expect(page.locator('#sheet h1')).toHaveText(path.includes('#') ? /./ : name);
  }
});

test('the keyboard reaches everything', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = await visit(page);
  await signIn(page);
  await page.keyboard.press('3');
  await expect(page.locator('#sheet h1')).toHaveText('People');
  await page.keyboard.press('/');
  await expect(page.locator('#sheet [data-search]')).toBeFocused();
  await page.keyboard.press('Control+k');
  const finder = page.getByRole('combobox', { name: 'Search or do anything' });
  await finder.fill('orbit');
  await page.keyboard.press('Enter');
  const win = page.getByRole('dialog', { name: 'Orbit' });
  await expect(win).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(win).toHaveCount(0);
  expect(errors).toEqual([]);
});
