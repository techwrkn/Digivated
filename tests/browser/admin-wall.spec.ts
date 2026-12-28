// What the owner can change, done in the page and then checked in the database.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fillWorkspace, ownerDatabase, PASSWORD, REPORT, serveWorkspace } from '../helpers/workspace.mjs';
import { testRedis } from '../helpers/redis.mjs';

const base = 'http://127.0.0.1:4321';
test.skip(!process.env.DIGIVATED_TEST_REDIS_PORT, 'Needs isolated local Redis.');
test.describe.configure({ mode: 'default' });

let db: Awaited<ReturnType<typeof ownerDatabase>>;
let errors: string[];
const redis = testRedis(13);
const listing = async (name: string) => (await db.sql('SELECT *, queue_release_date::text AS day FROM public.listings WHERE name=$1', [name]))[0];
const inDays = (days: number) => new Date(Date.now() + days * 86400e3).toISOString().slice(0, 10);
test.beforeAll(async () => {
  test.setTimeout(90000);
  await redis(['FLUSHDB']);
  db = await ownerDatabase();
  await fillWorkspace({ sql: db.sql, redis });
});
test.afterAll(async () => { await db.close(); await redis(['FLUSHDB']); });
test.beforeEach(async ({ page }) => {
  for (const key of await redis(['KEYS', '*login*']) as string[]) await redis(['DEL', key]);
  errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await serveWorkspace(page, { redis, client: db.client, sql: db.sql, base, other: { analytics: REPORT } });
});
test.afterEach(() => { expect(errors).toEqual([]); });

