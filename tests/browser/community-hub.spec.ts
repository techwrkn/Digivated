import { test, expect, type Page } from '@playwright/test';

// Community: one feed of posts and launches, and the makers behind them.
const base = 'http://127.0.0.1:4321';
const id = (n: number) => `${n}`.repeat(8) + '-1111-4111-8111-111111111111';
const creator = (n: number) => '/creator?id=' + id(n);
const empty = { headline: 'Community member', bio: 'Part of the Digivated community.', role: 'maker', logoUrl: '/community-avatar.svg' };
const creators = [
  { ...empty, id: id(1), name: 'quietone' },
  { ...empty, id: id(2), name: 'handlemaker', handle: 'handlemaker' },
  { id: id(3), name: 'Rajkumar Thirunavukkarasu', headline: 'Maker of Third', bio: '', role: 'maker', logoUrl: '/api/creator-profile?logo=3', openTo: ['feedback', 'work'], reach: ['email'], path: '/creator/rajkumar' },
  { id: id(4), name: 'Bea Browser', headline: 'Trying new tools every week', bio: '', role: 'browser', logoUrl: '' },
  { id: id(5), name: 'Ada Maker', headline: 'Building a planner', bio: '', role: 'maker', logoUrl: '/api/creator-profile?logo=5', openTo: ['collaborators'], reach: ['x'] },
];
const listing = (rank: number, name: string, url: string, created_at: string) => ({ id: 'w' + rank, slug: name.toLowerCase(), name, tagline: `What ${name} does`, rank, total_points: 60 - rank, upvotes: rank, logo_url: '', created_at, maker: { name: 'x', url } });
const listings = [listing(1, 'First', '/@handlemaker', '2026-12-24T00:00:00Z'), listing(3, 'Third', creator(3), '2026-12-14T00:00:00Z')];
const post = { id: '66666666-6666-4666-8666-666666666666', slug: 'hello-1', forum: 'show', title: 'I shipped offline mode', excerpt: 'Tell me what breaks.', author: { name: 'Ada Maker', avatar: '', profileUrl: creator(5) }, createdAt: '2026-12-20T00:00:00Z', pinned: false, votes: 2, comments: 0 };

