import { test, expect, type Page } from '@playwright/test';

// @handles: chosen at sign-up, claimed from the submit page, shown on The Floor and on the profile.
const base = 'http://127.0.0.1:4321';
const userId = '4ad90c9b-5666-482d-899c-d0d3ef41ee46';

async function signedIn(page: Page) {
  const email = 'maker@example.invalid', expires = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: userId, email, email_confirmed_at: '2026-10-23T00:00:00Z', role: 'authenticated', aud: 'authenticated' };
  const token = [Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url'), Buffer.from(JSON.stringify({ sub: userId, email, exp: expires })).toString('base64url'), 'fixture'].join('.');
  await page.addInitScript(({ token, user, expires }) => localStorage.setItem('sb-fixture-auth-token', JSON.stringify({ access_token: token, refresh_token: 'fixture', expires_at: expires, expires_in: 3600, token_type: 'bearer', user })), { token, user, expires });
  await page.route('**/api/project-account**', route => {
    const action = new URL(route.request().url()).searchParams.get('action');
    return route.fulfill({ json: action === 'config' ? { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture' } : { email, submissions: [] } });
  });
  await page.route('https://fixture.supabase.co/auth/v1/**', route => route.fulfill({ json: user }));
}

// Availability follows the handle: ana_builds is free, taken_one belongs to someone else.
async function mockAvailability(page: Page) {
  await page.route('**/api/creator-profile?action=handle*', route => {
    const handle = new URL(route.request().url()).searchParams.get('h');
    return route.fulfill({ json: handle === 'taken_one' ? { handle, available: false, reason: 'That handle is taken.' } : { handle, available: true } });
  });
}

test('creating an account offers an @handle with live availability and optional socials', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockAvailability(page);
  await page.route('**/api/project-account**', route => route.fulfill({ json: { ready: false } }));
  await page.goto(base + '/login?mode=signup');
  const fields = page.locator('#login-profile-fields');
  const handle = fields.getByLabel('Your @handle');
  await expect(fields).toBeVisible();
  await expect(fields.locator('[data-handle-status]')).toContainText('digivated.com/@yourname');

  await handle.fill('@Ana_Builds');
  await expect(handle).toHaveValue('ana_builds');
  await expect(fields.locator('[data-handle-status]')).toContainText('@ana_builds is available');
  await handle.fill('taken_one');
  await expect(fields.locator('[data-handle-status]')).toHaveText('That handle is taken.');
  await handle.fill('admin');
  await expect(fields.locator('[data-handle-status]')).toHaveText('That handle is reserved.');
  await handle.fill('ab');
  await expect(fields.locator('[data-handle-status]')).toHaveText('Use at least 3 characters.');

  await handle.fill('ana_builds');
  await fields.getByText('Add your socials').click();
  await expect(fields.locator('[data-social-input]')).toHaveCount(5);
  await fields.getByLabel('X handle').fill('@ana');
  await fields.getByLabel('GitHub handle').fill('ana-dev');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('digivated:pending-profile:v1')!));
  expect(saved).toMatchObject({ handle: 'ana_builds', socials: { x: 'ana', github: 'ana-dev' } });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Switching back to sign in forgets it, so an existing account is never changed by mistake.
  await page.getByRole('tab', { name: 'Sign in' }).click();
  await expect(fields).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('digivated:pending-profile:v1'))).toBeNull();
});

