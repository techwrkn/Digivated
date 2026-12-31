import { test, expect, type Page } from '@playwright/test';

// @handles: chosen at sign-up, claimed from the submit page, shown on The Floor and on the profile.
const base = 'http://127.0.0.1:4321';
const userId = '4ad90c9b-5666-482d-899c-d0d3ef41ee46';

async function signedIn(page: Page, about: object = {}) {
  const email = 'maker@example.invalid', expires = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: userId, email, email_confirmed_at: '2026-10-23T00:00:00Z', role: 'authenticated', aud: 'authenticated', user_metadata: about };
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

test('creating an account asks for an email and password only', async ({ page }) => {
  await page.route('**/api/project-account**', route => route.fulfill({ json: { ready: false } }));
  await page.goto(base + '/login?mode=signup');
  await expect(page.locator('#login-email-form input:visible')).toHaveCount(2);
});

for (const width of [390, 1280]) test(`the maker step needs a photo, keeps its draft and saves in one go at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await signedIn(page);
  await mockAvailability(page);
  let claim: any = null;
  await page.route('**/api/creator-profile', route => route.fulfill({ json: { profile: null, id: userId } }));
  await page.route('**/api/creator-profile?action=provider-photo', route => route.fulfill({ json: { image: '' } }));
  await page.route('**/api/creator-profile?action=claim', route => { claim = route.request().postDataJSON(); return route.fulfill({ json: { handle: claim.handle, id: userId, profile: { name: claim.name, handle: claim.handle, hasLogo: true } } }); });
  await page.goto(base + '/welcome?next=%2Fsubmit');
  const step = page.locator('.maker-step');
  const handle = step.getByLabel('Your @handle'), hint = step.locator('[data-handle-status]');
  await step.getByLabel('Your name').fill('Ana Builds');
  await step.getByLabel('Headline').fill('I make tools for designers');
  await step.getByLabel('X or GitHub profile').fill('https://github.com/ana-dev');
  await handle.fill('taken_one');
  await expect(hint).toHaveText('That handle is taken.');
  await handle.fill('admin');
  await expect(hint).toHaveText('That handle is reserved.');
  await handle.fill('ab');
  await expect(hint).toHaveText('Use at least 3 characters.');
  await handle.fill('@Ana_Builds');
  await expect(handle).toHaveValue('ana_builds');
  await expect(hint).toContainText('is available');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.locator('main')).toContainText('Upload a photo or choose an icon');
  expect(claim).toBeNull();
  await page.reload();
  await expect(step.getByLabel('Your name')).toHaveValue('Ana Builds');
  await expect(handle).toHaveValue('ana_builds');
  await expect(hint).toContainText('is available');
  await step.locator('.maker-faces button').first().click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.locator('.wall-done')).toBeVisible();
  expect(claim).toMatchObject({ handle: 'ana_builds', name: 'Ana Builds', headline: 'I make tools for designers', socials: { github: 'https://github.com/ana-dev' } });
  expect(claim.image).toMatch(/^data:image\//);
});

test('someone who signed in with GitHub finds their name, username and picture filled in', async ({ page }) => {
  await signedIn(page, { full_name: 'Ana Müller', user_name: 'ana-builds' });
  await mockAvailability(page);
  await page.route('**/api/creator-profile', route => route.fulfill({ json: { profile: null, id: userId } }));
  await page.route('**/api/creator-profile?action=provider-photo', route => route.fulfill({ json: { image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' } }));
  await page.goto(base + '/welcome');
  await expect(page.getByLabel('Your name')).toHaveValue('Ana Müller');
  await expect(page.getByLabel('Your @handle')).toHaveValue('ana_builds');
  await expect(page.locator('.maker-photo-face img')).toBeVisible();
});

test('the submit page asks for the maker first when the profile is not ready', async ({ page }) => {
  await signedIn(page);
  await mockAvailability(page);
  await page.route('**/api/wall?view=account', route => route.fulfill({ json: { wallet: 0, listings: [] } }));
  await page.route('**/api/wall?view=queue', route => route.fulfill({ json: {} }));
  await page.route('**/api/listings**', route => route.fulfill({ json: { listings: [] } }));
  await page.route('**/api/creator-profile', route => route.fulfill({ json: { profile: { name: 'Ana', public: true }, id: userId } }));
  await page.goto(base + '/submit');
  const card = page.locator('[data-claim-profile]');
  await expect(card).toBeVisible();
  await expect(card.getByLabel('Your name')).toHaveValue('Ana');
});

test('makers who already have a handle are not asked again', async ({ page }) => {
  await signedIn(page);
  await page.route('**/api/wall?view=account', route => route.fulfill({ json: { wallet: 0, listings: [] } }));
  await page.route('**/api/wall?view=queue', route => route.fulfill({ json: {} }));
  await page.route('**/api/listings**', route => route.fulfill({ json: { listings: [] } }));
  await page.route('**/api/creator-profile', route => route.fulfill({ json: { profile: { name: 'Ana', handle: 'ana_builds', hasLogo: true, public: true }, id: userId } }));
  await page.goto(base + '/submit');
  await expect(page.locator('[data-submit-form]')).toBeHidden();
  await page.getByRole('button', { name: 'Enter details manually' }).click();
  await expect(page.locator('[data-submit-form]')).toBeVisible();
  await page.getByLabel('Website URL').fill('https://example.com');
  await page.getByLabel('Product name').fill('Fieldnotes');
  await page.locator('[data-submit-form] select[name=category]').selectOption('productivity');
  await page.locator('[data-submit-form]').getByLabel('Tagline').fill('Keep track of what you learn');
  await page.locator('[data-logo-input]').setInputFiles({
    name: 'logo.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64'),
  });
  await expect(page.locator('[data-logo-preview] img')).toBeVisible();
  await page.getByRole('button', { name: 'Review launch' }).click();
  await expect(page.getByRole('heading', { name: 'Review and launch' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit details' }).click();
  await expect(page.getByLabel('Product name')).toHaveValue('Fieldnotes');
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
