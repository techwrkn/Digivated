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

async function signedIn(page: Page, profile: object | null = { name: 'Ana', handle: 'ana_builds', public: true }) {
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
    if (url.pathname === '/api/project-account') return route.fulfill({ json: action === 'config' ? { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture' } : { email, submissions: [] } });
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

test('when a page cannot be read, the maker keeps what they typed and can carry on', async ({ page }) => {
  await signedIn(page);
  await page.goto(base + '/submit');
  const form = page.locator('[data-submit-form]');
  await form.locator('[name=name]').fill('Driftwood');
  await page.locator('#submit-url').fill('https://driftwood.example');
  await page.locator('.wall-fill button').first().click();
  await expect(page.locator('.wall-fill')).toContainText('could not be read');
  await expect(form.locator('[name=name]')).toHaveValue('Driftwood');
  await expect(form.locator('[name=name]')).toBeEditable();
});