async function start(page: Page, app: string) {
  await page.goto(base + '/admin#' + app);
  await page.getByLabel('Owner password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('#sheet .loading')).toHaveCount(0);
}
const row = (page: Page, name: string) => page.locator('#sheet .row').filter({ has: page.getByText(name, { exact: true }) });
const said = (page: Page) => page.locator('#says');
const box = (page: Page) => page.locator('#ask');

test('launch now, move, and take a move back', async ({ page }) => {
  await start(page, 'launches');
  await row(page, 'Quillbox').getByRole('button', { name: /^Launch now/ }).click();
  await box(page).getByRole('button', { name: 'Launch now' }).click();
  await expect(said(page)).toContainText('Quillbox is live now');
  expect((await listing('Quillbox')).status).toBe('active');
  await expect(row(page, 'Quillbox')).toHaveCount(0);

  const before = (await listing('Saltgrid')).day;
  await row(page, 'Saltgrid').getByRole('button', { name: /^Move/ }).click();
  await box(page).getByLabel('New launch day').selectOption(inDays(6));
  await box(page).getByRole('button', { name: 'Move' }).click();
  await expect(said(page)).toContainText('Saltgrid is moved to');
  expect((await listing('Saltgrid')).day).toBe(inDays(6));
  await said(page).getByRole('button', { name: 'Undo' }).click();
  await expect(said(page)).toContainText('Undone');
  expect((await listing('Saltgrid')).day).toBe(before);
});

test('drag a product to another day', async ({ page }) => {
  await start(page, 'launches');
  await row(page, 'Northbeam').dragTo(page.locator('.days button').nth(4));
  await expect(said(page)).toContainText('Northbeam is moved to');
  expect((await listing('Northbeam')).day).toBe(inDays(5));
});

test('change several at once', async ({ page }) => {
  await start(page, 'launches');
  for (const name of ['Brightkey', 'Loomly Forms']) await row(page, name).getByRole('checkbox').check();
  const bar = page.getByRole('region', { name: 'Chosen products' });
  await expect(bar).toContainText('2 chosen');
  await expect(bar).not.toContainText('false');
  await bar.getByRole('button', { name: 'Pause' }).click();
  await box(page).getByRole('button', { name: 'Pause' }).click();
  await expect(said(page)).toContainText('2 products are paused');
  expect([(await listing('Brightkey')).status, (await listing('Loomly Forms')).status]).toEqual(['paused', 'paused']);
  await said(page).getByRole('button', { name: 'Undo' }).click();
  await expect(said(page)).toContainText('Undone');
  expect([(await listing('Brightkey')).status, (await listing('Loomly Forms')).status]).toEqual(['queued', 'queued']);
});

test('edit a product’s words, and be asked before losing them', async ({ page }) => {
  await start(page, 'launches');
  await page.getByRole('button', { name: /^Live/ }).click();
  await page.getByText('Orbit', { exact: true }).click();
  const win = page.getByRole('dialog', { name: 'Orbit' });
  await win.getByRole('button', { name: 'Edit' }).click();
  await expect(win.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  await win.getByLabel('Tagline').fill('A calendar two people can share');
  await win.getByRole('button', { name: 'Close' }).click();
  await expect(box(page)).toContainText('Leave without saving?');
  await box(page).getByRole('button', { name: 'Cancel' }).click();
  await win.getByRole('button', { name: 'Save changes' }).click();
  await expect(said(page)).toContainText('Orbit is saved');
  expect((await listing('Orbit')).tagline).toBe('A calendar two people can share');
  await win.getByRole('button', { name: 'History' }).click();
  await expect(win.locator('.log li')).not.toHaveCount(0);
});

test('take points off and put them back without deleting anything', async ({ page }) => {
  await start(page, 'launches');
  await page.getByRole('button', { name: /^Live/ }).click();
  await page.getByText('Tidepool', { exact: true }).click();
  const { id, total_points: before } = await listing('Tidepool');
  const entries = async () => Number((await db.sql('SELECT count(*) AS n FROM public.point_ledger WHERE listing_id=$1', [id]))[0].n);
  const kept = await entries();
  const win = page.getByRole('dialog', { name: 'Tidepool' });
  await win.getByRole('button', { name: 'Points' }).click();
  await win.locator('.ledger').getByRole('checkbox').first().check();
  await win.getByRole('button', { name: 'Take off' }).click();
  await box(page).getByLabel('Why, for your records').fill('Bot traffic');
  await box(page).getByRole('button', { name: 'Take off' }).click();
  await expect(said(page)).toContainText('Took off');
  expect((await listing('Tidepool')).total_points).toBeLessThan(before);
  expect(await entries()).toBe(kept);
  await win.getByRole('button', { name: 'Put back' }).click();
  await expect(said(page)).toContainText('Points put back');
  expect((await listing('Tidepool')).total_points).toBe(before);
});

test('give points, make a founding maker, and block an account', async ({ page }) => {
  await start(page, 'people');
  await page.getByText('Jonas Berg', { exact: true }).click();
  const win = page.getByRole('dialog', { name: 'Jonas Berg' });
  await win.getByRole('button', { name: 'Give', exact: true }).click();
  await box(page).locator('[name=points]').fill('25');
  await box(page).getByRole('button', { name: 'Give' }).click();
  await expect(said(page)).toContainText('25');
  await win.getByRole('button', { name: 'Wallet', exact: true }).click();
  await expect(win.locator('.ledger')).toContainText('+25');
  await win.getByRole('button', { name: 'Overview' }).click();
  await win.getByRole('button', { name: 'Turn on' }).click();
  await expect(said(page)).toContainText('Now a founding maker');
  await win.getByRole('button', { name: 'Block', exact: true }).click();
  await box(page).getByRole('button', { name: 'Block' }).click();
  await expect(win.getByText('Blocked', { exact: true })).toBeVisible();
  expect((await db.sql("SELECT banned_until FROM auth.users WHERE email='jonas@example.com'"))[0].banned_until).not.toBeNull();
  await win.getByRole('button', { name: 'Unblock', exact: true }).click();
  await expect(win.getByText('Blocked', { exact: true })).toHaveCount(0);
});

test('approve a comment and pin a thread', async ({ page }) => {
  await start(page, 'talk');
  const post = page.locator('.post').filter({ hasText: 'Priya Nair' });
  await post.getByRole('button', { name: 'Approve' }).click();
  await expect(said(page)).toContainText('The comment shows now');
  await expect(post.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Threads' }).click();
  await page.locator('.post').filter({ hasText: 'How do you price a tiny tool?' }).getByRole('button', { name: 'Pin to the top' }).click();
  await expect(said(page)).toContainText('Pinned to the top');
});

test('write an article, publish it, and take it down', async ({ page }) => {
  await start(page, 'library');
  await page.getByRole('button', { name: 'New article' }).click();
  const win = page.locator('.win');
  await win.getByLabel('Title').fill('How to price a tiny tool');
  await win.getByLabel('Summary').fill('Three ways to choose a first price.');
  await win.getByLabel('Article', { exact: true }).fill('## Start small\n\nPick a price you can say out loud.');
  await win.getByRole('button', { name: 'Publish' }).click();
  await expect(said(page)).toContainText('How to price a tiny tool is showing');
  const saved = async () => JSON.parse(await redis(['GET', 'digivated:resource:how-to-price-a-tiny-tool']) as string);
  expect((await saved()).status).toBe('published');
  await win.getByRole('button', { name: 'Archive' }).click();
  await expect(said(page)).toContainText('archived');
  expect((await saved()).status).toBe('archived');
});

test('look after an older launch', async ({ page }) => {
  await start(page, 'library');
  await page.getByRole('button', { name: 'Older launches' }).click();
  await expect(page.locator('#sheet .row')).toHaveCount(4);
  await page.getByLabel('State').selectOption({ label: 'You want to follow up' });
  await expect(page.locator('#sheet .row')).toHaveText([/Inkwell/]);
  await page.getByLabel('State').selectOption({ label: 'Badge not there yet' });
  await expect(page.locator('#sheet .row')).toHaveText([/Small Ledger/]);
  await page.getByText('Small Ledger', { exact: true }).click();
  const win = page.locator('.win');
  await win.getByLabel('Note, only for you').fill('Write to them on Monday.');
  await win.getByRole('button', { name: 'Save follow-up' }).click();
  await expect(said(page)).toBeVisible();
  const saved = async () => JSON.parse(await redis(['GET', 'digivated:submission:small-ledger']) as string);
  await expect.poll(async () => (await saved()).ownerFollowUp?.note).toBe('Write to them on Monday.');
  expect((await saved()).status).toBe('pending');
});

test('a story needs its source confirmed before its words change', async ({ page }) => {
  await start(page, 'news');
  await page.locator('.post').getByRole('button', { name: 'Edit' }).click();
  const win = page.getByRole('dialog', { name: 'Harbor Cloud lowers its database prices' });
  await expect(win.getByRole('link', { name: 'Read the source' })).toHaveAttribute('href', 'https://example.com/news');
  await win.getByLabel('Summary').fill('Harbor Cloud cut its database prices on every plan from today, the company says.');
  await win.getByRole('button', { name: 'Save' }).click();
  await expect(win).toBeVisible();
  const saved = async () => JSON.parse(await redis(['GET', 'digivated:news:story:' + 'a'.repeat(24)]) as string);
  expect((await saved()).revision).toBe(0);
  await win.getByRole('checkbox').check();
  await win.getByLabel('Note for the record').fill('Checked against the price page.');
  await win.getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await saved()).summary).toContain('cut its database prices');
});

test('place a sponsor and end it early', async ({ page }) => {
  await start(page, 'money');
  await page.getByRole('button', { name: 'Place a sponsor' }).first().click();
  await box(page).getByLabel('Name').fill('Tiny Metrics');
  await box(page).getByLabel('Tagline').fill('Counts that fit on a postcard');
  await box(page).getByLabel('Website').fill('https://example.com/metrics');
  await box(page).getByLabel('Logo address').fill('https://example.com/logo.png');
  await box(page).getByRole('button', { name: 'Place it' }).click();
  await expect(said(page)).toContainText('Tiny Metrics is in slot 2');
  const slot = async () => (await db.sql("SELECT is_active AS up FROM public.sponsor_slots WHERE advertiser_name='Tiny Metrics'"))[0];
  expect((await slot()).up).toBe(true);
  await page.getByRole('button', { name: 'More for Tiny Metrics' }).click();
  await page.getByRole('menuitem', { name: 'Take down' }).click();
  await box(page).getByRole('button', { name: 'Take down' }).click();
  await expect(page.locator('#sheet')).not.toContainText('Tiny Metrics');
  expect((await slot()).up).toBe(false);
});

test('see whether the money matches Stripe, and check again', async ({ page }) => {
  const save = (value: object) => redis(['SET', 'digivated:admin:stripe', JSON.stringify(value)]);
  await save({ at: new Date().toISOString(), stripe: 4100, recorded: 3600, missing: 1 });
  await start(page, 'money');
  await expect(page.locator('#sheet')).toContainText('1 payment worth $5 in Stripe couldn’t be recorded here.');
  await page.getByRole('button', { name: 'Check with Stripe' }).click();
  await expect(said(page)).toContainText('Your money matches Stripe.');
  await expect(page.locator('#sheet')).toContainText('Matches Stripe, checked just now.');
});

test('read visitor numbers and build a tracked link', async ({ page }) => {
  await start(page, 'numbers');
  await expect(page.locator('#sheet')).toContainText('1,840');
  await expect(page.locator('#sheet')).toContainText('Up 30% from 1,420');
  await page.getByRole('button', { name: 'Make a tracked link' }).click();
  await expect(box(page).or(page.locator('.win')).first()).toBeVisible();
});
