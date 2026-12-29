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
  await page.getByRole('button', { name: /^Edit/ }).first().click();
  const editor = page.locator('[data-listing-editor]');
  await expect(editor).toBeVisible();
  await expect(editor.locator('[name=tagline]')).toHaveValue(listing.tagline);
  await editor.locator('[name=tagline]').fill('Notes that work anywhere');
  // Closing in the middle keeps the change, and nothing is sent.
  await page.keyboard.press('Escape');
  await expect(editor).toBeHidden();
  expect(saved).toEqual([]);
  await page.getByRole('button', { name: /^Edit/ }).first().click();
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

for (const width of [390, 1280]) test(`D shows its work, and saves only when asked at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const saved = await signedIn(page);
  const now = { tagline: listing.tagline, description: listing.description, category: 'productivity' };
  const lines = [{ type: 'step', id: 1, text: 'Looking at your products' }, { type: 'step', id: 1, ok: true },
    { type: 'card', card: { kind: 'listing', id: listing.id, slug: listing.slug, name: listing.name, now, next: { ...now, tagline: 'Notes that survive the field' } } },
    { type: 'card', card: { kind: 'thread', forum: 'feedback', title: 'Would you trust offline notes?', body: 'I built Fieldnotes. What would stop you?' } },
    { type: 'done', ai: true, text: 'You are #3.\n\n1. Save the new tagline.\n2. Post the thread. <b>x</b>' }];
  let sent: { turns: { role: string; text: string }[] } | undefined;
  await page.route('**/api/agent', route => { sent = route.request().postDataJSON(); return route.fulfill({ contentType: 'application/x-ndjson', body: lines.map(line => JSON.stringify(line)).join('\n') }); });
  await page.goto(base + '/dashboard');
  await page.locator('[data-moves-ask]').click();
  const panel = page.locator('[data-helper]');
  await expect(panel).toContainText('Looking at your products');
  await expect(panel.locator('.pilot-steps li')).toHaveCount(2);
  await expect(panel).toContainText('<b>x</b>');
  expect(sent?.turns.at(-1)?.text).toContain('plan my next seven days');
  expect(saved).toEqual([]);
  await panel.getByRole('button', { name: 'Save to Fieldnotes' }).click();
  await expect(panel).toContainText('Saved. It is live now.');
  expect(saved[0].body).toMatchObject({ edit: listing.id, tagline: 'Notes that survive the field' });
  await panel.getByRole('button', { name: 'Undo' }).click();
  await expect(panel).toContainText('Back to how it was.');
  expect(saved[1].body).toMatchObject({ edit: listing.id, tagline: listing.tagline });
  // The conversation is still there on the next page, and a follow-up carries it along.
  await page.goto(base + '/pricing');
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('digivated:pilot', { detail: { prompt: 'Shorter please' } })));
  await expect(panel.locator('.pilot-me')).toHaveCount(2);
  await expect.poll(() => sent?.turns.length).toBe(3);
  expect(sent?.turns[1].text).toContain('Notes that survive the field');
  expect(await panel.locator('[data-d-log]').evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
  await panel.getByRole('button', { name: 'Open in the composer' }).last().click();
  await expect(page.locator('[name=title]')).toHaveValue('Would you trust offline notes?');
  await expect(page.locator('[name=body]')).toHaveValue('I built Fieldnotes. What would stop you?');
});

test('on a phone the page holds still under D, and only the conversation scrolls', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await signedIn(page);
  await page.addInitScript(() => { if (!localStorage.getItem('digivated:pilot:v2')) localStorage.setItem('digivated:pilot:v2', JSON.stringify({ open: 'a', chats: [{ id: 'a', title: 'Hi', at: Date.now(), turns: [{ role: 'maker', text: 'Hi' }, { role: 'd', text: 'Short answer.' }] }] })); });
  await page.goto(base + '/pricing');
  await page.evaluate(() => scrollTo({ top: 300, behavior: 'instant' }));
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('digivated:pilot')));
  const panel = page.locator('[data-helper]'), log = panel.locator('[data-d-log]'), touch = await context.newCDPSession(page);
  const drag = async (from: number, to: number) => {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 190, y: from }] });
    for (let step = 1; step <= 8; step++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 190, y: from + (to - from) * step / 8 }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(300);
  };
  await expect(panel).toBeVisible();
  await expect(log).toBeFocused();
  await page.waitForTimeout(500);
  const before = await panel.boundingBox();
  for (const [from, to] of [[500, 200], [200, 500], [85, 400], [720, 400]]) await drag(from, to);
  expect(await page.evaluate(() => scrollY)).toBe(300);
  expect(await panel.boundingBox()).toEqual(before);
  expect(before!.y + before!.height).toBeCloseTo(760, 0);
  // A long conversation still scrolls by itself.
  await page.evaluate(() => localStorage.setItem('digivated:pilot:v2', JSON.stringify({ open: 'a', chats: [{ id: 'a', title: 'Hi', at: Date.now(), turns: [{ role: 'maker', text: 'Hi' }, { role: 'd', text: Array(40).fill('A longer answer that runs on.').join('\n\n') }] }] })));
  await page.reload();
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('digivated:pilot')));
  await page.waitForTimeout(500);
  const end = await log.evaluate(node => node.scrollTop);
  await drag(250, 600);
  expect(await log.evaluate(node => node.scrollTop)).toBeLessThan(end - 100);
  await panel.getByRole('button', { name: 'Close Pilot' }).click();
  await drag(600, 200);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await context.close();
});

for (const width of [390, 1280]) test(`Pilot formats answers safely and keeps past chats at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 860 });
  await signedIn(page);
  const answer = '### Plan\n\nFix the **headline** first. See [pricing](/pricing), [bad](javascript:alert(1)) and https://example.com/a.\n\n- One\n- Two\n\n| Way | Points |\n| --- | --- |\n| Badge | 30 |\n\n<img src=x onerror=alert(1)>';
  let asked = 0;
  await page.route('**/api/agent', route => { asked++; return route.fulfill({ contentType: 'application/x-ndjson', body: JSON.stringify({ type: 'done', ai: asked < 3, ...(asked === 3 ? { basic: true } : {}), text: answer }) }); });
  await page.goto(base + '/pricing');
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('digivated:pilot')));
  const panel = page.locator('[data-helper]');
  await expect(panel.locator('[data-d-send]')).toBeDisabled();
  await panel.locator('textarea[name=ask]').fill('What should I fix?');
  await panel.locator('[data-d-send]').click();
  await expect(panel.locator('.pilot-text h3')).toHaveText('Plan');
  await expect(panel.locator('.pilot-text strong')).toHaveText('headline');
  await expect(panel.locator('.pilot-points li')).toHaveCount(2);
  await expect(panel.locator('.pilot-table td')).toHaveCount(2);
  expect(await panel.locator('.pilot-text a').evaluateAll(links => links.map(link => link.getAttribute('href')))).toEqual(['/pricing', 'https://example.com/a']);
  await expect(panel.locator('.pilot-text img')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => asked).toBe(2);
  await expect(panel.locator('.pilot-me')).toHaveCount(1);
  await panel.locator('.pilot-head').getByRole('button', { name: 'New chat' }).click();
  await expect(panel.locator('.pilot-hello')).toBeVisible();
  await panel.locator('textarea[name=ask]').fill('Second question');
  await page.keyboard.press('Enter');
  await expect(panel.locator('.pilot-note')).toContainText('quick answer');
  await page.reload();
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('digivated:pilot')));
  await expect(panel.locator('.pilot-me')).toHaveText('Second question');
  await panel.getByRole('button', { name: 'Your chats' }).click();
  await panel.getByRole('button', { name: 'What should I fix?', exact: true }).click();
  await expect(panel.locator('.pilot-me')).toHaveText('What should I fix?');
  expect(await panel.locator('[data-d-log]').evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
});

test('a choice opens our own list by mouse, keyboard and touch, and still changes the form', async ({ browser }) => {
  for (const touch of [false, true]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: touch, isMobile: touch }), page = await context.newPage();
    await signedIn(page);
    await page.goto(base + '/submit');
    await page.locator('[data-submit-form]').evaluate(form => { (form as HTMLElement).hidden = false; });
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
  const form = page.locator('[data-submit-form]');
  await form.locator('[name=name]').fill('Driftwood');
  await page.locator('#submit-url').fill('https://driftwood.example');
  await page.getByRole('button', { name: 'Fill it in' }).click();
  await expect(page.locator('.wall-fill')).toContainText('could not be read');
  await expect(form.locator('[name=name]')).toHaveValue('Driftwood');
  await expect(form.locator('[name=name]')).toBeEditable();
});
