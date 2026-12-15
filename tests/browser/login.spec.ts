import { test, expect, type Page } from '@playwright/test';

test('login entry point exposes sign-in and sign-up email flows', async ({ page }) => {
  await page.route('**/api/project-account?action=config', route => route.fulfill({ json: { ready: false } }));
  await page.goto('http://127.0.0.1:4321/');
  await expect(page.locator('.drawer-toggle')).toBeHidden();
  const loginLink = page.locator('.topbar').getByRole('link', { name: 'Sign in', exact: true });
  await expect(loginLink).toHaveAttribute('href', '/login');
  await loginLink.click();
  await expect(page).toHaveURL(/\/login\/?$/);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await page.getByRole('link', { name: 'Browse featured projects' }).click();
  await expect(page).toHaveURL(/\/discover\?view=featured$/);
  await expect(page.getByRole('button', { name: /^Featured$/ })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('http://127.0.0.1:4321/login');
  // Stripe-style card: mode switches from the link at the bottom of the card; the tab state still tracks it.
  await expect(page.locator('#login-tab-signin')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#login-switch-button').click();
  await expect(page.locator('#login-tab-signup')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#login-switch-button')).toHaveText('Sign in');
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  await expect(page.locator('#login-submit')).toHaveText('Create account');
  await expect(page.getByText('Account sign-in is temporarily unavailable.')).toBeVisible();
});

async function seedMember(page: Page) {
  const email = 'verified-builder-with-a-long-account-name@example.invalid';
  const user = { id: '4ad90c9b-5666-482d-899c-d0d3ef41ee46', email, email_confirmed_at: '2026-10-23T00:00:00Z', role: 'authenticated', aud: 'authenticated' };
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const token = [Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url'), Buffer.from(JSON.stringify({ sub: user.id, email, exp: expires, amr: [{ method: 'magiclink' }] })).toString('base64url'), 'fixture'].join('.');
  await page.addInitScript(({ token, user, expires }) => {
    if (sessionStorage.getItem('login-fixture-seeded')) return;
    sessionStorage.setItem('login-fixture-seeded', '1');
    localStorage.setItem('sb-fixture-auth-token', JSON.stringify({ access_token: token, refresh_token: 'fixture', expires_at: expires, expires_in: 3600, token_type: 'bearer', user }));
  }, { token, user, expires });
  await page.route('**/api/project-account?action=config', route => route.fulfill({ json: { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture' } }));
  await page.route('**/api/project-account?action=me', route => route.fulfill({ json: { email } }));
  return { email, user };
}

test('sign-in returns members to Community and preserves the introduction prompt', async ({ page }) => {
  const { user } = await seedMember(page);
  await page.route('https://fixture.supabase.co/auth/v1/**', route => route.fulfill({ json: user }));
  const base = 'http://127.0.0.1:4321';
  for (const next of ['/community', '/threads/new?forum=introductions&starter=intro-hello']) {
    await page.goto(base + '/login?next=' + encodeURIComponent(next));
    await expect(page).toHaveURL(base + next);
  }
  await expect(page.locator('input[name="title"]')).toHaveValue('Hi, I am building ');
});

test('verified account keeps notifications, menu, welcome, and sign-out usable at both layouts', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { email, user } = await seedMember(page);
  let profileResponseReady: Promise<void> | undefined;
  await page.route('**/api/creator-profile', async route => {
    await profileResponseReady;
    return route.fulfill({ json: { id: user.id, profile: { name: 'Test maker', public: true } } });
  });

  let submissionsAvailable = false;
  await page.route('**/api/project-account', route => submissionsAvailable ? route.fulfill({ json: { email, submissions: [] } }) : route.fulfill({ status: 503, json: { error: 'Submissions unavailable.' } }));
  let avatarStatus = 200;
  let avatarResponseReady: Promise<void> | undefined;
  await page.route('**/api/creator-profile?action=avatar', async route => {
    const status = avatarStatus;
    await avatarResponseReady;
    return route.fulfill(status === 200 ? {
      contentType: 'image/png',
      body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3foAAAAASUVORK5CYII=', 'base64'),
    } : { status });
  });
  await page.route('https://fixture.supabase.co/auth/v1/**', route => route.fulfill({ json: user }));
  let resetEmail = '';
  await page.route('https://fixture.supabase.co/auth/v1/recover**', route => {
    resetEmail = route.request().postDataJSON().email;
    return route.fulfill({ json: {} });
  });
  let weeklySubscribed = false;
  await page.route('**/api/return-emails?*', route => {
    const action = new URL(route.request().url()).searchParams.get('action');
    if (action !== 'status') weeklySubscribed = action === 'on';
    return route.fulfill({ json: { subscribed: weeklySubscribed, available: true } });
  });
  await page.route('**/api/notifications?action=list', route => route.fulfill({ json: { items: [] } }));
  await page.route('**/api/feedback-points?action=me', route => route.fulfill({ json: { total: 12, week: 4 } }));
  await page.goto('http://127.0.0.1:4321/discover?view=featured&signed_in=1');
  const menu = page.getByRole('button', { name: `Account menu for ${email}` });
  await expect(menu).toBeVisible();
  await page.setViewportSize({ width: 320, height: 900 });
  const bar = (await page.locator('.topbar').boundingBox())!;
  const siteMenu = (await page.locator('.drawer-toggle').boundingBox())!;
  const submit = (await page.locator('.topbar-submit').boundingBox())!;
  expect(siteMenu.x).toBeGreaterThanOrEqual(bar.x);
  expect(submit.x + submit.width).toBeLessThanOrEqual(bar.x + bar.width + 1);
  await page.setViewportSize({ width: 390, height: 900 });
  const avatar = page.locator('#header-account-avatar');
  await expect(avatar.locator('img')).toBeVisible();
  avatarStatus = 503;
  let releaseAvatarResponse!: () => void;
  avatarResponseReady = new Promise(resolve => { releaseAvatarResponse = resolve; });
  const refresh = page.waitForResponse('**/api/creator-profile?action=avatar');
  try {
    await page.reload();
    await expect(avatar.locator('img')).toBeVisible();
  } finally {
    releaseAvatarResponse();
    avatarResponseReady = undefined;
  }
  await refresh;
  await expect(avatar.locator('img')).toBeVisible();
  avatarStatus = 204;
  await page.evaluate(() => document.dispatchEvent(new Event('digivated:profile-logo-updated')));
  await expect(avatar).toHaveText('V');
  await page.locator('#header-notifications-link').click();
  const notifications = page.getByRole('dialog', { name: 'Notifications', exact: true });
  await expect(notifications).toContainText('You’re all caught up.');
  await expect(page).toHaveURL(/\/discover\?/);
  await page.keyboard.press('Escape');
  await expect(notifications).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
  const sidebar = page.locator('.topbar');
  await expect(sidebar.getByRole('button', { name: `Account menu for ${email}` })).toBeVisible();
  await page.locator('#header-notifications-link').click();
  await expect(notifications).toContainText('You’re all caught up.');
  expect((await notifications.boundingBox())!.x).toBeGreaterThanOrEqual(0);
  await page.keyboard.press('Escape');
  await expect(notifications).toBeHidden();
  await menu.click();
  const accountMenu = page.getByRole('menu');
  await expect(accountMenu).toBeVisible();
  const topbar = (await sidebar.boundingBox())!;
  const panel = (await accountMenu.boundingBox())!;
  // The menu drops down from the top bar and stays on screen.
  expect(panel.y).toBeGreaterThanOrEqual(topbar.y + topbar.height - 8);
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(1440);
  await expect(accountMenu).toContainText(email);
  await expect(accountMenu.getByRole('menuitem', { name: 'Inbox' })).toHaveCount(0);
  await expect(accountMenu).toHaveCSS('position', 'absolute');
  await expect(accountMenu.locator('#header-account-email')).toHaveAttribute('title', email);
  await page.setViewportSize({ width: 1120, height: 430 });
  await accountMenu.getByRole('menuitem', { name: 'Sign out' }).scrollIntoViewIfNeeded();
  await expect(accountMenu.getByRole('menuitem', { name: 'Sign out' })).toBeInViewport();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('menuitem', { name: 'My launches' }).click();
  await expect(page.locator('#account-state')).toContainText(`You're logged in as ${email}.`);
  await expect(page.locator('#creator-profile-link')).toHaveAttribute('href', `/creator?id=${user.id}`);
  await expect(page.locator('#account-submissions')).toContainText('Submissions unavailable.');
  await expect(page.locator('main').getByRole('link', { name: /Feedback Points/ })).toHaveAttribute('href', '/points');
  await page.goto('http://127.0.0.1:4321/points');
  const points = page.locator('main [data-feedback-points]');
  await expect(points.locator('[data-points-total]')).toHaveText('12');
  await expect(points.locator('[data-points-signin]')).toBeHidden();
  await expect(points.locator('[data-points-recent]')).toHaveText('4');
  await expect(points.getByRole('link', { name: 'Find projects to review' })).toHaveAttribute('href', '/discover?sort=needs');
  if (process.env.DIGIVATED_REPUTATION === '1') {
    await expect(points.locator('[data-points-boost]')).toHaveText('Contributor');
    await expect(points.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '10');
    await expect(points.getByRole('heading', { name: 'Achievements' })).toBeVisible();
  } else {
    await expect(points.locator('[data-points-boost]')).toHaveText('+0');
    await points.getByRole('button', { name: 'Show example boost' }).click();
    await expect(points.locator('[data-points-demo-list] li').first()).toContainText('Project B');
    await points.getByRole('button', { name: 'Reset example' }).click();
    await expect(points.locator('[data-points-demo-list] li').first()).toContainText('Project A');
  }
  await page.goto('http://127.0.0.1:4321/dashboard');
  await expect(page.getByRole('button', { name: 'Retry loading projects' })).toBeVisible();
  submissionsAvailable = true;
  await page.getByRole('button', { name: 'Retry loading projects' }).click();
  await expect(page.getByText('No launches yet')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 900 });
  let releaseProfile!: () => void;
  profileResponseReady = new Promise(resolve => { releaseProfile = resolve; });
  try {
    await page.reload();
    const tabs = page.getByRole('tablist', { name: 'Dashboard sections' });
    await tabs.getByRole('tab', { name: 'Profile' }).click();
    await expect(page.getByText('Loading your profile…')).toBeVisible();
    await expect(page.getByLabel('Display name')).toBeHidden();
    await expect(tabs.getByRole('tab', { name: 'Settings' })).toBeInViewport();
    const before = await tabs.boundingBox();
    await tabs.getByRole('tab', { name: 'Settings' }).click();
    await expect(page.getByRole('button', { name: 'Get weekly emails' })).toBeVisible();
    const after = await tabs.boundingBox();
    expect(after?.y).toBe(before?.y);
  } finally {
    releaseProfile();
    profileResponseReady = undefined;
  }
  await page.setViewportSize({ width: 390, height: 900 });
  const account = page.getByRole('tablist', { name: 'Dashboard sections' });
  await expect(account.getByRole('tab')).toHaveText(['Overview', 'Analytics', 'Profile', 'Settings']);
  await account.getByRole('tab', { name: 'Settings' }).click();
  await expect(account.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'true');
  const settings = page.getByRole('tabpanel', { name: 'Settings' });
  await expect(settings.getByRole('heading', { name: 'Account settings' })).toBeVisible();
  await expect(settings.getByRole('link', { name: 'View recent activity' })).toHaveAttribute('href', '/notifications#notification-activity');
  await expect(settings.getByRole('link', { name: 'Manage notifications' })).toHaveAttribute('href', '/notifications#notification-preferences');
  await expect(settings.getByRole('link', { name: 'Open inbox' })).toHaveCount(0);
  await settings.getByRole('button', { name: 'Get weekly emails' }).click();
  await expect(settings.getByRole('button', { name: 'Stop weekly emails' })).toBeVisible();
  await settings.getByRole('button', { name: 'Stop weekly emails' }).click();
  await expect(settings.getByRole('button', { name: 'Get weekly emails' })).toBeVisible();
  await settings.getByRole('button', { name: 'Email me a reset link' }).click();
  await expect(settings.getByText('Check your inbox', { exact: false })).toBeVisible();
  expect(resetEmail).toBe(email);
  await menu.click();
  await expect(accountMenu.getByRole('menuitem', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
  await expect(accountMenu).toHaveCSS('position', 'absolute');
  await accountMenu.getByRole('menuitem', { name: 'Settings' }).press('Escape');
  await expect(accountMenu).toBeHidden();

  let preferences = { enabled: true, emailEnabled: false, feedback: true, reply: true, upvote: true, launch: true, award: true, follow: true };
  let rejectSave = false;
  let unread = 1;
  await page.route('**/api/notifications?action=list', route => route.fulfill({ json: {
    preferences, unread, approvals: [],
    items: [{ id: user.id, type: 'feedback', href: '/projects/listing/example#feedback', title: 'New project feedback', unread: !!unread, createdAt: new Date().toISOString() }],
  } }));
  await page.route('**/api/notifications?action=preferences', route => {
    if (rejectSave) return route.fulfill({ status: 503, json: { error: 'Please try again.' } });
    preferences = { ...preferences, ...route.request().postDataJSON().preferences };
    return route.fulfill({ json: { preferences } });
  });
  await page.route('**/api/notifications?action=read-all', route => {
    unread = 0;
    return route.fulfill({ json: { ok: true } });
  });
  await settings.getByRole('link', { name: 'Manage notifications' }).click();
  await expect(page).toHaveURL(/\/notifications#notification-preferences$/);
  const notificationSettings = page.getByRole('region', { name: 'Notification settings' });
  await expect(notificationSettings.getByRole('heading')).toBeInViewport();
  const sections = page.getByRole('navigation', { name: 'Notifications sections' });
  await expect(sections.getByRole('link', { name: 'Activity' })).toHaveAttribute('href', '#notification-activity');
  await expect(sections.getByRole('link', { name: 'Preferences' })).toHaveAttribute('href', '#notification-preferences');
  await expect(notificationSettings.getByRole('switch', { name: 'Activity alerts' })).toBeChecked();
  const emailAlerts = notificationSettings.getByRole('checkbox', { name: 'Email me activity alerts' });
  await emailAlerts.check();
  await expect(notificationSettings.getByRole('status')).toHaveText('Preferences saved.');
  await page.reload();
  await expect(emailAlerts).toBeChecked();
  rejectSave = true;
  await emailAlerts.click();
  await expect(notificationSettings.getByRole('status')).toHaveText('Please try again.');
  await expect(emailAlerts).toBeChecked();
  rejectSave = false;
  const activityAlerts = notificationSettings.getByRole('switch', { name: 'Activity alerts' });
  await activityAlerts.click();
  await expect(notificationSettings.getByRole('status')).toHaveText('Preferences saved.');
  await expect(emailAlerts).toBeDisabled();
  await expect(notificationSettings.getByRole('checkbox', { name: 'Weekly podium' })).toBeDisabled();
  await expect(notificationSettings.getByText('Project updates stay on.')).toBeVisible();
  await activityAlerts.click();
  await expect(emailAlerts).toBeEnabled();
  await expect(emailAlerts).toBeChecked();
  await page.setViewportSize({ width: 1440, height: 900 });
  const recent = page.getByRole('region', { name: 'Recent activity' });
  await recent.getByRole('tab', { name: 'All' }).press('ArrowRight');
  await expect(recent.getByRole('tab', { name: 'Unread' })).toBeFocused();
  await expect(recent.getByRole('tabpanel')).toContainText('New project feedback');
  await recent.getByRole('button', { name: 'Mark all read' }).click();
  await expect(recent.getByRole('tabpanel')).toContainText('No unread notifications.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto('http://127.0.0.1:4321/dashboard?tab=settings');
  await page.locator('#account-sign-out').click();
  await expect(page).toHaveURL(/\/login\/?$/);
  await expect(page.getByRole('link', { name: 'Sign in', exact: true }).first()).toBeVisible();
});

test('signup requests a code, recovers from a typo, and signs in only after verification', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const email = 'new@example.com';
  const password = 'ExamplePassword123!';
  let verified = false;
  let requests = 0;
  const attempts: string[] = [];
  await page.route('**/api/project-account?action=config', route =>
    route.fulfill({ json: { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture' } }));
  await page.route('**/api/project-account?action=signup', route => {
    const body = route.request().postDataJSON();
    if (!body.challenge) {
      expect(body).toEqual({ email });
      return route.fulfill({ status: 202, json: { challenge: 'challenge-' + ++requests } });
    }
    expect(body).toMatchObject({ challenge: 'challenge-2', email, password });
    attempts.push(body.code);
    if (body.code !== '123456') return route.fulfill({ status: 400, json: { error: 'That code is incorrect or expired.' } });
    verified = true;
    return route.fulfill({ status: 201, json: { ok: true } });
  });
  await page.route('https://fixture.supabase.co/auth/v1/token?grant_type=password', route => {
    expect(verified).toBe(true);
    const user = { id: '4ad90c9b-5666-482d-899c-d0d3ef41ee46', email };
    return route.fulfill({ json: { access_token: 'fixture', refresh_token: 'fixture', token_type: 'bearer', expires_in: 3600, user } });
  });
  await page.route('**/launch', route => route.fulfill({ body: 'Submission destination' }));
  await page.goto('http://127.0.0.1:4321/login?mode=signup&next=%2Fnew-launch');
  await expect(page.locator('#login-code-form')).toBeHidden();
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('#login-submit').click();
  await expect(page.locator('#login-email-form')).toBeHidden();
  await expect(page.locator('#login-code-email')).toHaveText(email);
  await expect(page.locator('#login-code')).toBeFocused();
  await expect(page.locator('#login-code-help')).toContainText('No email? Check your spam folder.');
  await expect(page.locator('#login-code')).toHaveAccessibleDescription(/Check your spam folder/);
  await page.getByRole('button', { name: 'Send a new code' }).click();
  await expect(page.locator('#login-status')).toContainText('We sent a new code');
  await page.locator('#login-code').fill('654321');
  await page.getByRole('button', { name: 'Verify and create account' }).click();
  await expect(page.locator('#login-status')).toContainText('incorrect or expired');
  await page.locator('#login-code').fill('123456');
  await page.getByRole('button', { name: 'Verify and create account' }).click();
  await expect(page).toHaveURL(/\/launch$/);
  expect(attempts).toEqual(['654321', '123456']);
});

for (const width of [390, 1440]) test(`a maker can polish a scheduled launch without changing its date or badge at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { email, user } = await seedMember(page);
  const id = 'scheduled-fixture';
  await page.route('https://fixture.supabase.co/auth/v1/**', route => route.fulfill({ json: user }));
  await page.route('**/api/creator-profile', route => route.fulfill({ json: { id: user.id, role: 'maker', profile: { name: 'Test maker', public: true } } }));
  await page.route('**/api/project-account', route => route.fulfill({ json: { email, submissions: [{
    id, status: 'pending', name: 'Orbit', date: '2026-12-12', url: 'https://example.com',
    scheduledDescription: 'A plain initial project description.',
    launch: { kind: 'free', scheduledAt: '2026-12-14T14:00:00.000Z', badgeVerifiedAt: '2026-12-12T14:00:00.000Z' },
  }] } }));
  const description = 'A clearer description for the Orbit launch.';
  await page.route('**/api/project-account?action=edit-scheduled-description', route => {
    expect(route.request().postDataJSON()).toEqual({ id, description });
    return route.fulfill({ json: { ok: true, description } });
  });
  await page.goto('http://127.0.0.1:4321/dashboard');
  const card = page.locator('#project-'+id);
  await expect(card.locator('[data-submission-state]')).toHaveText('Scheduled');
  await card.getByText('Edit launch description', { exact: true }).click();
  const field = card.getByRole('textbox', { name: 'Launch description' });
  await expect(field).toHaveValue('A plain initial project description.');
  await field.fill('A longer description for the launch. '.repeat(16));
  await expect(card.getByText('592 / 600')).toBeVisible();
  await expect.poll(() => field.evaluate(node => node.scrollHeight <= node.clientHeight + 1 &&
    node.clientWidth >= node.closest('details')!.clientWidth * .8)).toBe(true);
  await card.getByRole('button', {name:'Revert changes'}).click();
  await expect(field).toHaveValue('A plain initial project description.');
  await field.fill(description);
  await card.getByRole('button', {name:'Save description'}).click();
  await expect(card.getByText('Description saved. Your launch is still scheduled.')).toBeVisible();
  await expect(card.locator('[data-submission-state]')).toHaveText('Scheduled');
});

for (const width of [390,1440]) test(`Submit launch is easy to reach and opens the launch form at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto('http://127.0.0.1:4321/');
  const mobile=width<1024;
  const button=page.locator('.topbar-submit');
  await expect(button).toHaveAccessibleName('Submit launch');
  await expect(button).toHaveAttribute('href','/launch');
  await expect(button.locator('svg')).toBeVisible();
  if(mobile){
    await expect(page.locator('.tabbar a.is-submit')).toHaveAttribute('href','/launch');
    await page.locator('.drawer-toggle').click();
    await expect(page.locator('#explore-navigation').getByRole('link',{name:'Submit launch'})).toHaveAttribute('href','/launch');
    await page.getByRole('button',{name:'Close menu'}).click();
    await expect(page.locator('#explore-navigation')).toBeHidden();
  } else {
    await expect(page.locator('.side-nav').getByRole('link',{name:'Submit launch'})).toHaveAttribute('href','/launch');
  }
  // The homepage link box and the header button share the same primary style.
  const paint=(node:any)=>{const style=getComputedStyle(node);return {background:style.backgroundColor,color:style.color};};
  expect(await page.locator('.home-launch button[type="submit"]').evaluate(paint)).toEqual(await button.evaluate(paint));
  await page.keyboard.press('Tab');
  await button.focus();
  await expect(button).toHaveCSS('outline-style','solid');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('http://127.0.0.1:4321/launch');
});

test('email login can recover from an incorrect password and return to a launch',async({page})=>{
  const email='maker@example.invalid';
  await page.route('**/api/project-account?action=config',route=>route.fulfill({json:{ready:true,url:'https://fixture.supabase.co',key:'sb_publishable_fixture',google:true}}));
  await page.route('https://fixture.supabase.co/auth/v1/token?grant_type=password',route=>{
    const body=route.request().postDataJSON();
    if(body.password==='incorrect')return route.fulfill({status:400,json:{error_code:'invalid_credentials',message:'Invalid login credentials'}});
    expect(body.email).toBe(email);
    return route.fulfill({json:{access_token:'fixture',refresh_token:'fixture',token_type:'bearer',expires_in:3600,user:{id:'test',email}}});
  });
  await page.route('**/launch',r=>r.fulfill({body:'Submitted destination'}));
  await page.goto('http://127.0.0.1:4321/login?next=%2Flaunch');
  await expect(page.locator('#login-google')).toBeVisible();
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill('incorrect');
  await page.locator('#login-submit').click();
  await expect(page.locator('#login-status')).toContainText('don’t match');
  await page.locator('#login-password').fill('ExamplePassword123!');
  await page.locator('#login-submit').click();
  await expect(page).toHaveURL('http://127.0.0.1:4321/launch');
});

test('Google login can restart after a cancelled callback and preserves the requested destination',async({page})=>{
  const base='http://127.0.0.1:4321';
  await page.route('**/api/project-account?action=config',route=>route.fulfill({json:{ready:true,url:'https://fixture.supabase.co',key:'sb_publishable_fixture',google:true}}));
  await page.route('https://fixture.supabase.co/auth/v1/authorize**',route=>route.fulfill({body:'Google handoff'}));
  await page.goto(base+'/login?next=%2Flaunch#error=access_denied&error_description=cancelled');
  await expect(page.locator('#login-status')).toContainText('Google sign-in didn’t finish');
  await page.locator('#login-google').click();
  await page.waitForURL('https://fixture.supabase.co/auth/v1/authorize**');
  const query=new URL(page.url()).searchParams;
  expect(query.get('provider')).toBe('google');
  expect(query.get('redirect_to')).toBe(base+'/login?next=%2Flaunch');
});

test('privacy and terms offer a circular email link with an accessible name', async ({page})=>{
  await page.setViewportSize({width:320,height:800});
  await page.route('**/api/**',route=>route.fulfill({json:{ready:false}}));
  for (const path of ['/privacy','/terms']) {
    await page.goto('http://127.0.0.1:4321'+path);
    const link=page.getByRole('link',{name:'Email Digivated at techwrk@outlook.com'});
    await expect(link).toHaveAttribute('href','mailto:techwrk@outlook.com');
    await expect(link).toHaveCSS('border-radius','50%');
    await expect(link.locator('svg')).toBeVisible();
    const box=await link.boundingBox();
    expect(box?.width).toBe(44);
    expect(box?.height).toBe(44);
  }
});