async function mock(page: Page, { signedIn = false, threads = [post] as object[], followed = [] as string[], onPost = (_: any): any => ({ status: 201, json: {} }) } = {}) {
  await page.route('**/api/**', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/wall?mode=all', route => route.fulfill({ json: { listings } }));
  await page.route('**/api/creator-profile*', route => {
    const query = new URL(route.request().url()).searchParams, action = query.get('action');
    if (query.get('logo')) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>' });
    if (action === 'discover') return route.fulfill({ json: { creators } });
    if (action === 'follow-status') return route.fulfill({ json: { following: followed } });
    if (query.get('id')) return route.fulfill({ json: { profile: { name: 'Rajkumar', email: 'raj@example.com' } } });
    return route.fulfill({ json: { profile: { id: id(5), name: 'Ada Maker', logoUrl: '/api/creator-profile?logo=5', openTo: ['collaborators'], website: '' } } });
  });
  await page.route('**/api/threads*', route => {
    if (route.request().method() === 'POST') return route.fulfill(onPost(route.request().postDataJSON()));
    const query = new URL(route.request().url()).searchParams, forum = query.get('forum'), words = query.get('q');
    return route.fulfill({ json: { threads: threads.filter((thread: any) => (!forum || thread.forum === forum) && (!words || thread.title.includes(words))), next: null, total: 1, counts: {} } });
  });
  if (signedIn) await signIn(page);
}
async function signIn(page: Page) {
  const user = { id: id(5), email: 'maker@example.com', email_confirmed_at: new Date().toISOString() }, expires = Math.floor(Date.now() / 1000) + 3600;
  const token = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ sub: user.id, email: user.email, exp: expires })).toString('base64url'), 'fixture'].join('.');
  await page.addInitScript(({ token, user, expires }) => localStorage.setItem('sb-fixture-auth-token', JSON.stringify({ access_token: token, refresh_token: 'fixture', expires_at: expires, expires_in: 3600, token_type: 'bearer', user })), { token, user, expires });
  await page.route('https://fixture.supabase.co/**', route => route.fulfill({ json: user }));
  await page.route('**/api/project-account*', route => route.fulfill({ json: new URL(route.request().url()).searchParams.get('action') === 'config' ? { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture' } : { email: user.email } }));
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const feed = (page: Page) => page.getByRole('list', { name: 'Posts and launches' });

for (const width of [320, 390, 1280]) test(`the feed mixes posts, launches and people to meet at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await mock(page);
  await page.goto(base + '/community');
  await expect(page.getByRole('heading', { level: 1, name: 'Community' })).toBeVisible();
  const items = feed(page);
  await expect(items.getByRole('link', { name: 'I shipped offline mode' })).toHaveAttribute('href', '/threads/hello-1');
  await expect(items.getByRole('link', { name: 'Reply', exact: true })).toHaveAttribute('href', '/threads/hello-1#replies');
  // A maker known only by a handle is introduced by the product; a named maker gets a card for it.
  await expect(items.locator('.is-launch').first()).toContainText('First');
  await expect(items.locator('.is-launch').first()).not.toContainText('handlemaker');
  await expect(items.locator('.is-launch').last()).toContainText('Rajkumar Thirunavukkarasu');
  await expect(items.locator('.lift-card')).toHaveAttribute('href', '/p/third');
  await expect(items.getByRole('link', { name: 'Give Third feedback' })).toHaveAttribute('href', '/p/third#reviews');
  await expect(page.getByRole('region', { name: 'Someone to meet' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Set up your profile' })).toHaveAttribute('href', '/dashboard?tab=profile');
  // One place in the menu, and the old address still arrives here.
  if (width < 1100) await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.locator('.wall-head nav:visible').getByRole('link', { name: 'Community' })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.wall-head nav:visible').getByRole('link', { name: 'Threads' })).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await page.goto(base + '/threads?forum=show');
  await expect(page).toHaveURL(/\/community\/?\?forum=show$/);
  await expect(page.getByLabel('Show', { exact: true })).toHaveValue('show');
  await expect(feed(page).locator('.is-launch')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a signed-in maker writes one line and it lands on top of the feed', async ({ page }) => {
  const sent: any[] = [];
  await mock(page, { signedIn: true, onPost: body => { sent.push(body); return { status: 201, json: { thread: { ...post, id: '77777777-7777-4777-8777-777777777777', slug: 'new-1', forum: body.forum, title: body.title, excerpt: body.body, votes: 0, createdAt: new Date().toISOString(), mine: true } } }; } });
  await page.goto(base + '/community');
  await expect(feed(page).locator('li').first()).toBeVisible();
  const box = page.getByRole('textbox', { name: 'Write a post' });
  await box.click();
  await page.getByRole('button', { name: 'Get feedback' }).click();
  await box.fill('Hey');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page.getByText('Say a little more so people can answer.')).toBeVisible();
  expect(sent).toEqual([]);
  await box.fill('What would you change on my pricing page?');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(feed(page).locator('li').first()).toContainText('What would you change on my pricing page?');
  await expect.poll(() => sent).toEqual([{ action: 'create', forum: 'feedback', title: 'What would you change on my pricing page?', body: '', company: '' }]);
  await expect(box).toHaveValue('');
  // Ada has a photo, says what she wants and can be reached, so there is nothing left to nudge her about.
  await expect(page.getByText('Get found by the right people')).toBeHidden();
});

test('an upvote on a launch is saved, and yours are already marked', async ({ page }) => {
  await mock(page, { signedIn: true });
  await page.route('**/api/wall?mode=all', route => {
    expect(route.request().headers().authorization).toMatch(/^Bearer /);
    return route.fulfill({ json: { listings: [{ ...listings[0], upvoted: true }, { ...listings[1], upvotes: 3 }] } });
  });
  const saved: any[] = [];
  await page.route('**/api/wall?view=upvote', route => { saved.push(route.request().postDataJSON()); return route.fulfill({ json: { upvoted: true, upvotes: 4 } }); });
  await page.goto(base + '/community');
  await expect(page.getByRole('button', { name: /Remove upvote from First/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Upvote Third, 3 upvotes' }).click();
  await expect(page.getByRole('button', { name: 'Remove upvote from Third, 4 upvotes' })).toBeVisible();
  await expect.poll(() => saved).toEqual([{ listing: 'w3', upvote: true }]);
});

test('signed-out words are kept through sign-in, and a refused post stays in the box', async ({ page }) => {
  await mock(page);
  await page.route('**/login*', route => route.fulfill({ contentType: 'text/html', body: '<title>Login</title>' }));
  await page.goto(base + '/community');
  const box = page.getByRole('textbox', { name: 'Write a post' });
  await box.fill('Looking for three people to test my app');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fcommunity$/);
  await mock(page, { signedIn: true, onPost: () => ({ status: 429, json: { error: 'You can start up to 5 threads a day. Please come back tomorrow.' } }) });
  await page.goto(base + '/community');
  await expect(box).toHaveValue('Looking for three people to test my app');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page.locator('[data-post-status]')).not.toBeEmpty();
  await expect(box).toHaveValue('Looking for three people to test my app');
});

for (const width of [390, 1280]) test(`makers are never blank rows, and can be filtered, found and written to at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await mock(page);
  await page.goto(base + '/community');
  await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: /^Makers/ }).click();
  await expect(page).toHaveURL(/view=makers/);
  const cards = page.getByRole('list', { name: 'Makers' }).locator(':scope > li');
  // People you can write to first, then by rank. The empty profile is counted, not listed.
  await expect(cards.locator('.mk-who strong')).toHaveText(['Rajkumar Thirunavukkarasu', 'Ada Maker', 'First', 'Bea Browser']);
  await expect(page.getByText('1 more person has joined and not introduced themselves yet.')).toBeVisible();
  await expect(cards.first()).not.toContainText('Maker of Third');
  await expect(cards.first().getByRole('link').first()).toHaveAttribute('href', '/creator/rajkumar');
  await expect(cards.nth(2)).toContainText('by handlemaker');
  await page.locator('[data-hub-filter]').click();
  await page.locator('#hub-options').getByRole('button', { name: 'Build with someone' }).click();
  await expect(cards).toHaveCount(1);
  await expect(page).toHaveURL(/for=collaborators/);
  await page.getByRole('button', { name: /^Clear filter/ }).click();
  await page.getByRole('searchbox', { name: 'Search Community' }).fill('quiet');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('quietone');
  await page.getByRole('searchbox', { name: 'Search Community' }).fill('zzz');
  await expect(page.locator('[data-makers-status]')).toContainText('No one matches');
  await page.getByRole('searchbox', { name: 'Search Community' }).fill('');
  await expect(cards).toHaveCount(4);
  expect(await fits(page)).toBe(true);
  await cards.first().getByRole('button', { name: /Get in touch/ }).click();
  await expect(page.getByRole('dialog', { name: 'Write to Rajkumar Thirunavukkarasu' })).toBeVisible();
});

test('following shows only people you follow, and signed out it says what to do', async ({ page }) => {
  await mock(page);
  await page.goto(base + '/community?forum=following');
  await expect(page.locator('[data-feed-status]')).toContainText('Sign in to see posts and launches from people you follow.');
  await mock(page, { signedIn: true, followed: [id(3)] });
  await page.goto(base + '/community?forum=following');
  await expect(feed(page).locator('li')).toHaveCount(1);
  await expect(feed(page).locator('li')).toContainText('Third');
});

test('one failing service never empties the page, and people who ask for less motion get none', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mock(page);
  await page.route('**/api/threads*', route => route.fulfill({ status: 503, json: {} }));
  await page.goto(base + '/community');
  await expect(feed(page).locator('.is-launch')).toHaveCount(2);
  await page.getByRole('button', { name: 'Next' }).click();
  const running = await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && Number(a.effect?.getComputedTiming().duration) > 50).map(a => (a as CSSAnimation).animationName));
  expect(running).toEqual([]);
  let attempts = 0;
  await page.route('**/api/creator-profile?action=discover*', route => attempts++ ? route.fulfill({ json: { creators } }) : route.fulfill({ status: 503, json: {} }));
  await page.goto(base + '/community?view=makers');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.mk-card')).toHaveCount(4);
});
