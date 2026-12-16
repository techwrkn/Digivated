import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const base = 'http://127.0.0.1:4321';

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

for (const [path, width] of [['/discover', 390], ['/discover', 1440]] as const) {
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
    const green = await page.evaluate(() => { const probe = document.createElement('i'); probe.style.color = 'var(--ok)'; document.body.append(probe); const value = getComputedStyle(probe).color; probe.remove(); return value; });
    await expect(vote.locator('.dg-vote-caret')).toHaveCSS('color', green);
    await expect(vote.locator('strong')).toHaveCSS('color', green);
    await expect(vote.locator('strong')).toHaveText('75');
    await page.keyboard.press('Space');
    await expect(vote).toHaveAttribute('aria-pressed', 'false');
    await expect(vote.locator('strong')).toHaveText('74');
    await expect(vote.locator('strong')).not.toHaveCSS('color', green);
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

    await expect(page.locator('.crumbs [aria-current="page"]')).toHaveText('Directory');
    await expect(page.locator('.nav-tree a[href="/discover"]').first()).toHaveAttribute('aria-current', 'page');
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
      expect(first!.height).toBeLessThanOrEqual(130);
      await expect(firstTwo.first().locator('.dg-tagline')).toHaveCSS('white-space', 'normal');
      await expect(firstTwo.first().locator('.dg-meta')).toBeVisible();
    }
    // The row's stretched title link must never sit on top of the vote, Visit and comments controls.
    const covered = await page.evaluate(() => [...document.querySelectorAll('[data-dir-list] .dg-project-tile:nth-child(-n+3) :is(.dg-vote, .dg-visit, .dg-comments)')]
      .filter(control => {
        const box = control.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        // Fixed overlays (cookie notice, phone tab bar) are not part of the row.
        return box.width > 0 && box.bottom <= innerHeight && hit !== control && !control.contains(hit) && !hit?.closest('.dg-consent, .tabbar, .topbar');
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
    // Comment counts only show once a launch has comments; this fixture has none.
    await expect(page.locator('[data-dir-list] .dg-meta-comments')).toHaveCount(0);
    await page.locator('[data-dir-search]').fill('A search with no matching product');
    const clearFilters = page.getByRole('button', { name: 'Clear filters' });
    await expect(clearFilters).toBeVisible();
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

test('the desktop menu keeps Submit launch reachable in a short viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 430 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(base + '/badges');
  const rail = page.getByRole('complementary', { name: 'Sidebar' });
  const nav = rail.getByRole('navigation', { name: 'Site' });
  const pricing = nav.getByRole('link', { name: 'Pricing', exact: true });
  await expect(pricing).toHaveAttribute('href', '/pricing');
  await pricing.scrollIntoViewIfNeeded();
  await expect(pricing).toBeInViewport();
  const action = rail.getByRole('link', { name: 'Submit launch' });
  await action.scrollIntoViewIfNeeded();
  await expect(action).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1120);
  await action.click();
  await expect(page).toHaveURL(base + '/launch');
});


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

test('creator photos and profiles survive board and directory rendering at phone width',async({page})=>{
  await page.setViewportSize({width:320,height:844});
  const id='11111111-1111-4111-8111-111111111111';
  const item={id:'sample',pageUrl:'/projects/sample',creator:'Before',name:'App',category:'Tools',date:new Date().toISOString(),status:'approved',url:'https://example.org',cardProfile:{id,name:'Ada Maker',hasLogo:true}};
  await page.route('**/api/projects*',r=>r.fulfill({json:{items:[item],next:null}}));
  await page.route('**/api/launches*',r=>r.fulfill({json:{items:[]}}));
  await page.route('**/api/creator-profile?logo=*',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="16"/></svg>'}));
  for(const path of ['/discover']){
    await page.goto(base+path);
    const credit=page.getByRole('link',{name:'By Ada Maker',exact:true}).first();
    await expect(credit).toHaveAttribute('href','/creator?id='+id);
    await credit.scrollIntoViewIfNeeded();
    await expect(credit.locator('img')).toHaveJSProperty('naturalWidth',32);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
  }
});
