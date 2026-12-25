import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { renderLaunch } from '../../server/launch-pages.mjs';
import { creatorPath } from '../../src/lib/public-slug.mjs';

const base = 'http://127.0.0.1:4321';
const date = '2026-11-23T12:00:00.000Z';
const maker = '7d0f2c1e-3b4a-4c5d-8e6f-1a2b3c4d5e6f';
const viewer = '4ad90c9b-5666-482d-899c-d0d3ef41ee46';
const path = '/projects/listing/fixture-maker-card';

async function open(page, width: number, signedIn: boolean) {
  await page.setViewportSize({ width, height: 900 });
  const html = await renderLaunch({
    id: 'fixture-product', path, name: 'What Did You Make?', creator: 'Bhaskar', category: 'Business & Operations',
    description: 'Submit a product and it goes on the board the same moment.', ctaUrl: 'https://example.com', ctaLabel: 'Visit project', date, gallery: [],
    maker: { id: maker, name: 'Bhaskar', headline: 'Indie maker', hasLogo: false },
  }, { template: readFileSync('server/generated/project.html', 'utf8') });
  await page.route('**/api/**', route => route.fulfill({ json: { ready: false, items: [], comments: [], next: null } }));
  if (signedIn) {
    const email = 'viewer@example.invalid', expires = Math.floor(Date.now() / 1000) + 3600;
    const user = { id: viewer, email, email_confirmed_at: date, role: 'authenticated', aud: 'authenticated' };
    const token = [Buffer.from('{"alg":"HS256"}').toString('base64url'), Buffer.from(JSON.stringify({ sub: viewer, email, exp: expires })).toString('base64url'), 'fixture'].join('.');
    await page.addInitScript(({ token, user, expires }) => { try { localStorage.setItem('sb-fixture-auth-token', JSON.stringify({ access_token: token, refresh_token: 'fixture', expires_at: expires, expires_in: 3600, token_type: 'bearer', user })); } catch {} }, { token, user, expires });
    await page.route('**/api/project-account?action=config', route => route.fulfill({ json: { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture' } }));
    await page.route('https://fixture.supabase.co/auth/v1/**', route => route.fulfill({ json: user }));
    await page.route('**/api/project-account?action=me', route => route.fulfill({ json: { email } }));
  }
  await page.route('**/api/creator-profile*', route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('action') === 'follow-status') return route.fulfill({ json: { following: [] } });
    if (url.searchParams.get('action') === 'follow') return route.fulfill({ json: { following: route.request().postDataJSON().operation === 'follow', followers: 13 } });
    return route.fulfill({ json: { profile: { name: 'Bhaskar', headline: 'Indie maker', role: 'maker' }, projects: [{}, {}], followers: 12 } });
  });
  await page.route(base + path, route => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto(base + path);
  return page.locator('[data-launch-maker]');
}

for (const width of [390, 1280]) {
  test(`project header shows the maker with a working Follow button at ${width}px`, async ({ page }) => {
    const card = await open(page, width, true);
    await expect(card.getByRole('link', { name: /Bhaskar/ }).first()).toHaveAttribute('href', creatorPath({ id: maker, name: 'Bhaskar' }));
    // Details shows the same maker as a small profile row that links to the profile.
    await expect(page.locator('.launch-byline a')).toHaveAttribute('href', creatorPath({ id: maker, name: 'Bhaskar' }));
    await expect(page.locator('.launch-creator-links').getByRole('link', { name: /Maker profile/ })).toBeVisible();
    await expect(card.locator('[data-maker-meta]')).toHaveText(/Indie maker.*12 followers.*2 projects/);
    const follow = card.getByRole('button', { name: 'Follow Bhaskar' });
    await expect(follow).toBeVisible();
    await follow.click();
    await expect(card.getByRole('button', { name: 'Unfollow Bhaskar' })).toHaveAttribute('aria-pressed', 'true');
    await expect(card.locator('[data-maker-meta]')).toContainText('13 followers');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('signed-out visitors are sent to log in from the maker Follow button', async ({ page }) => {
  const card = await open(page, 1280, false);
  await card.getByRole('button', { name: 'Follow Bhaskar' }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('projects without a public maker profile keep the plain byline', async ({ page }) => {
  const html = await renderLaunch({ id: 'x', path, name: 'Plain', creator: 'Someone', category: 'Apps', description: 'A project.', ctaUrl: 'https://example.com', ctaLabel: 'Visit project', date, gallery: [] },
    { template: readFileSync('server/generated/project.html', 'utf8') });
  expect(html).not.toContain('data-launch-maker');
  expect(html).toMatch(/<p class="launch-byline">By Someone(?: <span class="launch-domain">|<\/p>)/);
  expect(html).toContain('launch-maker--guest');
  expect(html).toContain('Not on Digivated yet');
});

test('guest launches still show a tidy maker card with their own link at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const html = await renderLaunch({ id: 'g', path, name: 'What Did You Make?', creator: 'Bhaskar', category: 'Business & Operations', description: 'A project.', ctaUrl: 'https://example.com', ctaLabel: 'Visit project', socialUrl: 'https://x.com/bhaskar', date, gallery: [] },
    { template: readFileSync('server/generated/project.html', 'utf8') });
  await page.route('**/api/**', route => route.fulfill({ json: { ready: false, items: [], comments: [], next: null } }));
  await page.route(base + path, route => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto(base + path);
  const card = page.locator('.launch-maker--guest');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Bhaskar');
  await expect(card.getByRole('link', { name: /Their profile/ })).toHaveAttribute('href', 'https://x.com/bhaskar');
  if (process.env.SHOTS) await page.screenshot({ path: '/tmp/mk/guest-390.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
