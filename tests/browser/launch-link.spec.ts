import { expect, test, type Page } from '@playwright/test';

// A launch link opens the form filled in, for people whose AI app is not connected. It never sends anything by itself.
const base = 'http://127.0.0.1:4321';
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const listing = { name: 'Lanternfish', tagline: 'Read later, calmly: 100% quiet & free', category: 'developer-tools', description: 'Saves articles.\n\nReads them in the evening + at night.' };
const found = { name: 'Lanternfish App', tagline: 'From the page', category: 'business', description: 'Read from the website.', logo: PIXEL, ai: true };
const link = (fields: Record<string, string>) => base + '/submit?' + new URLSearchParams(fields);

async function site(page: Page, { signedIn = true, helper = found as object | null } = {}) {
  const id = '4ad90c9b-5666-482d-899c-d0d3ef41ee46', email = 'maker@example.invalid', expires = Math.floor(Date.now() / 1000) + 3600;
  const user = { id, email, email_confirmed_at: '2026-10-23T00:00:00Z', role: 'authenticated', aud: 'authenticated' };
  const token = [{ alg: 'HS256' }, { sub: id, email, exp: expires }].map(part => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.') + '.fixture';
  const state = { signedIn, asked: [] as string[], sent: [] as string[] };
  const signIn = () => page.evaluate(session => localStorage.setItem('sb-fixture-auth-token', session), JSON.stringify({ access_token: token, refresh_token: 'fixture', expires_at: expires, expires_in: 3600, token_type: 'bearer', user }));
  await page.route('https://fixture.supabase.co/auth/v1/**', route => route.fulfill({ json: user }));
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url()), action = url.searchParams.get('action'), view = url.searchParams.get('view');
    const body = route.request().method() === 'POST' ? route.request().postDataJSON() : null;
    if (url.pathname === '/api/listings' && body) state.sent.push(JSON.stringify(body));
    if (url.pathname === '/api/helper') { state.asked.push(body.task); return helper ? route.fulfill({ json: body.task === 'logo' ? { logo: PIXEL } : helper }) : route.fulfill({ status: 502, json: { error: 'That page could not be read.' } }); }
    if (url.pathname === '/api/project-account') return route.fulfill({ json: action === 'config' ? { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture' } : { email, submissions: [] } });
    if (url.pathname === '/api/creator-profile') return route.fulfill({ json: { profile: { name: 'Ana', handle: 'ana_builds', hasLogo: true, public: true }, id, role: 'maker' } });
    if (view === 'account') return state.signedIn ? route.fulfill({ json: { wallet: 0, listings: [] } }) : route.fulfill({ status: 401, json: { error: 'Sign in' } });
    return route.fulfill({ json: {} });
  });
  // The first page has no launch form, so the session is there before the form looks for it.
  await page.goto(base + '/pricing');
  if (signedIn) await signIn();
  return Object.assign(state, { signIn: async () => { state.signedIn = true; await signIn(); } });
}
const values = (page: Page) => page.locator('#submit-form').evaluate((form: HTMLFormElement) => Object.fromEntries(['url', 'name', 'tagline', 'category', 'description', 'launch'].map(name => [name, (form.elements.namedItem(name) as HTMLInputElement).value])));
const note = (page: Page) => page.locator('[data-fill-note]');

for (const width of [390, 1280]) test(`a launch link fills in the whole form and sends nothing at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const state = await site(page);
  await page.goto(link({ url: 'https://lanternfish.example/', ...listing, launch: 'instant', utm_source: 'chat' }));
  await expect(note(page)).toHaveText('Filled in from your link. Check it, then launch.');
  expect(await values(page)).toEqual({ url: 'https://lanternfish.example/', ...listing, launch: 'instant' });
  await page.locator("[data-launch-review]").click();
  await expect(page.locator('[data-preview-name]')).toHaveText('Lanternfish');
  await expect(page.locator('[data-preview-logo] img')).toBeVisible();
  await expect(page.locator('#submit-form button[type=submit]')).toContainText('Launch today for $1');
  // The text leaves the address, and what was there before stays.
  await expect(page).toHaveURL(link({ url: 'https://lanternfish.example/', launch: 'instant', utm_source: 'chat' }));
  expect([state.asked, state.sent]).toEqual([['logo'], []]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  // It is an ordinary draft from here on: a change stays, also after a reload.
  await page.locator("[data-launch-edit]").click();
  await page.locator('#submit-form [name=tagline]').fill('My own words');
  await page.reload();
  await expect(note(page)).toHaveText('Welcome back. Everything you typed is still here.');
  expect((await values(page)).tagline).toBe('My own words');
  expect(state.sent).toEqual([]);
});

test('the website fills in what a link leaves out, and never replaces what it said', async ({ page }) => {
  const state = await site(page);
  await page.goto(link({ url: 'lanternfish.example', tagline: listing.tagline }));
  await expect(note(page)).toHaveText('Filled in from your link. Check it, then launch.');
  expect(await values(page)).toEqual({ url: 'https://lanternfish.example/', name: found.name, tagline: listing.tagline, category: found.category, description: found.description, launch: 'free' });
  expect(state.asked).toEqual(['listing']);
});

test('a link still works when its website can’t be read, or has none', async ({ page }) => {
  await site(page, { helper: null });
  await page.goto(link({ url: 'https://lanternfish.example/', ...listing }));
  await expect(note(page)).toHaveText('Filled in from your link. Add your logo, check the rest, then launch.');
  expect((await values(page)).name).toBe('Lanternfish');
  await page.goto(link({ name: 'Paperlane', category: 'no-such-category' }));
  await expect(note(page)).toHaveText('Filled in from your link. Add your website to finish.');
  await expect(page.locator('#submit-url')).toBeFocused();
  // Another product starts from an empty form.
  expect(await values(page)).toEqual({ url: '', name: 'Paperlane', tagline: '', category: '', description: '', launch: 'free' });
});

test('a link waits while someone signs in, and its text never travels along', async ({ page }) => {
  const state = await site(page, { signedIn: false });
  await page.goto(link({ url: 'https://lanternfish.example/', ...listing, launch: 'free' }));
  const next = '/submit?' + new URLSearchParams({ url: 'https://lanternfish.example/', launch: 'free' });
  await expect(page).toHaveURL(url => url.pathname === '/login' && url.searchParams.get('next') === next);
  await expect(page.locator('#login-subtitle')).toHaveText('Sign in to launch Lanternfish.');
  expect(page.url()).not.toContain('Lanternfish');
  await state.signIn();
  await page.goto(base + next);
  await expect(note(page)).toHaveText('Filled in from your link. Check it, then launch.');
  expect(await values(page)).toEqual({ url: 'https://lanternfish.example/', ...listing, launch: 'free' });
  // Once used it is gone, and the kept draft takes over.
  expect(await page.evaluate(() => localStorage.getItem('digivated:launch-link'))).toBeNull();
});

test('a browser agent starts a draft, changes it and leaves submitting to the maker', async ({ page }) => {
  await page.addInitScript(() => {
    const tools: Record<string, { execute: (input: object) => Promise<object> }> = {};
    Object.defineProperty(document, 'modelContext', { value: { registerTool: async (tool: any) => { tools[tool.name] = tool; } } });
    Object.assign(window, { tools });
  });
  const state = await site(page);
  const run = (name: string, input: object) => page.evaluate(([name, input]) => (window as any).tools[name as string].execute(input), [name, input] as const);
  await page.waitForFunction(() => (window as any).tools.update_launch_draft);
  expect(await run('update_launch_draft', { name: 'Lanternfish' })).toEqual({ error: expect.stringContaining('create_launch_draft') });
  await Promise.all([page.waitForURL('**/submit?**'), run('create_launch_draft', { website: 'lanternfish.example', name: 'Lanternfish', plan: 'instant' })]);
  await expect(note(page)).toHaveText('Filled in from your link. Check it, then launch.');
  const changed: any = await run('update_launch_draft', { tagline: 'Read later, calmly', category: 'productivity', plan: 'free' });
  expect(changed).toMatchObject({ draft: { website: 'https://lanternfish.example/', name: 'Lanternfish', tagline: 'Read later, calmly', category: 'productivity', description: found.description, plan: 'free' }, missing: [] });
  await expect(page.locator('[data-preview-tagline]')).toHaveText('Read later, calmly');
  await expect(page.locator('[data-preview-category]')).toHaveText('Productivity');
  await expect(page.locator('#submit-form button[type=submit]')).toContainText('Join the free queue');
  // Starting over from the same page opens the form for the new product.
  await Promise.all([page.waitForURL('**/submit?**paperlane**'), run('create_launch_draft', { website: 'paperlane.example', name: 'Paperlane' })]);
  await expect(page.locator('#submit-form [name=name]')).toHaveValue('Paperlane');
  expect(state.sent).toEqual([]);
});
