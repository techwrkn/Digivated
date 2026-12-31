import { expect, test } from '@playwright/test';

const base = 'http://127.0.0.1:4321';
const id = '44444444-4444-4444-8444-444444444444';
const NETWORK = 'https://network.example/consent';

/** A signed-in maker, a stand-in for Supabase, and a stand-in for the network's own sign-in page. */
async function room(page, { profile = null as any, connected = {} as any, answer = '#access_token=second.session.token&token_type=bearer', manual = true } = {}) {
  const user = { id, email: 'maker@example.com', email_confirmed_at: new Date().toISOString() };
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const token = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ sub: id, email: user.email, exp: expires })).toString('base64url'), 'fixture'].join('.');
  const state = { profile, connected, posts: [] as any[], returnTo: '', signedOut: '', token };
  await page.addInitScript(({ token, user, expires }) => { if (!sessionStorage.getItem('in')) { sessionStorage.setItem('in', '1'); localStorage.setItem('sb-fixture-auth-token', JSON.stringify({ access_token: token, refresh_token: 'fixture', expires_at: expires, expires_in: 3600, token_type: 'bearer', user })); } }, { token, user, expires });
  await page.route('https://fixture.supabase.co/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/identities/authorize')) {
      if (!manual) return route.fulfill({ status: 404, json: { code: 404, error_code: 'manual_linking_disabled', msg: 'Manual linking is disabled' } });
      state.returnTo = url.searchParams.get('redirect_to')!;
      return route.fulfill({ json: { url: NETWORK } });
    }
    if (url.pathname.endsWith('/logout')) { state.signedOut = route.request().headers().authorization; return route.fulfill({ status: 204, body: '' }); }
    return route.fulfill({ json: user });
  });
  await page.route(NETWORK, route => route.fulfill({ status: 302, headers: { location: state.returnTo + answer } }));
  await page.route('**/api/**', route => {
    const request = route.request(), url = new URL(request.url()), action = url.searchParams.get('action');
    if (url.pathname === '/api/project-account') return route.fulfill({ json: action === 'config' ? { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture' } : { email: user.email } });
    if (url.pathname !== '/api/creator-profile') return route.fulfill({ json: { listings: [], projects: [] } });
    if (request.method() === 'POST') {
      const body = request.postDataJSON();
      state.posts.push({ action, ...body });
      if (action === 'connect' && body.network === 'bluesky') {
        if (!body.returned) { state.returnTo = base + '/connect'; return route.fulfill({ json: { start: true, url: NETWORK } }); }
        const url = 'https://bsky.app/profile/ana.bsky.social';
        state.connected = { bluesky: { url, name: '@ana.bsky.social' } };
        state.profile.socialLinks = [url];
        return route.fulfill({ json: { profile: { social: '', github: '', linkedin: '', socialLinks: [url] }, connected: state.connected, name: '@ana.bsky.social' } });
      }
      if (action === 'connect' && body.returned) {
        state.connected = { github: { url: 'https://github.com/ana-dev', name: '@ana-dev' } };
        if (state.profile) state.profile.github = 'https://github.com/ana-dev';
        return route.fulfill({ json: { profile: state.profile && { social: '', github: 'https://github.com/ana-dev', linkedin: '', socialLinks: [] }, connected: state.connected, name: '@ana-dev' } });
      }
      return route.fulfill({ json: action === 'connect' ? { start: true } : { profile: state.profile, id } });
    }
    if (url.searchParams.get('id')) return route.fulfill({ json: { profile: { ...state.profile, id, connected: state.connected }, projects: [], ownProfile: true } });
    return route.fulfill({ json: { profile: state.profile, id, role: 'maker', connected: state.connected } });
  });
  return state;
}
const saved = { name: 'Ana', bio: 'Hi', hasLogo: true, public: true, socialLinks: [] };
const stillSignedIn = (page, state) => page.evaluate(token => localStorage.getItem('sb-fixture-auth-token')?.includes(token), state.token);

for (const width of [390, 1280]) test(`one tap links GitHub and comes back with it on the profile at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 850 });
  const state = await room(page, { profile: { ...saved } });
  await page.goto(base + '/dashboard?tab=profile');
  await page.locator('[data-links-option] summary').click();
  const socials = page.locator('#creator-profile-form [data-socials]');
  await page.locator('#creator-profile-form [name=headline]').fill('Half typed');
  await socials.getByRole('button', { name: 'GitHub' }).click();
  await expect(page.getByRole('heading', { name: 'Linked as @ana-dev' })).toBeVisible();
  // What came back in the address is gone at once, and the extra session it opened is closed.
  expect(page.url()).toBe(base + '/connect');
  await page.waitForURL('**/dashboard?tab=profile');
  await expect(socials.getByRole('button', { name: 'GitHub @ana-dev' })).toHaveClass(/is-proven/);
  await expect(socials.getByRole('status')).toHaveText('Linked as @ana-dev.');
  // Unsaved typing from before is still there and does not undo the link.
  await expect(page.locator('#creator-profile-form [name=headline]')).toHaveValue('Half typed');
  await expect(page.locator('#creator-profile-form [name=github]')).toHaveValue('https://github.com/ana-dev');
  expect(state.returnTo).toBe(base + '/connect?with=github&back=dashboard');
  expect(state.signedOut).toBe('Bearer second.session.token');
  expect(await stillSignedIn(page, state)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('from your own page it returns to the open editor, and everyone sees the tick', async ({ page }) => {
  await room(page, { profile: { ...saved } });
  await page.goto(base + '/creator?id=' + id);
  await page.getByRole('button', { name: 'Link your socials' }).click();
  await page.getByRole('dialog', { name: 'Edit profile' }).getByRole('button', { name: 'GitHub' }).click();
  await page.waitForURL('**/creator?id=*');
  const dialog = page.getByRole('dialog', { name: 'Edit profile' });
  await expect(dialog.getByRole('button', { name: 'GitHub @ana-dev' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('link', { name: 'GitHub: @ana-dev, verified (opens a new tab)' })).toHaveAttribute('href', 'https://github.com/ana-dev');
  await expect(page.getByRole('button', { name: 'Link your socials' })).toBeHidden();
});

test('a network we ask ourselves hands its one-time code to the server and nowhere else', async ({ page }) => {
  const state = await room(page, { profile: { ...saved }, answer: '?iss=https%3A%2F%2Fbsky.social&state=bluesky.dashboard.abc&code=one-time' });
  await page.goto(base + '/dashboard?tab=profile');
  await page.locator('[data-links-option] summary').click();
  const socials = page.locator('#creator-profile-form [data-socials]');
  await expect(socials.getByRole('button', { name: 'Bluesky' })).toContainText('Connect');
  await socials.getByRole('button', { name: 'Bluesky' }).click();
  await expect(page.getByRole('heading', { name: 'Linked as @ana.bsky.social' })).toBeVisible();
  expect(page.url()).toBe(base + '/connect');
  await page.waitForURL('**/dashboard?tab=profile');
  await expect(socials.getByRole('button', { name: 'Bluesky @ana.bsky.social' })).toHaveClass(/is-proven/);
  expect(state.posts.at(-1)).toMatchObject({ action: 'connect', network: 'bluesky', returned: true, grant: 'one-time', state: 'bluesky.dashboard.abc', issuer: 'https://bsky.social' });
  expect(await stillSignedIn(page, state)).toBe(true);
});

test('saying no at the network changes nothing and keeps you signed in', async ({ page }) => {
  const state = await room(page, { profile: { ...saved }, answer: '&error=access_denied&error_description=The+user+denied+access#error=access_denied&error_description=The+user+denied+access' });
  await page.goto(base + '/dashboard?tab=profile');
  await page.locator('[data-links-option] summary').click();
  const socials = page.locator('#creator-profile-form [data-socials]');
  await socials.getByRole('button', { name: 'GitHub' }).click();
  await expect(socials.getByRole('status')).toHaveText('You came back before linking GitHub. Nothing changed.');
  await expect(socials.locator('.is-linked')).toHaveCount(0);
  expect(state.posts.filter(post => post.returned)).toHaveLength(0);
  expect(await stillSignedIn(page, state)).toBe(true);
});

test('when one tap is switched off the same tile takes a name', async ({ page }) => {
  await room(page, { manual: false });
  await page.goto(base + '/dashboard?tab=profile');
  await page.locator('[data-links-option] summary').click();
  const form = page.locator('#creator-profile-form'), socials = form.locator('[data-socials]');
  await socials.getByRole('button', { name: 'GitHub' }).click();
  await expect(socials.getByText('GitHub can’t link by itself right now.')).toBeVisible();
  const field = socials.getByLabel('Your GitHub');
  await expect(field).toBeFocused();
  await field.fill('two words');
  await field.press('Enter');
  await expect(socials.getByRole('alert')).toHaveText('That doesn’t look like a GitHub name or link.');
  await field.fill('ana-dev');
  await field.press('Enter');
  await expect(socials.getByRole('button', { name: 'GitHub @ana-dev' })).toBeFocused();
  // No profile yet: the link waits in the form for its first save.
  await expect(socials.getByRole('status')).toHaveText('GitHub added. It goes live when you save your profile.');
  await expect(form.locator('[name=github]')).toHaveValue('https://github.com/ana-dev');
});

test('the first eight show, the rest open on ask, and a box opens right under its own line', async ({ page }) => {
  await room(page, { profile: { ...saved, socialLinks: ['https://twitch.tv/anadev'] } });
  await page.goto(base + '/dashboard?tab=profile');
  await page.locator('[data-links-option] summary').click();
  const socials = page.locator('#creator-profile-form [data-socials]'), lines = socials.locator('.social:visible');
  // A linked one always shows, even from the second half.
  await expect(socials.getByRole('button', { name: 'Twitch @anadev' })).toBeVisible();
  await expect(lines).toHaveCount(9);
  for (const name of ['X', 'YouTube']) {
    if (name === 'X') { await page.route('**/api/creator-profile?action=connect', route => route.fulfill({ status: 503, json: { error: 'Off' } })); }
    const line = socials.getByRole('button', { name, exact: false }).first();
    await line.click();
    const box = socials.getByLabel('Your ' + name);
    await expect(box).toBeFocused();
    expect(await box.evaluate((node, own) => node.closest('li')!.previousElementSibling!.contains(document.querySelector(`#creator-profile-form [data-social="${own}"]`)), name.toLowerCase())).toBe(true);
    await page.keyboard.press('Escape');
  }
  await socials.getByRole('button', { name: 'Show all 16' }).click();
  await expect(lines).toHaveCount(16);
  await expect(socials.getByRole('button', { name: 'Medium' })).toContainText('Add');
  await socials.getByRole('button', { name: 'Show fewer' }).click();
  await expect(lines).toHaveCount(9);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Escape closes only the open tile, and its box is never part of the form', async ({ page }) => {
  await room(page, { profile: { ...saved } });
  await page.goto(base + '/creator?id=' + id + '#edit');
  const dialog = page.getByRole('dialog', { name: 'Edit profile' });
  await dialog.getByRole('button', { name: 'TikTok' }).click();
  await expect(dialog.getByLabel('Your TikTok')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog.getByLabel('Your TikTok')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'TikTok' })).toBeFocused();
  await expect(dialog).toBeVisible();
});

test('/connect opened by itself goes to the profile, and search engines skip it', async ({ page }) => {
  await room(page, { profile: { ...saved } });
  const html = await (await page.request.get(base + '/connect')).text();
  expect(html).toContain('name="robots" content="noindex,nofollow"');
  expect(html).not.toContain('analytics.js');
  await page.goto(base + '/connect');
  await page.waitForURL('**/dashboard?tab=profile');
});
