import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { resourceGroups } from '../../src/data/link-resources.mjs';

const base = 'http://127.0.0.1:4321';

for (const width of [390, 1440]) {
  test(`project logos stay uniform and failed images fall back cleanly at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const items = ['square', 'wide', 'missing', 'broken'].map((kind, i) => ({
      id: `logo-${kind}`, name: `Logo ${kind}`, creator: 'Maker', description: 'Logo presentation fixture.', category: 'Education', status: 'approved',
      date: '2026-11-27T12:00:00Z', publishedAt: '2026-11-27T12:00:00Z', url: 'https://example.com', pageUrl: `/projects/listing/logo-${kind}`,
      image: kind === 'missing' ? '' : `/logo-fixture-${kind}.svg`, votes: { all: i },
    }));
    await page.route('**/api/projects*', route => route.fulfill({ json: { items, next: null } }));
    await page.route('**/api/launches*', route => route.fulfill({ json: { items: [] } }));
    await page.route('**/logo-fixture-*.svg', route => {
      if (route.request().url().includes('broken')) return route.fulfill({ status: 404, body: '' });
      const wide = route.request().url().includes('wide');
      return route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide ? 240 : 96} 96"><rect width="100%" height="100%" fill="#2563eb"/></svg>` });
    });
    await page.goto(base + '/');
    const logos = page.locator('[data-launch-id^="logo-"] .dg-logo');
    await expect(logos).toHaveCount(4);
    await expect(logos.locator('img')).toHaveCount(2);
    for (const logo of await logos.all()) {
      await expect(logo).toHaveCSS('width', '44px');
      await expect(logo).toHaveCSS('height', '44px');
      await expect(logo).toHaveCSS('border-radius', '12px');
    }
    for (const img of await logos.locator('img').all()) {
      await expect(img).toHaveCSS('object-fit', 'contain');
      expect(await img.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
    await expect(page.locator('[data-launch-id="logo-missing"] .dg-monogram')).toBeVisible();
    await expect(page.locator('[data-launch-id="logo-broken"] .dg-monogram')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('the footer signs up an email and asks for confirmation on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.route('**/api/return-emails?action=subscribe', route => {
    expect(route.request().postDataJSON()).toEqual({ email: 'reader@example.com' });
    return route.fulfill({ json: { pending: true } });
  });
  await page.goto(base + '/');
  const digest = page.getByRole('region', { name: 'One email every Monday' });
  await expect(digest).toContainText('every Monday');
  await digest.getByRole('textbox', { name: 'Email address' }).fill('reader@example.com');
  await digest.getByRole('button', { name: 'Subscribe' }).click();
  await expect(digest.getByRole('status')).toContainText('Check your inbox to confirm');
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Email settings' })).toHaveAttribute('href', '/dashboard?tab=settings');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

for (const width of [320, 768, 1440]) {
  test(`the signup and link columns align in the footer at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base + '/');
    const footer = page.getByRole('contentinfo');
    await page.evaluate(() => document.fonts.ready);
    const layout = await footer.evaluate(node => {
      const box = (selector: string) => node.querySelector(selector)!.getBoundingClientRect();
      const signup = box('.dg-footer-signup');
      const title = box('#footer-digest-title');
      const links = box('.dg-footer-groups');
      const input = box('#footer-digest-email');
      const button = box('[data-footer-digest] button');
      const credits = box('.dg-footer-bottom');
      const wordmark = node.querySelector('.dg-footer-wordmark')!;
      const text = document.createRange();
      text.selectNodeContents(wordmark);
      const wordmarkText = text.getBoundingClientRect();
      const inner = box('.dg-footer-inner');
      const groups = [...node.querySelectorAll('.dg-footer-group')].map(group => group.getBoundingClientRect());
      return {
        sideBySide: links.left > signup.right && Math.abs(links.top - title.top) < 2,
        stacked: links.top >= signup.bottom && Math.abs(signup.left - links.left) < 2,
        controlsFit: input.width >= 128 && input.right <= button.left + 1 && button.right <= signup.right,
        creditsBelow: credits.top > Math.max(signup.bottom, links.bottom),
        groupsAligned: Math.abs(groups[1].top - groups[0].top) < 2,
        // Like the reference footer, the large wordmark shows from tablet width up.
        wordmarkFits: getComputedStyle(wordmark).display === 'none'
          ? innerWidth < 768
          : wordmarkText.left >= inner.left - 1 && wordmarkText.right <= inner.right + 1 && wordmarkText.width >= inner.width * .8,
        footerVisible: getComputedStyle(node.querySelector('.dg-footer-inner')!).opacity === '1',
        height: node.getBoundingClientRect().height,
        dimensions: { signup: signup.height, links: links.height, credits: credits.height },
      };
    });
    expect(layout).toMatchObject({ sideBySide: width === 1440, stacked: width !== 1440, controlsFit: true, creditsBelow: true, groupsAligned: true, wordmarkFits: true, footerVisible: true });
    expect(layout.height, JSON.stringify(layout.dimensions)).toBeLessThan(width === 320 ? 950 : 820); // Contact, Editorial policy, How to launch, FAQ and the Follow Digivated icons sit in the footer
    await expect(footer.getByRole('navigation', { name: 'Footer', exact: true }).getByRole('link')).toHaveText([
      'Categories', 'All projects', 'Community', 'Pricing', 'Submit a product', 'How to launch', 'Embed badges', 'Email settings', 'About', 'FAQ', 'Contact', 'Editorial policy', 'Privacy', 'Terms',
    ]);
    await expect(footer).toHaveCSS('background-color', 'rgb(15, 15, 17)'); // a black card, like the whatdidyoumake.com footer
    await expect(footer.getByRole('link', { name: 'Report a bug' })).toBeVisible();
    await expect(footer.locator('[data-launchai-badge]')).toHaveAttribute('href', 'https://launchai.tools');
  });
}

test('Tools puts search first and keeps the cross-category list available', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const rankedLinks = resourceGroups[0].links.slice(0, 3);
  await page.route('**/api/link-votes', route => route.fulfill({
    json: { counts: Object.fromEntries(rankedLinks.map((link, index) => [link.id, 3 - index])) },
  }));
  await page.goto(base + '/tools');
  const search = page.getByRole('searchbox', { name: 'Search resources' });
  const recommendations = page.locator('[data-rl-top]');
  await expect(search).toBeVisible();
  await expect(recommendations).toBeVisible();
  await expect(recommendations.locator('li').first()).toBeHidden();
  await recommendations.locator('summary').click();
  await expect(recommendations.locator('li').first()).toBeVisible();
  await search.fill('no-matching-tool-fixture');
  await expect(page.locator('[data-link-empty]')).toBeVisible();
});
const projects = Array.from({ length: 27 }, (_, i) => ({
  id: 'directory-' + i,
  name: 'Directory fixture ' + i,
  creator: 'Builder',
  description: 'An independent project for the directory test.',
  category: i === 0 ? 'Education' : 'Apps',
  status: i === 0 ? 'featured' : 'approved',
  image: i === 26 ? '/digivated-daylight-mark.png' : '',
  url: 'https://example.com',
  pageUrl: '/projects/listing/directory-' + i,
  votes: { all: 100 - i },
  date: new Date(Date.UTC(2026, 9, i + 1)).toISOString(),
}));

for (const [path, width] of [['/', 390], ['/discover', 1440]] as const) {
  test(`upvoting on ${path} at ${width}px changes the arrow and count without filling the row`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/projects*', route => route.fulfill({ json: { items: projects, next: null } }));
    const actions: string[] = [];
    await page.route('**/api/card-interactions', route => {
      const action = route.request().postDataJSON().action;
      actions.push(action);
      const liked = action === 'upvote';
      return route.fulfill({ json: { liked, votes: { all: liked ? 75 : 74, weekly: 0 } } });
    });
    await page.goto(base + path + (path === '/discover' ? '?sort=new' : ''));
    const vote = page.locator('[data-launch-id="directory-26"] .dg-vote, [data-project-id="directory-26"] .dg-vote').first();
    await expect(vote).toHaveAttribute('aria-pressed', 'false');
    await vote.focus();
    await page.keyboard.press('Space');
    await expect(vote).toHaveAttribute('aria-pressed', 'true');
    await expect(vote).toBeFocused();
    await expect(vote).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(vote.locator('.dg-vote-caret')).toHaveCSS('color', 'rgb(8, 116, 62)');
    await expect(vote.locator('strong')).toHaveCSS('color', 'rgb(8, 116, 62)');
    await expect(vote.locator('strong')).toHaveText('75');
    await page.keyboard.press('Space');
    await expect(vote).toHaveAttribute('aria-pressed', 'false');
    await expect(vote.locator('strong')).toHaveText('74');
    await expect(vote.locator('strong')).not.toHaveCSS('color', 'rgb(8, 116, 62)');
    expect(actions).toEqual(['upvote', 'remove-upvote']);
  });
}

for (const width of [390, 1440]) {
  test(`Directory navigation and project controls work at ${width}px`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/projects*', route => route.fulfill({ json: { items: projects, next: null } }));
    await page.goto(base + '/discover');

    await expect(page.locator('.site-breadcrumbs [aria-current="page"]')).toHaveText('Directory');
    await expect(page.locator('.navigation-tree a[href="/discover"]').first()).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('a[href^="/rankings"]')).toHaveCount(0);
    await expect(page.locator('[data-dir-podium]')).toHaveCount(0);
    const rows = page.locator('[data-dir-list] .dg-dir-open');
    await expect(rows).toHaveCount(24);
    await expect(page.getByLabel('Sort by')).toHaveValue('top');
    await expect(rows.first()).toHaveText('Directory fixture 0');
    const firstTwo = page.locator('[data-dir-list] .dg-project-tile');
    const [first, second] = await Promise.all([firstTwo.nth(0).boundingBox(), firstTwo.nth(1).boundingBox()]);
    expect(second!.x).toBeCloseTo(first!.x, 0);
    expect(second!.y).toBeGreaterThanOrEqual(first!.y + first!.height);
    if (width >= 1120) {
      expect(first!.height).toBeLessThanOrEqual(125);
      await expect(firstTwo.first().locator('.dg-tagline')).toHaveCSS('white-space', 'normal');
      await expect(firstTwo.first().locator('.dg-meta')).toBeVisible();
    }
    // The row's stretched title link must never sit on top of the vote, Visit and comments controls.
    const covered = await page.evaluate(() => [...document.querySelectorAll('[data-dir-list] .dg-project-tile:nth-child(-n+3) :is(.dg-vote, .dg-visit, .dg-comments)')]
      .filter(control => {
        const box = control.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        // Fixed overlays (cookie notice, phone tab bar) are not part of the row.
        return box.width > 0 && box.bottom <= innerHeight && hit !== control && !control.contains(hit) && !hit?.closest('.dg-consent, .dg-tabbar');
      }).length);
    expect(covered, 'row controls take their own clicks').toBe(0);
    await page.getByLabel('Sort by').selectOption('new');
    await expect(page).toHaveURL(/sort=new$/);
    await page.reload();
    await expect(rows.first()).toHaveText('Directory fixture 26');
    await expect(page.locator('#project-directory-26 .dg-logo img')).toHaveCSS('object-fit', 'contain');
    await expect(page.locator('#project-directory-25 .dg-monogram')).toHaveText('DI');
    // The last choice is remembered for the next visit without a sort in the link.
    await page.goto(base + '/discover');
    await expect(page.getByLabel('Sort by')).toHaveValue('new');
    await page.getByLabel('Sort by').selectOption('top');
    await expect(page).toHaveURL(base + '/discover');
    await expect(rows.first()).toHaveText('Directory fixture 0');
    await page.locator('[data-dir-more]').click();
    await expect(rows).toHaveCount(27);
    await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('Education');
    await expect(page).toHaveURL(/category=Education$/);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveText('Directory fixture 0');
    await page.reload();
    await expect(page.getByRole('combobox', { name: 'Category', exact: true })).toHaveValue('Education');
    await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('');
    await expect(page).toHaveURL(base + '/discover');
    await page.locator('[data-dir-search]').fill('Directory fixture 26');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute('href', '/projects/listing/directory-26');
    await expect(page.locator('[data-dir-list] .dg-comments')).toHaveAttribute('href', '/projects/listing/directory-26#feedback');
    await page.locator('[data-dir-search]').fill('A search with no matching product');
    const clearFilters = page.getByRole('button', { name: 'Clear filters' });
    await expect(clearFilters).toHaveCSS('color', 'rgb(42, 42, 46)');
    await clearFilters.click();
    await expect(rows.first()).toHaveText('Directory fixture 0');
    expect(errors).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('the retired Rankings route redirects and is absent from the sitemap', async ({ request }) => {
  // Astro preview does not apply Vercel routing rules.
  const config = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));
  expect(config.redirects).toContainEqual({ source: '/rankings', destination: '/discover', permanent: true });
  const sitemap = await request.get(base + '/sitemap.xml');
  expect(await sitemap.text()).not.toContain('https://digivated.com/rankings');
});

test('workspace navigation and homepage search work on desktop and mobile', async ({ page }) => {
  await page.route('**/api/projects*', route => route.fulfill({ json: { items: projects, next: null } }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + '/');
  const rail = page.getByRole('complementary', { name: 'Digivated sidebar' });
  const activeLaunches = rail.getByRole('link', { name: 'Home', exact: true });
  await expect(activeLaunches).toHaveAttribute('aria-current', 'page');
  await expect(activeLaunches).toHaveCSS('background-color', 'rgb(255, 255, 255)'); // white pill on the gray sidebar
  await expect(rail.getByRole('link', { name: 'New Launch' })).toHaveAttribute('href', '/launch');
  await expect(rail).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)'); // the sidebar sits on the gray canvas
  await expect(rail).toHaveCSS('background-image', 'none');
  const workspace = rail.getByRole('navigation', { name: 'Workspace navigation' });
  await expect(workspace.locator('a')).toHaveText([
    'New Launch', 'Home', 'Directory', 'News', 'Threads', 'Community', 'Dashboard', 'Saved items', 'Feedback Points', 'Tools', 'How to launch', 'Pricing', 'FAQ',
  ]);
  await expect(workspace.getByRole('link', { name: 'News', exact: true })).toBeVisible();
  // Resources sit under a More pill that starts closed on Home.
  const more = workspace.locator('[data-navigation-more]');
  await expect(more).not.toHaveAttribute('open', '');
  await expect(workspace.getByRole('link', { name: 'Tools', exact: true })).toBeHidden();
  await more.locator('summary').click();
  await expect(workspace.getByRole('link', { name: 'Tools', exact: true })).toBeVisible();
  await more.locator('summary').click();
  const rankInfo = page.getByLabel('How does the board rank?', { exact: true });
  await expect(rankInfo).toBeVisible();
  await rankInfo.click();
  await expect(page.locator('.board-rank-panel')).toContainText('Top combines upvotes and Feedback Points');
  await expect(page.locator('.board-rank-panel').getByRole('link', {name:'Feedback Points'})).toHaveAttribute('href', '/points');
  await page.keyboard.press('Escape');
  await expect(page.locator('.board-rank-panel')).toBeHidden();
  const login = rail.getByRole('link', { name: 'Log In', exact: true });
  await expect(login).toHaveAttribute('href', '/login');
  await expect(rail.locator('[data-open-search]')).toHaveCount(0);
  const submit = rail.getByRole('link', { name: 'New Launch' });
  const [loginBox, submitBox, sideBox] = await Promise.all([login.boundingBox(), submit.boundingBox(), rail.boundingBox()]);
  // New Launch leads the sidebar; the account card (Log In) is pinned to the bottom.
  expect(loginBox!.y).toBeGreaterThan(submitBox!.y);
  expect(loginBox!.x).toBeGreaterThanOrEqual(sideBox!.x);
  expect(loginBox!.x + loginBox!.width).toBeLessThanOrEqual(sideBox!.x + sideBox!.width);
  await expect(page.locator('.dg-workspace-content > header')).toHaveCount(0);
  const [railBox, mainBox] = await Promise.all([rail.boundingBox(), page.locator('#main').boundingBox()]);
  expect(railBox!.width).toBe(268);
  expect(railBox!.x + railBox!.width).toBeLessThanOrEqual(mainBox!.x);

  const search = page.getByRole('search', { name: 'Find a product' }).getByRole('searchbox');
  const status = page.locator('[data-launch-search-status]');
  await expect(page.locator('[data-stat-products]')).toHaveAttribute('aria-label','27');
  const category = page.getByRole('group', {name:'Filter by category'});
  await category.getByRole('button', {name:'Education',exact:true}).click();
  await expect(page.locator('[data-launch-id]:visible h3 a')).toHaveText(['Directory fixture 0']);
  await category.getByRole('button', {name:'All',exact:true}).click();
  const order = page.getByRole('group', {name:'Sort launches'});
  await order.getByRole('button', {name:'Top voted'}).click();
  await expect(page.locator('#top-voted [data-launch-id] h3 a').first()).toHaveText('Directory fixture 0');
  await expect(page.locator('#earlier')).toBeHidden();
  await order.getByRole('button', {name:'Most recent'}).click();
  await expect(page.locator('[data-launch-id]:visible h3 a').first()).toHaveText('Directory fixture 26');
  await expect(page.locator('#top-voted')).toBeHidden();
  await search.fill('Directory fixture 26');
  await expect(status).toHaveText('1 of 27 launches');
  await expect(page.locator('[data-launch-id]:visible h3')).toHaveText(['Directory fixture 26']);
  await search.press('Enter');
  await expect(page).toHaveURL(base + '/');
  await search.press('ArrowDown');
  await expect(page.getByRole('link', { name: 'Directory fixture 26', exact: true })).toBeFocused();
  const clear = page.getByRole('button', { name: 'Clear launch search' });
  await clear.click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await expect(clear).toBeHidden();
  await search.fill('unmatched query');
  await expect(status).toHaveText('No launches match your search.');
  await expect(page.locator('[data-launch-id]:visible')).toHaveCount(0);
  await search.press('Escape');
  await expect(status).toBeHidden();
  await expect(page.locator('[data-launch-id]:visible').first()).toBeVisible();

  await page.setViewportSize({ width: 390, height: 800 });
  await expect(rail.locator('.dg-rail-navigation')).toBeHidden();
  // The docked phone bar is frosted in the page tint, not solid white.
  await expect(rail.locator('.dg-shell-material')).toHaveCSS('background-color', 'rgba(247, 247, 250, 0.86)');
  await expect(login).toHaveCSS('color', 'rgb(11, 11, 12)');
  await page.locator('.site-menu-trigger').click();
  const directory = page.getByRole('navigation', { name: 'Site menu' }).getByRole('link', { name: 'Directory', exact: true });
  await expect(directory).toBeVisible();
  await directory.click();
  await expect(page).toHaveURL(base + '/discover');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('desktop shows four category shortcuts and links to all categories', async ({ page }) => {
  const categories = ['AI', 'Business', 'Design', 'Developer Tools', 'Education', 'Entertainment',
    'Finance', 'Health', 'Marketing', 'Productivity', 'Social', 'Travel', 'Video & Audio', 'Writing & Content'];
  const fixtures = categories.map((category, index) => ({ ...projects[index], category }));
  await page.setViewportSize({ width: 390, height: 800 });
  await page.route('**/api/projects*', route => route.fulfill({ json: { items: fixtures, next: null } }));
  await page.goto(base + '/');
  const filters = page.getByRole('group', { name: 'Filter by category' });
  await expect(filters.getByRole('button')).toHaveCount(fixtures.length + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await filters.evaluate(element => element.scrollWidth)).toBeGreaterThan(390);
  await expect(page.locator('.board-all-categories')).toBeHidden();
  const jumpLinks = page.getByRole('navigation', { name: 'Browse launches' });
  await expect(jumpLinks).toHaveCount(0);
  await page.setViewportSize({ width: 1119, height: 800 });
  await expect(filters.getByRole('button')).toHaveCount(fixtures.length + 1);
  await expect(page.locator('.board-all-categories')).toBeHidden();
  await page.setViewportSize({ width: 1120, height: 800 });
  await expect(filters.getByRole('button')).toHaveCount(5);
  await expect(page.getByRole('link', { name: 'All Categories', exact: true })).toHaveCount(1);
  await page.setViewportSize({ width: 1440, height: 800 });
  await expect(jumpLinks).toHaveCount(0);
  await expect(filters.getByRole('button')).toHaveCount(5);
  await expect(filters.getByRole('button', { name: 'Writing & Content', exact: true })).toHaveCount(0);
  const allCategories = page.getByRole('link', { name: 'All Categories', exact: true });
  await expect(allCategories).toBeVisible();
  await expect(filters).toHaveCSS('flex-wrap', 'wrap');
  await expect(page.locator('html')).toHaveCSS('scrollbar-width', 'none');
  await expect(page.locator('.dg-home')).toHaveCSS('max-width', '1120px');
  await expect(page.locator('#main')).toHaveCSS('border-right-width', '0px');
  const last = filters.getByRole('button').last();
  await last.focus();
  await expect(last).toBeFocused();
  await last.press('Space');
  await expect(last).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('End');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await allCategories.click();
  await expect(page).toHaveURL(base + '/categories');
});

test('the desktop menu keeps New Launch reachable in a short viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 430 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(base + '/badges');
  const rail = page.getByRole('complementary', { name: 'Digivated sidebar' });
  const nav = rail.getByRole('navigation', { name: 'Workspace navigation' });
  await nav.getByText('More', { exact: true }).click();
  await expect(nav.getByRole('link', { name: 'Pricing', exact:true })).toHaveAttribute('href', '/pricing');
  const action = rail.getByRole('link', { name: 'New Launch' });
  await action.scrollIntoViewIfNeeded();
  await expect(action).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1120);
  await action.click();
  await expect(page).toHaveURL(base + '/launch');
});


test('touch sort changes selection without a second animated thumb', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await page.route('**/api/projects*', route => route.fulfill({ json: { items: projects, next: null } }));
    await page.goto(base + '/');
    const group = page.getByRole('group', { name: 'Sort launches' });
    const recent = group.getByRole('button', { name: 'Most recent' });
    const top = group.getByRole('button', { name: 'Top voted' });
    await expect(recent).toHaveCSS('-webkit-tap-highlight-color', 'rgba(0, 0, 0, 0)');
    await top.tap();
    await expect(top).toHaveAttribute('aria-pressed', 'true');
    await expect(recent).toHaveAttribute('aria-pressed', 'false');
    await expect(group.locator('.gm-pill')).toHaveCount(0);
    await recent.tap();
    await expect(recent).toHaveAttribute('aria-pressed', 'true');
    await expect(top).toHaveAttribute('aria-pressed', 'false');
  } finally {
    await context.close();
  }
});

test('last week pins ranked launches before newer entries and keeps them above expanded rows', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.clock.setFixedTime(new Date('2026-11-22T04:00:00Z'));
  const previous = projects.slice(0, 7).map((project, index) => ({
    ...project,
    date: new Date(Date.UTC(2026, 10, 9 + index, 16)).toISOString(),
  }));
  await page.route('**/api/projects*', route => route.fulfill({ json: { items: previous, next: null } }));
  let showPodium!: () => void;
  const podiumReady = new Promise<void>(resolve => { showPodium = resolve; });
  await page.route('**/api/launches?view=podium', async route => {
    await podiumReady;
    const podium = [{ id: previous[0].id, rank: 1 }, { id: previous[1].id, rank: 2 }];
    await route.fulfill({ json: { order: podium.map(place => place.id), week: { podium } } });
  });
  await page.goto(base + '/');
  const section = page.locator('[data-board-section="previous"]');
  const names = section.locator('[data-launch-id] h3 a');
  try {
    await expect(names.first()).toHaveText(previous[6].name);
  } finally {
    showPodium();
  }
  const ordered = [...previous.slice(0, 2), ...previous.slice(2).reverse()].map(project => project.name);
  await expect(names).toHaveText(ordered.slice(0, 5));
  await expect(section.locator('.dg-badge-medal')).toHaveText(['★ #1 of the week', '★ #2 of the week']);
  await section.getByRole('button', { name: 'View 2 more' }).click();
  await expect(names).toHaveText(ordered);
  await page.locator('[data-board-category="Apps"]').click();
  const filtered = ordered.filter(name => name !== previous[0].name);
  await expect(names).toHaveText(filtered.slice(0, 5));
  await section.getByRole('button', { name: 'View 1 more' }).click();
  await expect(names).toHaveText(filtered);
});

test('upcoming projects show their scheduled date without a homepage timer', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-22T15:00:00Z'));
  await page.route('**/api/projects*', route => route.fulfill({ json: { items: projects, next: null } }));
  await page.route('**/api/launches?view=upcoming', route => route.fulfill({ json: { items: [{
    id: 'upcoming-fixture', name: 'Scheduled fixture', image: '/digivated-daylight-mark.png', launchAt: '2026-11-23T14:00:00.000Z', watchers: 1,
  }, {
    id: 'missing-logo', name: 'Broken image fixture', image: '/missing-project-logo.webp', launchAt: '2026-11-23T14:00:00.000Z',
  }] } }));
  await page.route('**/missing-project-logo.webp', route => route.fulfill({ status: 404 }));
  await page.goto(base + '/');
  await expect(page.locator('#queue-countdown, [data-countdown-fallback]')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Launching next' })).toHaveAttribute('id', 'launching-next');
  await expect(page.getByRole('region', { name: 'Launching next' })).toContainText('Mon, Nov 23 · 9:00 AM Eastern');
  await expect(page.locator('#launching-next .dg-row').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.getByRole('button', { name: 'Notify me when Scheduled fixture launches' })).toBeVisible();
  const upcoming = page.locator('[data-upcoming-id="upcoming-fixture"] img');
  await expect(upcoming).toHaveAttribute('src', '/digivated-daylight-mark.png');
  await upcoming.scrollIntoViewIfNeeded();
  await expect.poll(() => upcoming.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(upcoming).toHaveCSS('object-fit', 'contain');
  await expect(upcoming).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(upcoming.locator('..')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.locator('[data-upcoming-id="upcoming-fixture"] .dg-monogram')).toBeHidden();
  const missingLogo = page.locator('[data-upcoming-id="missing-logo"] .dg-logo');
  await missingLogo.scrollIntoViewIfNeeded();
  await expect(missingLogo.locator('img')).toHaveCount(0);
  await expect(missingLogo.locator('.dg-monogram')).toHaveText('BR');
  await expect(missingLogo.locator('.dg-monogram')).toBeVisible();
});

test('sidebar navigation keeps the content and footer aligned across destinations', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/api/**', route => route.fulfill({ json: { ready: false, items: [], threads: [] } }));
  await page.goto(base + '/');
  const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
  const shell = () => page.evaluate(() => {
    const rail = document.querySelector('.dg-workspace-rail')!;
    const main = document.querySelector('#main')!;
    const footer = document.querySelector('.dg-footer-inner')!;
    const railBox = rail.getBoundingClientRect();
    const mainBox = main.getBoundingClientRect();
    const style = getComputedStyle(main);
    return {
      rail: [railBox.x, railBox.width],
      content: [mainBox.left + parseFloat(style.paddingLeft), mainBox.right - parseFloat(style.paddingRight)],
      footer: [footer.getBoundingClientRect().left, footer.getBoundingClientRect().right],
    };
  });
  const home = await shell();
  expect(home.footer[0]).toBeGreaterThanOrEqual(home.rail[1]);
  await nav.getByRole('link', { name: 'Directory', exact: true }).click();
  await expect(page).toHaveURL(base + '/discover');
  await expect(nav.getByRole('link', { name: 'Directory', exact: true })).toHaveAttribute('aria-current', 'page');
  const categories = await shell();
  expect(categories.rail).toEqual(home.rail);
  expect(categories.footer).toEqual(home.footer);
  expect(categories.content[0] + categories.content[1]).toBeCloseTo(home.content[0] + home.content[1], 0);

  await nav.getByRole('link', { name: 'News', exact: true }).click();
  await expect(page).toHaveURL(base + '/news');
  await expect(nav.getByRole('link', { name: 'News', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('contentinfo').locator('.dg-footer-group h2').first()).toHaveCSS('color', 'rgba(255, 255, 255, 0.58)');
  expect(await shell()).toEqual(categories);

  await page.goBack();
  await expect(page).toHaveURL(base + '/discover');
  await expect(nav.getByRole('link', { name: 'Directory', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('#main')).toHaveCSS('view-transition-name', 'none');
});

test('signed-out launch browsing skips account setup and keeps focused rows during feed updates', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const accountRequests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/project-account') accountRequests.push(request.url());
  });
  await page.route('**/api/projects?**', route => route.fulfill({ json: { items: projects, next: null } }));
  let finishUpcoming!: () => void;
  const upcoming = new Promise<void>(resolve => { finishUpcoming = resolve; });
  await page.route('**/api/launches?view=upcoming', async route => {
    await upcoming;
    await route.fulfill({ json: { items: [{
      id: 'upcoming-after-board', name: 'Upcoming after board', launchAt: '2026-11-23T14:00:00.000Z', watchers: 0,
    }] } });
  });
  await page.goto(base + '/');
  try {
    await expect(page.locator('[data-stat-products]')).toHaveAttribute('aria-label','27');
    const existing = page.locator('li[data-launch-id] h3 a').first();
    await existing.focus();
    finishUpcoming();
    await expect(page.getByText('Upcoming after board', { exact: true })).toBeVisible();
    await expect(existing).toBeFocused();
    await expect(page.getByRole('link', { name: 'Log In', exact: true }).first()).toBeVisible();
    expect(accountRequests).toEqual([]);
  } finally {
    finishUpcoming();
  }
});

// Each category has its own crawlable page (/categories/<slug>), served by the category function.
test('categories group existing listings and link to each category page', async ({ page }) => {
  await page.route('**/api/projects?**', route => route.fulfill({json:{items:projects,next:null}}));
  await page.goto(base+'/categories');
  const education = page.locator('#category-list a').filter({hasText:'Education'});
  await expect(education).toContainText('Directory fixture 0');
  await expect(education).toHaveAttribute('href', '/categories/education');
  await expect(page.locator('#category-list > li')).toHaveCount(new Set(projects.map(project => project.category)).size);
});

test('Top displays feedback boosts separately from actual upvotes', async ({ page }) => {
  const project = (id: string, name: string, votes: number, directoryBoost = 0) => ({
    id, name, directoryBoost, votes: { all: votes }, status: 'approved',
    category: 'Other', url: 'https://example.com', pageUrl: `/projects/listing/${id}`,
  });
  await page.route('**/api/projects?*', route => route.fulfill({
    json: { items: [project('votes-only', 'Project A', 11), project('feedback-boosted', 'Project B', 10, 2)], next: null },
  }));
  await page.goto(base + '/discover?sort=top');
  const rows = page.locator('[data-dir-list] [data-project]');
  await expect(rows.first()).toHaveAttribute('data-project-id', 'feedback-boosted');
  await expect(rows.first().getByRole('button', { name: /10 upvotes/ })).toHaveCount(1);
  await expect(rows.first().getByRole('link', { name: /\+2 to directory rank/ })).toHaveAttribute('href', '/points');
});

test('the footer links to Digivated on X, Pinterest and Product Hunt with icon-only, labelled links', async ({ page }) => {
  await page.goto(base + '/');
  const social = page.getByRole('navigation', { name: 'Follow Digivated' });
  await expect(social.getByRole('link')).toHaveCount(4);
  await expect(social.getByRole('link', { name: 'Email Digivated' })).toHaveAttribute('href', /^mailto:/);
  await expect(social.getByRole('link', { name: 'Digivated on X' })).toHaveAttribute('href', 'https://x.com/digivatedx');
  await expect(social.getByRole('link', { name: 'Digivated on Pinterest' })).toHaveAttribute('href', 'https://www.pinterest.com/digivated/');
  await expect(social.getByRole('link', { name: 'Digivated on Product Hunt' })).toHaveAttribute('href', 'https://www.producthunt.com/products/digivated');
  await expect(social.locator('a svg.dg-brand')).toHaveCount(3);
  expect((await social.getByRole('link').allInnerTexts()).join('').trim()).toBe('');
});

for (const width of [360, 1366]) test(`Threads prompts and full headlines fit at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  await page.route('**/api/**', route => route.fulfill({ json: { ready: false, items: [] } }));
  const headline = 'Independent developers share what they learned from launching their first product together';
  await page.route('**/api/threads?**', route => route.fulfill({ json: { threads: [], total: 0, next: null } }));
  await page.route('**/api/news', route => route.fulfill({ json: { items: [{ id: 'story', headline, publishedAt: new Date().toISOString() }] } }));
  await page.goto(base + '/threads');
  await expect(page.locator('.dg-starter')).toHaveCount(3);
  const title = page.getByText(headline);
  await expect(title).toBeVisible();
  expect(await title.evaluate(node => node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator('.dg-starter').nth(1)).toHaveAttribute('href', '/threads/new?forum=show&starter=show-shipped');
});