test('a taken handle stops sign-up with a clear message', async ({ page }) => {
  await mockAvailability(page);
  await page.route('**/api/project-account**', route => route.fulfill({ json: { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture' } }));
  await page.route('https://fixture.supabase.co/auth/v1/**', route => route.fulfill({ status: 401, json: { error: 'No session' } }));
  let signups = 0;
  await page.route('**/api/project-account?action=signup', route => { signups++; return route.fulfill({ json: { challenge: 'x' } }); });
  await page.goto(base + '/login?mode=signup');
  await page.getByLabel('Email', { exact: true }).fill('new@example.invalid');
  await page.locator('#login-password').fill('a-long-fixture-password');
  await page.locator('#login-profile-fields').getByLabel('Your @handle').fill('taken_one');
  await expect(page.locator('[data-handle-status]')).toHaveText('That handle is taken.');
  await page.locator('#login-submit').click();
  await expect(page.locator('#login-status')).toContainText('can’t be used');
  expect(signups).toBe(0);
  // Blank is fine: sign-up goes ahead without a handle.
  await page.locator('#login-profile-fields').getByLabel('Your @handle').fill('');
  await page.locator('#login-submit').click();
  await expect(page.locator('#login-code-form')).toBeVisible();
  expect(signups).toBe(1);
});

test('the submit page offers the @handle step once, and claiming it links to the profile', async ({ page }) => {
  await signedIn(page);
  await mockAvailability(page);
  let claim: any = null;
  await page.route('**/api/wall?view=account', route => route.fulfill({ json: { wallet: 0, listings: [] } }));
  await page.route('**/api/wall?view=queue', route => route.fulfill({ json: {} }));
  await page.route('**/api/listings**', route => route.fulfill({ json: { listings: [] } }));
  await page.route('**/api/creator-profile', route => route.fulfill({ json: { profile: { name: 'Ana', public: true }, id: userId } }));
  await page.route('**/api/creator-profile?action=claim', route => { claim = route.request().postDataJSON(); return route.fulfill({ json: { handle: claim.handle, id: userId, profile: {} } }); });
  await page.goto(base + '/submit');
  const card = page.locator('[data-claim-profile]');
  await expect(card).toBeVisible();
  await card.getByLabel('Your @handle').fill('ana_builds');
  await expect(card.locator('[data-handle-status]')).toContainText('is available');
  await card.getByText('Add your socials').click();
  await card.getByLabel('Instagram handle').fill('ana.builds');
  await card.getByRole('button', { name: 'Save my @handle' }).click();
  await expect(card.getByRole('heading', { name: 'You’re @ana_builds' })).toBeVisible();
  await expect(card.getByRole('link', { name: 'View your profile →' })).toHaveAttribute('href', '/@ana_builds');
  expect(claim).toEqual({ handle: 'ana_builds', socials: { instagram: 'ana.builds' } });
});

test('makers who already have a handle are not asked again', async ({ page }) => {
  await signedIn(page);
  await page.route('**/api/wall?view=account', route => route.fulfill({ json: { wallet: 0, listings: [] } }));
  await page.route('**/api/wall?view=queue', route => route.fulfill({ json: {} }));
  await page.route('**/api/listings**', route => route.fulfill({ json: { listings: [] } }));
  await page.route('**/api/creator-profile', route => route.fulfill({ json: { profile: { name: 'Ana', handle: 'ana_builds', public: true }, id: userId } }));
  await page.goto(base + '/submit');
  await expect(page.locator('[data-submit-form]')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[data-claim-profile]')).toBeHidden();
});

test('The Floor shows each maker as an avatar and @handle that opens their profile', async ({ page }) => {
  const listing = (name: string, i: number, maker: object) => ({
    id: 'w' + i, slug: name.toLowerCase(), name, tagline: 'An indie tool', url: 'https://example.com', logo_url: null, rank: i + 1,
    total_points: 20 - i, today_points: 1, purchased: 10, earned: 4, subscription: 0, badge: 0, status: 'active', owned: false, category_slug: 'ai', maker,
  });
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/wall' && !url.searchParams.get('view')) return route.fulfill({ json: { sponsors: [], activity: [], listings: [
      listing('Fieldnotes', 0, { handle: 'ana_builds', name: 'Ana', url: '/@ana_builds' }),
      listing('Shippy', 1, { handle: 'maker-1a2b3c4d', name: 'Digivated maker' }),
    ] } });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto(base + '/');
  const linked = page.locator('.wall-row a.wall-handle');
  await expect(linked).toHaveCount(1);
  await expect(linked).toHaveText(/@ana_builds$/);
  await expect(linked).toHaveAttribute('href', '/@ana_builds');
  await expect(linked.locator('.wall-icon')).toBeVisible();
  // A maker with no public profile is shown, but never as a dead link.
  await expect(page.locator('.wall-row span.wall-handle')).toHaveText(/@maker-1a2b3c4d$/);
});

test('a profile page shows its @handle under the name', async ({ page }) => {
  const id = 'e89d2693-ace8-4e03-a1a5-b853ecade2ba';
  await page.route('**/api/wall?view=maker*', route => route.fulfill({ json: { listings: [] } }));
  await page.route('**/api/creator-profile*', route => {
    if (new URL(route.request().url()).searchParams.get('action') === 'posts') return route.fulfill({ json: { posts: [], next: null } });
    return route.fulfill({ json: { profile: { name: 'Ana Maker', handle: 'ana_builds', bio: 'Builds things' }, projects: [], followers: 0, following: false, ownProfile: false } });
  });
  await page.goto(base + '/creator?id=' + id);
  await expect(page.locator('#creator-handle')).toHaveText('@ana_builds');
  await expect(page.locator('#creator-title')).toHaveText('Ana Maker');
});
