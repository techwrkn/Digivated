import { test, expect, type Page } from '@playwright/test';

// The parts every maker relies on: work is never lost, and anything can be edited where it is seen.
const base = 'http://127.0.0.1:4321';
const userId = '4ad90c9b-5666-482d-899c-d0d3ef41ee46';
const listing = {
  id: '22222222-2222-4222-8222-222222222222', user_id: userId, slug: 'fieldnotes', name: 'Fieldnotes', tagline: 'Offline notes for field teams',
  description: 'Notes that work without a signal.', url: 'https://fieldnotes.example/', category_slug: 'productivity', logo_url: null, status: 'active',
  total_points: 12, today_points: 1, purchased: 10, earned: 2, subscription: 0, badge: 0, is_paid: true, is_dofollow: true, owned: true, rank: 3,
  created_at: '2026-12-01T00:00:00Z', maker: { handle: 'ana_builds', name: 'Ana' },
};

async function signedIn(page: Page, profile: object | null = { name: 'Ana', handle: 'ana_builds', public: true }, submissions: object[] = []) {
  const email = 'maker@example.invalid', expires = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: userId, email, email_confirmed_at: '2026-10-23T00:00:00Z', role: 'authenticated', aud: 'authenticated' };
  const token = [Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url'), Buffer.from(JSON.stringify({ sub: userId, email, exp: expires })).toString('base64url'), 'fixture'].join('.');
  await page.addInitScript(({ token, user, expires }) => localStorage.setItem('sb-fixture-auth-token', JSON.stringify({ access_token: token, refresh_token: 'fixture', expires_at: expires, expires_in: 3600, token_type: 'bearer', user })), { token, user, expires });
  const saved: { path: string; body: Record<string, unknown> }[] = [];
  await page.route('https://fixture.supabase.co/auth/v1/**', route => route.fulfill({ json: user }));
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url()), action = url.searchParams.get('action'), view = url.searchParams.get('view');
    const body = route.request().method() === 'POST' ? route.request().postDataJSON() : null;
    if (body && ['/api/listings', '/api/helper'].includes(url.pathname)) saved.push({ path: url.pathname, body });
    if (url.pathname === '/api/project-account') return route.fulfill({ json: action === 'config' ? { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture' } : { email, submissions } });
    if (url.pathname === '/api/creator-profile') return route.fulfill({ json: { profile, id: userId, role: 'maker' } });
    if (url.pathname === '/api/wall' && view === 'account') return route.fulfill({ json: { wallet: 0, listings: [listing] } });
    if (url.pathname === '/api/wall' && view === 'product') return route.fulfill({ json: { product: listing, reviews: [] } });
    if (url.pathname === '/api/wall' && !view) return route.fulfill({ json: { listings: [listing], sponsors: [], activity: [] } });
    if (url.pathname === '/api/listings' && body?.edit) return route.fulfill({ json: { listing: { ...listing, tagline: body.tagline, description: body.description, category_slug: body.category } } });
    if (url.pathname === '/api/helper') return route.fulfill({ status: 502, json: { error: 'That page could not be read.' } });
    return route.fulfill({ json: {} });
  });
  return saved;
}

