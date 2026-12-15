import { test, expect } from '@playwright/test';
const base = 'http://127.0.0.1:4321';
async function account(page, signedIn = true) {
  const email = 'builder@example.com', expires = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: 'submission-fixture', email, email_confirmed_at: new Date().toISOString() };
  const token = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ sub: user.id, email, exp: expires })).toString('base64url'), 'fixture'].join('.');
  if (signedIn) await page.addInitScript(({ token, user, expires }) => {
    localStorage.setItem('sb-fixture-auth-token', JSON.stringify({ access_token: token, refresh_token: 'fixture', expires_at: expires, expires_in: 3600, token_type: 'bearer', user }));
  }, { token, user, expires });
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    return route.fulfill({ json: url.pathname === '/api/project-account' ? (url.searchParams.get('action') === 'config' ? { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture' } : { email, submissions: [] }) : { ready: false, items: [], counts: {} } });
  });
  await page.route('https://fixture.supabase.co/**', route => route.fulfill({ json: user }));
}
// Current badge-first flow: keep error recovery coverage independent of historical
// promotional receipt fields and the retired dark workspace layout.
for (const width of [320, 390, 820, 1440]) test(`submission preserves a draft through a failed request at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await account(page);
  const reservedId = '123e4567-e89b-42d3-a456-426614174055';
  const profiles: unknown[] = [];
  await page.route('**/api/creator-profile**', route => {
    if (route.request().method() === 'POST') profiles.push(route.request().postDataJSON());
    return route.fulfill({ json: { id: 'submission-fixture', profile: width === 820 ? { name:'Existing', bio:'Saved bio' } : {} } });
  });
  const submissions: Record<string, unknown>[] = [];
  await page.route('**/api/submissions**', route => {
    if (route.request().method() !== 'POST') return route.fulfill({ json: { instant: null } });
    const body = route.request().postDataJSON();
    if (body.action === 'reserve-badge') return route.fulfill({ json: { id: reservedId, token: 'signed-fixture' } });
    if (body.action === 'plan') return route.fulfill({ json: { plan: 'free', limit: 1, used: 0, remaining: 1 } });
    submissions.push(body);
    return submissions.length === 1
      ? route.fulfill({ status: 503, json: { error: 'Please try again shortly.' } })
      : route.fulfill({ status: 201, json: width === 320
        ? { ok:true, id:reservedId, status:'pending', launch:{ instant:true, badge:'fixture' } }
        : { ok: true, id: reservedId, status: 'approved', pageUrl: '/projects/orbit' } });
  });
  await page.goto(base + '/launch');
  await page.getByRole('button', { name: 'Enter details manually' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('#sub-step-details')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  const form = page.locator('#project-form');
  for (const [name, value] of Object.entries({
    name: 'Orbit', url: 'https://example.com',
    description: 'A useful workspace for independent builders to organize their projects.', creator: 'Builder',
  })) await form.locator(`[name=${name}]`).fill(value);
  await form.locator('[name=category]').selectOption('Developer Tools');
  await page.getByText('Preview your public listing', { exact: true }).click();
  await expect(page.locator('[data-listing-name]')).toHaveText('Orbit');
  await expect(page.locator('[data-listing-domain]')).toHaveText('example.com');
  await expect(page.locator('[data-listing-category]')).toHaveText('Developer Tools');
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    canvas.getContext('2d')!.fillRect(0, 0, 64, 64);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.locator('#project-image').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') });
  await form.locator('[name=consent]').check();
  const submit = form.locator('button[type=submit]');
  await expect(submit).toHaveText('Verify badge & submit');
  await submit.click();
  await expect(page.locator('#submission-status')).toHaveText('Please try again shortly.');
  await expect(form.locator('[name=name]')).toHaveValue('Orbit');
  await expect(submit).toBeEnabled();
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({
    submissionType: 'directory', email: 'builder@example.com', reservedId,
    reservedToken: 'signed-fixture', verifyBadge: true, consent: true, launchNow: true,
  });
  expect(submissions[0].image).toBeTruthy();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await submit.click();
  if (width === 320) {
    const dialog = page.locator('#maker-welcome');
    await expect(dialog).toContainText('Badge still needed');
    await dialog.getByText('Go to badge').click();
    await expect(page.locator('#submission-badge-verify')).toBeVisible();
    await expect(page.locator('#submission-badge-dashboard')).toHaveAttribute('href','/dashboard#project-'+reservedId);
    expect(profiles).toEqual([]);
    expect(submissions).toHaveLength(2);
    return;
  }
  await expect(page.locator('#submission-status')).toContainText('Your project is live');
  await expect(page.locator('#submission-status a')).toHaveAttribute('href', '/projects/orbit');
  await expect(page.locator('#submission-badge')).toBeHidden();
  expect(submissions).toHaveLength(2);
  expect(submissions[1]).toEqual(submissions[0]);
  await expect(form.locator('[name=name]')).toHaveValue('');
  await expect(form.locator('[name=email]')).toHaveValue('builder@example.com');
  const welcome = page.locator('#maker-welcome');
  if (width !== 820) {
    await expect(welcome).toBeVisible();
    await expect(welcome.locator('[name=display]')).toHaveValue('Builder');
    await expect(welcome.locator('[name=bio]')).toHaveValue('Building Orbit');
    expect(await welcome.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (width === 390) {
      await welcome.getByText('Save public profile').click();
      await expect(page.locator('#submission-status')).toContainText('Profile saved');
      expect(profiles).toEqual([{name:'Builder',bio:'Building Orbit',website:'https://example.com'}]);
    } else await welcome.getByText('Maybe later').click();
  }
  await expect(welcome).toBeHidden();
  if (width !== 390) expect(profiles).toHaveLength(0);
  expect(submissions).toHaveLength(2);
});
test('signed-out visitors start with their link before the account step', async ({ page }) => {
  await account(page, false);
  await page.goto(base + '/launch');
  await expect(page.locator('#submission-details')).toBeVisible();
  await expect(page.locator('#submission-account-callout')).toBeVisible();
  await expect(page.locator('#launch-editor')).toBeHidden();
  await expect(page.locator('[data-launch-signin]')).toHaveAttribute('href', '/login?next=%2Flaunch');
});