for (const width of [390, 1280]) test(`a half-finished launch is still there after leaving the page at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await signedIn(page);
  await page.goto(base + '/submit');
  await page.locator('[data-launch-manual]').click();
  const form = page.locator('[data-submit-form]');
  await form.locator('[name=name]').fill('Driftwood');
  await form.locator('[name=tagline]').fill('A calmer reading list');
  await expect(page.locator('[data-draft-kept]')).toBeVisible();
  await page.goto(base + '/pricing');
  await page.goto(base + '/submit');
  await expect(form.locator('[name=name]')).toHaveValue('Driftwood');
  await expect(form.locator('[name=tagline]')).toHaveValue('A calmer reading list');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.locator('[data-draft-clear]').click();
  await expect(form.locator('[name=name]')).toHaveValue('');
  await page.reload();
  await expect(form.locator('[name=name]')).toHaveValue('');
});

for (const path of ['/wall-product?slug=fieldnotes', '/dashboard']) test(`a listing is edited in place on ${path}`, async ({ page }) => {
  const saved = await signedIn(page);
  await page.goto(base + path);
  await page.getByRole('button', { name: path === '/dashboard' ? /^Manage$/ : /^Edit/ }).first().click();
  const editor = page.locator('[data-listing-editor]');
  await expect(editor).toBeVisible();
  await expect(editor.locator('[name=tagline]')).toHaveValue(listing.tagline);
  await editor.locator('[name=tagline]').fill('Notes that work anywhere');
  // Closing in the middle keeps the change, and nothing is sent.
  await page.keyboard.press('Escape');
  await expect(editor).toBeHidden();
  expect(saved).toEqual([]);
  await page.getByRole('button', { name: path === '/dashboard' ? /^Manage$/ : /^Edit/ }).first().click();
  await expect(editor.locator('[name=tagline]')).toHaveValue('Notes that work anywhere');
  await expect(editor.locator('[data-editor-kept]')).toBeVisible();
  await editor.getByRole('button', { name: 'Save changes' }).click();
  await expect(editor).toBeHidden();
  expect(saved).toHaveLength(1);
  expect(saved[0].body).toMatchObject({ edit: listing.id, tagline: 'Notes that work anywhere', description: listing.description, category: 'productivity' });
});

for (const width of [390, 1280]) test(`the dashboard offers the same badges as the product page at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await signedIn(page, undefined, [{ id: 'fieldnotes-directory', name: 'Fieldnotes', url: 'https://fieldnotes.example/', date: '2026-12-12', status: 'approved' }]);
  await page.goto(base + '/wall-product?slug=fieldnotes');
  const own = page.locator('[data-floor-badges]');
  await expect(own.locator('code')).toContainText('/p/fieldnotes');
  const art = await own.locator('[data-badge-stage] img').evaluateAll(images => images.map(image => image.getAttribute('src')));
  const code = await own.locator('code').textContent();

  await page.goto(base + '/dashboard');
  await page.getByText('Badge and directory page').click();
  const later = page.locator('[data-badge-later]');
  await expect(later.getByRole('radio')).toHaveText(['Rank', 'Eyes', 'Climb', 'Text']);
  await expect(later.locator('code')).toHaveText(code!);
  for (const [index, name] of ['Rank', 'Eyes', 'Climb'].entries()) {
    await later.getByRole('radio', { name }).click();
    await expect(later.locator('.badge-box-stage img')).toHaveAttribute('src', art[index]!);
  }
  await later.getByRole('radio', { name: 'Rank' }).click();
  await later.getByRole('button', { name: 'Dark' }).click();
  await later.getByRole('button', { name: 'Still' }).click();
  await expect(later.locator('code')).toContainText('fieldnotes.svg?style=rank-dark-still');
  await expect(later.getByRole('link', { name: 'Verify it for 30 points' })).toHaveAttribute('href', '/p/fieldnotes#badge');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('a choice opens our own list by mouse, keyboard and touch, and still changes the form', async ({ browser }) => {
  for (const touch of [false, true]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: touch, isMobile: touch }), page = await context.newPage();
    await signedIn(page);
    await page.goto(base + '/submit');
    await page.locator('[data-launch-manual]').click();
    const field = page.locator('[data-submit-form] select[name=category]'), list = page.locator('.pick');
    if (touch) await field.tap(); else await field.click();
    await expect(list).toBeVisible();
    await expect(list.getByRole('option')).toHaveCount(7);
    await list.getByRole('option', { name: 'Design' }).click();
    await expect(list).toHaveCount(0);
    await expect(field).toHaveValue('design');
    if (!touch) {
      await field.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await expect(field).toHaveValue('marketing');
      await expect(field).toBeFocused();
      await field.press('Enter');
      await page.keyboard.press('Escape');
      await expect(list).toHaveCount(0);
    }
    await context.close();
  }
});

test('when a page cannot be read, the maker keeps what they typed and can carry on', async ({ page }) => {
  await signedIn(page);
  await page.goto(base + '/submit');
  await page.locator('[data-launch-manual]').click();
  const form = page.locator('[data-submit-form]');
  await form.locator('[name=name]').fill('Driftwood');
  await page.locator('#submit-url').fill('https://driftwood.example');
  await page.getByRole('button', { name: 'Autofill' }).click();
  await expect(page.locator('.wall-fill')).toContainText('could not be read');
  await expect(form.locator('[name=name]')).toHaveValue('Driftwood');
  await expect(form.locator('[name=name]')).toBeEditable();
});

for (const width of [320,390,1280]) test(`product management and analytics stay with the selected listing at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  const saved = await signedIn(page);
  const other = { ...listing, id:'33333333-3333-4333-8333-333333333333', slug:'studio', name:'Studio', category_slug:'design', rank:8, outbound_clicks:75, upvotes:11 };
  await page.route('**/api/wall?view=account', route => route.fulfill({ json:{wallet:12, listings:[{...listing, outbound_clicks:47, upvotes:3},other]} }));
  await page.goto(base+'/dashboard');
  const cards = page.locator('[data-wall-listings] > li');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(1)).toContainText('Studio');
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await fits();
  await cards.nth(1).getByRole('button',{name:'Analytics'}).click();
  const results = page.locator('#analytics-result');
  await expect(results.locator('.desk-facts dd')).toHaveText(['75','11','#8','1']);
  await fits();
  await page.locator('#analytics-picker button').first().click();
  await expect(results.locator('.desk-facts dd')).toHaveText(['47','3','#3','1']);
  await page.getByRole('tab',{name:'Overview'}).click();
  await cards.first().getByRole('button',{name:'Manage'}).click();
  const editor = page.locator('[data-listing-editor]');
  await editor.locator('[data-section=pricing]').click();
  await editor.locator('[name=pricing]').selectOption('free');
  await editor.locator('[data-section=preview]').click();
  await expect(editor.locator('[data-editor-preview-facts]')).toContainText('Free');
  expect(saved).toHaveLength(0);
  await editor.getByRole('button',{name:'Save changes'}).click();
  await expect(editor).toBeHidden();
  expect(saved[0].body).toMatchObject({edit:listing.id,pricing:'free'});
});

test('fresh clicks update the selected range and failed refreshes retain the last good report', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await signedIn(page);
  let count = 0;
  await page.route('**/api/wall?view=analytics&id=*', route => {
    expect(route.request().headers().authorization).toContain('Bearer ');
    expect(new URL(route.request().url()).searchParams.get('id')).toBe(listing.id);
    count++;
    if (count === 3) return route.fulfill({status:503,json:{error:'Offline'}});
    const history = Array.from({length:60}, (_,i) => ({date:new Date(Date.UTC(2026,10,2+i)).toISOString().slice(0,10),visits:i===59?count:1}));
    return route.fulfill({json:{...listing,history,outbound_clicks:59+count,upvotes:5}});
  });
  await page.goto(base+'/dashboard?tab=analytics');
  const chart = page.locator('.daily-report');
  await expect(chart.locator('.chart-says')).toContainText('14 website clicks');
  await chart.getByRole('button',{name:'7 days'}).click();
  await expect(chart.locator('.chart-says')).toContainText('7 website clicks');
  await expect(chart.locator('.chart-says')).toContainText('8 website clicks',{timeout:9000});
  await page.locator('.report-sync button').click();
  await expect(page.locator('.report-sync')).toContainText('update failed');
  await expect(chart.locator('.chart-says')).toContainText('8 website clicks');
  await page.locator('.report-sync button').click();
  await expect(chart.locator('.chart-says')).toContainText('10 website clicks');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

for (const width of [320, 390, 1280]) test(`the submit page spaces listing actions and leaves room to write at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 820 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const saved = await signedIn(page);
  await page.goto(base + '/submit');
  const row = page.locator('[data-your-listings] li').first();
  const title = row.getByRole('link', { name: listing.name });
  const status = row.getByText('Live, 12 pts');
  const edit = row.getByRole('button', { name: 'Edit', exact: true });
  const share = row.getByRole('button', { name: 'Share', exact: true });
  await expect(title).toBeVisible();
  const titleBox = (await title.boundingBox())!;
  const statusBox = (await status.boundingBox())!;
  const editBox = (await edit.boundingBox())!;
  const shareBox = (await share.boundingBox())!;
  expect(statusBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height + 3);
  expect(shareBox.x).toBeGreaterThanOrEqual(editBox.x + editBox.width + 8);
  if (width <= 540) expect(editBox.y).toBeGreaterThanOrEqual(statusBox.y + statusBox.height + 8);
  await edit.click();

  const editor = page.locator('[data-listing-editor]');
  const tagline = editor.locator('[name=tagline]');
  const description = editor.locator('[name=description]');
  await expect(tagline).toBeVisible();
  expect(Math.round((await tagline.boundingBox())!.height)).toBeGreaterThanOrEqual(128);
  expect(Math.round((await description.boundingBox())!.height)).toBeGreaterThanOrEqual(264);
  expect(await description.evaluate(field => getComputedStyle(field).fontSize)).toBe('16px');
  const longCopy = 'Write project updates with room to see the previous sentence. '.repeat(6).trim();
  await description.fill(longCopy);
  const save = editor.getByRole('button', { name: 'Save changes' });
  await save.scrollIntoViewIfNeeded();
  await save.click();
  await expect(editor).toBeHidden();
  expect(saved.at(-1)?.body.description).toBe(longCopy);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});
