import { seedMember } from './member-fixture';
import { test, expect, type Page } from '@playwright/test';

// Current public layout: The Floor shell, its light and dark themes, the live
// visitor pill, the cookie notice and the animated "how ranks move" preview.
const base = 'http://127.0.0.1:4321';
const listings = [['Fieldnotes', 42], ['Shippy', 30], ['Noro', 18], ['Tamefile', 14], ['Zipora', 9], ['Arogo', 6]].map(([name, points], i) => ({
  id: 'wall-' + i, slug: String(name).toLowerCase(), name, tagline: 'An indie tool', url: 'https://example.com', logo_url: null,
  rank: i + 1, total_points: points, today_points: 1, purchased: Number(points) - 4, earned: 4, subscription: 0, badge: 0,
  status: 'active', maker: { handle: 'maker', name: 'Maker' }, owned: false, category_slug: 'ai',
}));

async function mockWall(page: Page, sponsors: object[] = []) {
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/wall' && url.searchParams.get('view') === 'queue') return route.fulfill({ json: [{ release_date: '2026-12-18', queued: 2 }] });
    if (url.pathname === '/api/wall' && !url.searchParams.get('view')) return route.fulfill({ json: { listings, sponsors, activity: [] } });
    return route.fulfill({ status: 404, json: {} });
  });
}

test('a sponsored link records the click without routing through a redirect', async ({ page, context }) => {
  const id = '10000000-0000-4000-8000-000000000001';
  const target_url = 'https://example.com/sponsor-project';
  await mockWall(page, [{ id, slot_position: 1, advertiser_name: 'Sponsor Project', tagline: 'Project site', target_url, is_dofollow: true }]);
  await page.route('**/api/wall?view=sponsor-click', route => route.fulfill({ json: { ok: true } }));
  await context.route(target_url, route => route.fulfill({ body: 'Sponsor destination' }));
  await page.goto(base + '/');
  const link = page.getByRole('link', { name: /Sponsor Project/ });
  await expect(link).toHaveAttribute('href', target_url);
  await expect(link).toHaveAttribute('rel', 'noopener');
  const [request, popup] = await Promise.all([
    page.waitForRequest(req => req.url().endsWith('/api/wall?view=sponsor-click')),
    page.waitForEvent('popup'),
    link.click(),
  ]);
  await expect(popup).toHaveURL(target_url);
  expect(request.method()).toBe('POST');
  expect(request.postDataJSON()).toEqual({ sponsor: id });
});

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const width of [320, 390, 1440]) test(`The Floor home fits and explains the rise at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await mockWall(page);
  await page.goto(base + '/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('#claim')).toBeVisible();
  // The steps carry the real top products, never sample ones.
  await expect(page.locator('.wall-climb .wall-climber')).toHaveCount(4);
  // The live pill only appears once real numbers arrive from digivated.com.
  await expect(page.locator('[data-wall-live]').first()).toBeHidden();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

for (const wait of [0, 1600]) test(`the rocket lifts off once, straight to its place, with the board ${wait}ms away`, async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 800 });
  await mockWall(page);
  await page.route(url => url.pathname === '/api/wall' && !url.searchParams.get('view'), async route => {
    await new Promise(done => setTimeout(done, wait));
    await route.fallback();
  });
  await page.addInitScript(() => {
    const seen: { land: number; ranks: string; ship: number; parked: boolean }[] = [];
    Object.assign(window, { seen });
    const look = () => {
      const stage = document.querySelector('[data-stage]'), land = stage?.querySelector('.wall-land');
      if (stage && land) {
        const top = (part: Element) => Math.round(part.getBoundingClientRect().top - stage.getBoundingClientRect().bottom);
        seen.push({
          land: Number(getComputedStyle(land).opacity) > .02 ? top(land) : NaN,
          ranks: [...stage.querySelectorAll('.wall-level')].filter(level => level.textContent && Number(getComputedStyle(level).opacity) > .02 && !level.classList.contains('is-here')).map(top).join(),
          ship: top(stage.querySelector('.wall-flight')!), parked: stage.classList.contains('is-parked'),
        });
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto(base + '/');
  await expect(page.locator('[data-stage]')).not.toHaveClass(/is-parked/);
  await page.waitForTimeout(1900);
  const seen = await page.evaluate(() => (window as unknown as { seen: { land: number; ranks: string; ship: number; parked: boolean }[] }).seen);
  // The rank and the steps fade in where they belong and never slide past each other.
  expect(new Set(seen.map(frame => frame.land).filter(Number.isFinite)).size).toBe(1);
  expect([...new Set(seen.map(frame => frame.ranks).filter(Boolean))]).toHaveLength(1);
  // From liftoff the rocket only ever goes up.
  const flight = seen.filter(frame => !frame.parked).map(frame => frame.ship);
  expect(flight.every((top, index) => !index || top <= flight[index - 1])).toBe(true);
  expect(flight[0]).toBeGreaterThan(flight.at(-1)! + 60);
});

test('the climb shows where a launch lands, and moves up as points are added', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockWall(page);
  await page.goto(base + '/');
  const you = page.locator('[data-climb-you]'), label = page.locator('.wall-climb [data-climb-rank]');
  await expect(page.locator('.wall-climb .wall-climber')).toHaveCount(4);
  // $1 is 10 points: under Tamefile's 14 and over Zipora's 9, so fifth.
  await expect(page.locator('[data-land]')).toHaveText('#5');
  await expect(you).toHaveCSS('--s', '0');
  await page.locator('[data-presets] button', { hasText: '#1' }).click();
  await expect(page.locator('[data-land]')).toHaveText('#1');
  await expect(you).toHaveCSS('--s', '4');
  await expect(you.locator('[data-entry-points]')).toHaveText('43 pts');
  await expect(label).toHaveText(['#5', '#4', '#3', '#2', '#1']);
  // Typing a link names the step, and a price tapped straight after still counts.
  await page.locator('#wall-launch-url').fill('acme.com');
  await expect(page.locator('[data-climb-name]').last()).toHaveText('acme.com');
  await page.locator('[data-presets] button').first().click();
  await expect(page.locator('[data-land]')).toHaveText('#5');
});

test('the top products on the steps open their pages, and only #1 gets the leader treatment', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockWall(page);
  await page.goto(base + '/');
  const steps = page.locator('.wall-climb a.wall-climber');
  await expect(steps).toHaveCount(4);
  await expect(steps.first()).toHaveAccessibleName('Fieldnotes, #1 on The Floor');
  await expect(page.locator('.wall-climber.is-lead')).toHaveAttribute('href', '/p/fieldnotes');
  // Your own launch taking #1 takes the treatment with it.
  await page.locator('[data-presets] button', { hasText: '#1' }).click();
  await expect(page.locator('.wall-climber.is-lead')).toHaveCount(0);
  await page.locator('[data-presets] button').first().click();
  await expect(page.locator('.wall-climber.is-lead')).toHaveCount(1);
  await steps.nth(2).click();
  await expect(page).toHaveURL(/\/p\/noro$/);
});

test('nothing keeps moving when the visitor asks for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockWall(page);
  await page.goto(base + '/');
  await expect(page.locator('.wall-climb .wall-climber')).toHaveCount(4);
  await page.waitForTimeout(600);
  const running = await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && Number(a.effect?.getComputedTiming().duration) > 50).map(a => (a as CSSAnimation).animationName));
  expect(running).toEqual([]);
});

test('the hero shows online activity beside the maker invite when available', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockWall(page);
  await page.goto(base + '/');
  const pill = page.locator('.maker-invite .wall-live-hero');
  await page.evaluate(() => {
    const send = (selector: string, detail: string) => document.querySelectorAll(selector).forEach(node => node.dispatchEvent(new CustomEvent('digivated:metric', { detail, cancelable: true })));
    send('.wall-live-hero [data-site-online]', '—');
  });
  await expect(pill).toBeHidden();
  await page.evaluate(() => {
    const send = (selector: string, detail: string) => document.querySelectorAll(selector).forEach(node => node.dispatchEvent(new CustomEvent('digivated:metric', { detail, cancelable: true })));
    send('.wall-live-hero [data-site-online]', '7');
  });
  await expect(pill).toBeVisible();
  await expect(pill.locator('[data-site-online]')).toHaveText('7');
  await expect(pill).toContainText('active now');
});

test('the theme toggle switches, persists across Wall pages and keeps headings readable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'light' });
  await mockWall(page);
  await page.goto(base + '/');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#09090b');
  for (const path of ['/community', '/news', '/dashboard', '/pricing']) {
    await page.goto(base + path);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const contrast = await page.locator('h1').first().evaluate(node => {
      const rgb = (value: string) => (value.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
      let background = 'rgba(0, 0, 0, 0)';
      for (let el: Element | null = node; el; el = el.parentElement) {
        const color = getComputedStyle(el).backgroundColor;
        if (!/rgba\(0, 0, 0, 0\)|transparent/.test(color)) { background = color; break; }
      }
      const lum = (c: number[]) => { const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
      const a = lum(rgb(getComputedStyle(node).color)), b = lum(rgb(background === 'rgba(0, 0, 0, 0)' ? getComputedStyle(document.body).backgroundColor : background));
      return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    });
    expect(contrast, path).toBeGreaterThanOrEqual(4.5);
  }
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

for (const width of [320, 375]) test(`a signed-in header keeps logo, wallet and menu on one line at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await mockWall(page);
  await page.goto(base + '/community');
  // Same DOM the account loader writes for a member with a large balance and unread notices.
  await page.evaluate(() => {
    const label = document.querySelector('[data-wallet-label]')!;
    label.textContent = '12,345 pts';
    const more = document.createElement('span');
    more.className = 'wall-wallet-more';
    more.textContent = ' · Top up';
    label.append(more);
    document.querySelector('[data-wallet]')!.classList.add('is-signed-in');
    const bell = document.querySelector<HTMLElement>('[data-wall-bell]')!;
    bell.hidden = false;
    const count = document.querySelector<HTMLElement>('[data-wall-bell-count]')!;
    count.hidden = false;
    count.textContent = '9';
  });
  const head = await page.locator('.wall-head').boundingBox();
  for (const selector of ['.wall-head .wall-logo', '[data-wallet]', '.wall-menu-trigger', '[data-wall-bell]', '.wall-theme']) {
    const box = (await page.locator(selector).boundingBox())!;
    expect(box.x + box.width, selector).toBeLessThanOrEqual(width);
    expect(Math.abs(box.y + box.height / 2 - (head!.y + head!.height / 2)), selector).toBeLessThan(4);
  }
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test('the cookie notice is small, explains itself and remembers the choice', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockWall(page);
  await page.goto(base + '/');
  const notice = page.locator('[data-cookie-consent]');
  await expect(notice).toBeVisible();
  await expect(notice.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy#privacy-analytics');
  const box = (await notice.boundingBox())!;
  expect(box.height).toBeLessThanOrEqual(140);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await notice.getByRole('button', { name: 'Decline' }).click();
  await expect(notice).toBeHidden();
  await page.reload();
  await expect(notice).toBeHidden();
});

test('pricing describes The Floor offers only', async ({ page }) => {
  await page.goto(base + '/pricing');
  await expect(page.getByRole('heading', { level: 1, name: /Pricing/ })).toBeVisible();
  const main = page.locator('main');
  await expect(main).toContainText('$1');
  await expect(main).toContainText('$0.10');
  await expect(main).not.toContainText(/Founding member|\$3 Starter|Pro plan/i);
  for (const json of await page.locator('script[type="application/ld+json"]').allTextContents()) expect(() => JSON.parse(json)).not.toThrow();
});

test('the claim box presents free and paid equally, with Free in green', async ({ page }) => {
  await mockWall(page);
  await page.goto(base + '/');
  const foot = page.locator('[data-claim-foot]');
  await expect(foot).toContainText('Free queue for 3 projects. Then $5 each.');
  await expect(foot).not.toContainText('One-time payment');
  const green = (selector: string) => page.locator(selector).first().evaluate(node => getComputedStyle(node).color);
  expect(await green('.wall-launch-modes .wall-c-free')).toBe('rgb(32, 132, 115)');
  expect(await green('[data-claim-foot] .wall-c-free')).toBe('rgb(32, 132, 115)');
  await page.locator('.wall-launch-modes input[value=free]').check({ force: true });
  await expect(foot).toContainText('you’ll get the next open day');
  await expect(page.locator('[data-launch-summary]')).toContainText('Verify your badge for a free dofollow link.');
  await expect(page.locator('[data-launch-summary] a')).toHaveAttribute('href', '/badges');
});

test('each card says where its points come from, and an upvote moves its earned figure', async ({ page }) => {
  await mockWall(page);
  const scored = [
    { ...listings[0], purchased: 10, subscription: 12, earned: 2, badge: 30, total_points: 54, upvotes: 1, upvoted: false },
    { ...listings[1], purchased: 0, subscription: 0, earned: 3, badge: 0, total_points: 3, upvotes: 0, upvoted: false },
    { ...listings[2], purchased: 0, subscription: 0, earned: 0, badge: 0, total_points: 0, upvotes: 0, upvoted: false },
  ];
  await page.route(url => url.pathname === '/api/wall' && !url.searchParams.get('view'), route => route.fulfill({ json: { listings: scored, sponsors: [], activity: [] } }));
  await page.route('**/api/wall?view=upvote', route => route.fulfill({ json: { upvoted: true, upvotes: 2, total_points: 55, today_points: 1 } }));
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(base + '/');
    const told = (index: number) => page.locator('.wall-row .wall-fuel').nth(index).locator('p>span:visible');
    await expect(told(0)).toHaveText(['10 bought', '12 daily', '2 earned', '30 bonus']);
    await expect(told(1)).toHaveText(['0 bought', '3 earned']);
    await expect(told(2)).toHaveText(['0 bought', '0 earned']);
    await expect(page.locator('.wall-row .fuel-track').nth(2).locator('i:visible')).toHaveCount(0);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  }
  await page.locator('.wall-row .wall-up').first().click();
  await expect(page.locator('.wall-row .wall-fuel').first().locator('p>span:visible').nth(2)).toHaveText('3 earned');
});

for (const width of [320, 440, 700, 1280]) test(`the open score panel covers its card and the signed-in header stays apart at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await mockWall(page);
  await seedMember(page);
  await page.route('**/api/wall?view=account', route => route.fulfill({ json: { wallet: 0, listings: [], assigned: [], streak: { current_day: 1, visited_today_ids: [], rated_today_ids: [] } } }));
  await page.goto(base + '/');
  await expect(page.locator('[data-wallet]')).toHaveClass(/is-signed-in/);
  const row = page.locator('.wall-row').first();
  await row.locator('.wall-score summary').click();
  const panel = row.locator('.wall-pop');
  await expect(panel).toBeVisible();
  // Nothing from the card may be painted over the panel, at any point of it.
  const over = await panel.evaluate(async node => {
    await Promise.all(node.getAnimations().map(animation => animation.finished));
    node.scrollIntoView({ block: 'center' });
    const box = node.getBoundingClientRect(), found = [];
    for (let x = box.left + 12; x < box.right - 12; x += 8) for (let y = box.top + 12; y < box.bottom - 12; y += 8) {
      const hit = document.elementFromPoint(x, y);
      if (hit && !node.contains(hit)) found.push(hit.getAttribute('class') || hit.tagName);
    }
    return { found: [...new Set(found)], left: box.left, right: innerWidth - box.right };
  });
  expect(over.found).toEqual([]);
  expect(over.left).toBeGreaterThanOrEqual(0);
  expect(over.right).toBeGreaterThanOrEqual(0);
  // Each source keeps its own small mark; none of them stretches along the panel.
  await expect(panel.locator('.wall-swatch:visible')).toHaveCount(4);
  expect(await panel.locator('.wall-score-source').evaluateAll(rows => rows.map(node => getComputedStyle(node, '::before').content))).toEqual(Array(4).fill('none'));
  const gap = await page.locator('[data-wallet-label]').evaluate(label => {
    const more = label.querySelector('.wall-wallet-more')!, range = document.createRange();
    if (!more.getClientRects().length) return 99;
    range.selectNode(label.firstChild!);
    return more.getBoundingClientRect().left - range.getBoundingClientRect().right;
  });
  expect(gap).toBeGreaterThanOrEqual(4);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test('on a phone an open sponsor spot stays in view beside a booked one', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const ad = { slot_position: 1, advertiser_name: 'Pack To Reality', tagline: 'A long line that says what this product does and for whom. '.repeat(3), target_url: 'https://example.com/', is_dofollow: false };
  for (const sponsors of [[], [ad], [ad, { ...ad, slot_position: 2 }, { ...ad, slot_position: 3 }]]) {
    await mockWall(page, sponsors);
    await page.goto(base + '/');
    await expect(page.locator('.wall-sponsor-slot')).toHaveCount(sponsors.length);
    const open = page.getByRole('button', { name: /Your product here/ });
    await expect(open).toContainText(`${10 - sponsors.length} spots open, $3 a week`);
    const box = (await open.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});

const review = { id: '44444444-4444-4444-8444-444444444444', rating: 4, body: 'Clear, quick and fun to use.', created_at: '2026-12-19T21:04:39Z', author: null, verified: 0, verified_by_me: false, mine: false };
async function openReview(page: Page, { owned = false, ...changes }: Record<string, unknown> = {}) {
  await mockWall(page);
  const product = { ...listings[4], rank: 12, slug: 'zipora', owned, description: 'An indie tool', badge_active: false, badge_url: null, outbound_clicks: 0 };
  await page.route('**/api/wall?view=product*', route => route.fulfill({ json: { product, reviews: [{ ...review, ...changes }] } }));
  await page.goto(base + '/wall-product?slug=zipora');
  await expect(page.locator('.review')).toHaveCount(1);
  return page.locator('.review .wall-verify');
}

test('confirming a review sends it once and shows it is confirmed', async ({ page }) => {
  const sent: unknown[] = [];
  const line = await openReview(page, { verified: 2 });
  await page.route('**/api/reviews', route => { sent.push(route.request().postDataJSON()); return route.fulfill({ json: { verified: 3, added: true } }); });
  await expect(line).toContainText('Confirmed by 2 makers');
  await line.getByRole('button', { name: 'Confirm this is genuine' }).dblclick();
  await expect(line).toContainText('Confirmed by you and 2 others');
  await expect(line.getByRole('button')).toHaveCount(0);
  expect(sent).toEqual([{ verify: review.id }]);
});

test('a refused confirmation says why beside the review, with the way forward', async ({ page }) => {
  let answer = { status: 401, json: { error: 'Sign in to Digivated to continue.' } };
  const line = await openReview(page);
  await page.route('**/api/reviews', route => route.fulfill(answer));
  const button = line.getByRole('button', { name: 'Confirm this is genuine' });
  await button.click();
  await expect(line.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login?next=%2Fp%2Fzipora');
  answer = { status: 409, json: { error: 'Launch a product to verify feedback.' } };
  await button.click();
  await expect(line.getByRole('link', { name: 'Launch yours' })).toHaveAttribute('href', '/submit');
  answer = { status: 409, json: { error: 'You can verify feedback once your account is 3 days old.' } };
  await button.click();
  await expect(line).toContainText('once your account is 3 days old');
  await expect(button).toBeEnabled();
});

test('nobody gets a confirm button that cannot work for them', async ({ page }) => {
  const line = await openReview(page, { mine: true });
  await expect(line).toHaveText('Not confirmed yet. Another maker can do that.');
  await expect(line.getByRole('button')).toHaveCount(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await expect(await openReview(page, { verified: 1, verified_by_me: true })).toContainText('Confirmed by you');
});

test('the maker of a product can confirm its reviews, and readers see that it was them', async ({ page }) => {
  const line = await openReview(page, { owned: true });
  await page.route('**/api/reviews', route => route.fulfill({ json: { verified: 1, added: true } }));
  await line.getByRole('button', { name: 'Confirm this is genuine' }).click();
  await expect(line).toContainText('Confirmed by you');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await expect(await openReview(page, { verified: 1, verified_by_maker: true })).toContainText('Confirmed by the maker');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await expect(await openReview(page, { verified: 3, verified_by_maker: true })).toContainText('Confirmed by the maker and 2 others');
});

for (const [place, goal, needs] of [[1, '#1Leading the board', ''], [2, '#2#1', '13 points to move up']] as const) test(`the maker in place ${place} sees where they stand`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockWall(page);
  await seedMember(page);
  await page.route('**/api/wall?view=account*', route => route.fulfill({ json: { wallet: 0, listings: [{ ...listings[place - 1], owned: true }] } }));
  await page.goto(base + '/');
  const card = page.locator('[data-next-rank]');
  await expect(card.locator('.way-goal')).toHaveText(goal);
  await expect(card).toHaveText(new RegExp(goal + needs + '$'));
});

test('the header wordmark keeps its capital D', async ({ page }) => {
  await mockWall(page);
  await page.goto(base + '/');
  const box = await page.locator('svg.logo').first().boundingBox();
  expect(box && box.width).toBeGreaterThan(100);
  await expect(page.locator('svg.logo').first()).toHaveCSS('opacity', '1');
  await expect(page.locator('svg.logo').first()).toHaveAttribute('aria-label', 'Digivated');
});

test('a maker picks a badge for their own product and copies it', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const product = { ...listings[4], rank: 12, slug: 'zipora', owned: true, description: 'An indie tool', badge_active: false, badge_url: null, outbound_clicks: 0 };
  await mockWall(page);
  await page.route('**/api/wall?view=product*', route => route.fulfill({ json: { product, reviews: [] } }));
  await page.goto(base + '/wall-product?slug=zipora');
  const picker = page.locator('[data-floor-badges]');
  const code = picker.locator('[data-badge-code]');
  await expect(code).toHaveText('<a href="https://digivated.com/p/zipora"><img src="https://digivated.com/badge/zipora.svg?style=rank" alt="Find us on Digivated" height="30"></a>');
  await expect(picker.locator('[data-badge-stage=rank] img')).toHaveAttribute('src', /%2312%20on%20Digivated/);
  // Every preview is a real image that draws at the size it will have on a maker's site.
  for (const [style, height] of [['rank', 30], ['eyes', 30], ['climb', 46]] as const) {
    expect(await picker.locator(`[data-badge-stage=${style}] img`).evaluate((img: HTMLImageElement) => [img.complete, img.naturalHeight, img.clientHeight])).toEqual([true, height, height]);
  }
  await picker.getByRole('radio', { name: /Climb/ }).check();
  await picker.getByRole('button', { name: 'Dark' }).click();
  await picker.getByRole('button', { name: 'Still' }).click();
  await expect(picker.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
  await expect(code).toContainText('/badge/zipora.svg?style=climb-dark-still"');
  await expect(picker.locator('[data-badge-stage=climb] img')).not.toHaveAttribute('src', /keyframes/);
  await picker.getByRole('button', { name: 'Copy HTML' }).click();
  await expect(picker.getByRole('status')).toContainText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await code.textContent());
  await picker.getByRole('radio', { name: /Text/ }).check();
  await expect(code).toHaveText('<a href="https://digivated.com/p/zipora">Find us on Digivated</a>');
  await expect(picker.locator('.badge-looks')).toBeHidden();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('a badge email opens on the badge for its maker, and tells anyone else how to get there', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockWall(page);
  let owned = true;
  await page.route('**/api/wall?view=product*', route => route.fulfill({ json: { product: { ...listings[4], rank: 12, slug: 'zipora', owned, description: 'An indie tool', badge_active: false, badge_url: null, outbound_clicks: 0 }, reviews: [] } }));
  await page.goto(base + '/wall-product?slug=zipora#badge');
  const heading = page.getByRole('heading', { name: 'Your badge' });
  await expect(heading).toBeInViewport();
  // Clear of the sticky header, not under it.
  await expect.poll(() => page.evaluate(() => {
    const box = document.querySelector('#badge h2')!.getBoundingClientRect();
    return Boolean(document.elementFromPoint(box.x + 5, box.y + box.height / 2)?.closest('#badge'));
  })).toBe(true);
  owned = false;
  await page.reload();
  await expect(page.getByRole('link', { name: 'Sign in', exact: true }).and(page.locator('.wall-note a'))).toHaveAttribute('href', '/login?next=%2Fp%2Fzipora%23badge');
  await expect(heading).toBeHidden();
  await page.goto(base + '/wall-product?slug=zipora');
  await expect(page.locator('[data-product-heading]')).toContainText(String(listings[4].name));
  await expect(page.getByText('with the account that listed it')).toHaveCount(0);
});

test('live totals stay aligned at phone and desktop widths with large counts and reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockWall(page);
  await page.route('**/api/wall?view=stats', route => route.fulfill({
    json: { stats: { products: 9876, clicks: 1234567, points: 235789 } },
  }));
  await page.goto(base + '/');
  const strip = page.locator('[data-pulse]');
  await expect(strip.locator('[data-pulse-stat=clicks]')).toHaveAttribute('title', '1,234,567');
  await expect(strip.locator('[data-site-online]')).toHaveCount(0);
  const active = page.locator('.maker-invite [data-site-online]');
  await active.evaluate(node => {
    node.dispatchEvent(new CustomEvent('digivated:metric', { detail: '1,287', cancelable: true }));
  });
  await expect(active).toHaveText('1,287');
  await expect(strip.locator('[data-pulse-stat]')).toHaveText(['9,876', '1.23M', '236K']);
  for (const width of [320, 390, 768, 1440, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(async () => (await strip.boundingBox())?.height).toBeLessThanOrEqual(60);
    const layout = await strip.evaluate(root => {
      const labels = [...root.querySelectorAll('.caption')];
      const boxes = labels.map(label => label.getBoundingClientRect());
      return {
        aligned: boxes.every(box => Math.abs(box.top - boxes[0].top) < 1),
        fits: [...root.querySelectorAll('.metric')].every(cell => cell.scrollWidth <= cell.clientWidth + 1),
        animations: root.getAnimations({ subtree: true }).length,
      };
    });
    expect(layout).toEqual({ aligned: true, fits: true, animations: 0 });
  }
});

test('Show more appends twelve ranked projects at a time', async ({ page }) => {
  const projects = Array.from({ length: 26 }, (_, i) => ({
    ...listings[0], rank: i + 1, id: 'project-' + i, slug: 'project-' + i,
  }));
  await mockWall(page);
  await page.route('**/api/wall?mode=*', route => {
    const offset = Number(new URL(route.request().url()).searchParams.get('offset'));
    return route.fulfill({ json: { listings: projects.slice(offset, offset + 60), sponsors: [] } });
  });
  await page.goto(base);
  const rows = page.locator('.wall-row[data-slug]');
  const more = page.locator('[data-more]');
  await expect(rows).toHaveCount(12);
  await more.click();
  await expect(rows).toHaveCount(24);
  await more.click();
  await expect(rows).toHaveCount(26);
  expect(await rows.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-slug')))).toEqual(projects.map(project => project.slug));
  await expect(more).toBeHidden();
});

test('mobile launch tile switches between the queue date and projected rank', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockWall(page);
  await page.route('**/api/wall?view=queue', route => route.fulfill({ json: { date: '2027-01-02', booked: 2, capacity: 5 } }));
  await page.goto(base + '/');
  await page.locator('[name=launch][value=free]').click();
  await expect(page.locator('[data-pass-slots] svg')).toHaveCount(5);
  await expect(page.locator('[data-pass-slots] .is-booked')).toHaveCount(2);
  await expect(page.locator('[data-land-date]')).toHaveText('Jan 2');
  await expect(page.locator('[data-land-label]')).toHaveText('Launch');
  await expect(page.locator('[data-entry-points]')).toHaveText('Free');
  await expect(page.locator('[data-land-mark]')).toBeHidden();
  await page.locator('[name=launch][value=instant]').click();
  await expect(page.locator('[data-land-date]')).toBeHidden();
  await expect(page.locator('[data-land-label]')).toHaveText('Your rank');
  await expect(page.locator('[data-entry-points]')).toHaveText('10 pts');
  await expect(page.locator('[data-land-mark]')).toBeVisible();
  await expect(page.locator('[data-land]')).toHaveText('#5');
  await page.locator('[data-amount]').fill('1001.00');
  await expect(page.locator('[data-entry-points]')).toHaveText('10,010 pts');
  const fits = await page.locator('[data-climb-you]').evaluate(tile => {
    const outer = tile.getBoundingClientRect();
    return ['[data-land-label]', '[data-land-mark]', '[data-entry-points]'].every(selector => {
      const box = tile.querySelector(selector)!.getBoundingClientRect();
      return box.left >= outer.left && box.right <= outer.right && box.bottom <= outer.bottom;
    });
  });
  expect(fits).toBe(true);
});

test('desktop navigation uses direct keyboard links and gives way to the phone menu', async ({ page }) => {
  await mockWall(page);
  await page.setViewportSize({ width: 1101, height: 768 });
  await page.goto(base + '/');
  const nav = page.getByRole('navigation', { name: 'Main navigation', exact: true });
  await expect(nav.locator('[aria-current=page]')).toHaveText('The Floor');
  await expect(nav.locator('details')).toHaveCount(0);
  await expect(nav.getByRole('link')).toHaveCount(9);
  await nav.getByRole('link', { name: 'The Floor' }).focus();
  await page.keyboard.press('Tab');
  await expect(nav.getByRole('link', { name: 'Products' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(nav.getByRole('link', { name: 'Daily' })).toBeFocused();
  await nav.getByRole('link', { name: 'Site badges' }).press('Enter');
  await expect(nav.locator('[aria-current=page]')).toHaveText('Site badges');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(nav).toBeHidden();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible();
});

test('the desktop rail stays docked and links to MCP', async ({ page }) => {
  await mockWall(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(base + '/');
  const rail = page.locator('.wall-top');
  await expect(rail).toHaveCSS('position', 'fixed');
  await expect(rail).toHaveCSS('width', '244px');
  await page.evaluate(() => window.scrollBy(0, 500));
  expect((await rail.boundingBox())?.y).toBe(0);
  await expect(rail.locator('a[href="/developers/mcp"]:visible')).toHaveText('MCP');
  await expect(page.locator('#wall-pilot')).toHaveCount(0);
});

test('snow follows the viewport, remembers the toggle and respects reduced motion', async ({ page }) => {
  await mockWall(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(base + '/');
  const snow = page.locator('.snowfall');
  const toggle = page.getByRole('button', { name: 'Falling snow' });
  await expect(snow).toHaveCSS('position', 'fixed');
  await expect(snow).toHaveCSS('pointer-events', 'none');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(snow).toBeHidden();
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(snow).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(snow).toBeHidden();
  await expect(toggle).toBeHidden();
});

for (const [width, mode] of [[320, 'instant'], [1440, 'free']] as const) {
  test(`pixel launch button carries the ${mode} selection through guest login at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await page.addInitScript(() => localStorage.setItem('digivated:consent:analytics', 'declined'));
    await mockWall(page);
    await page.route('**/api/wall?view=queue', route => route.fulfill({ json: { date: '2027-01-02', booked: 2, capacity: 5 } }));
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    const button = page.locator('[data-launch-cta]');
    const price = button.locator('[data-launch-price]');
    await expect(page.locator('.launch-sky .rise-svg')).toHaveCount(0);
    await expect(page.locator('.launch-sky .sky-mosaic')).toBeVisible();
    await expect(page.locator('.launch-sky .cloud')).toHaveCount(4);
    await expect(button.locator('.launch-rocket')).toBeVisible();
    await expect(price).toHaveText('$1');
    await page.locator('#wall-launch-url').fill('example.com');
    await page.locator('[data-amount]').fill('999.90');
    await expect(price).toHaveText('$999.90');
    expect(await button.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (mode === 'free') {
      await page.locator('[name=launch][value=free]').click();
      await expect(price).toBeHidden();
      await expect(button).toHaveAccessibleName('Join free queue');
    }
    await button.click();
    await expect(page).toHaveURL(/\/login\/?\?next=/);
    const target = new URL(new URL(page.url()).searchParams.get('next')!, base);
    expect(target.pathname).toBe('/submit');
    expect(target.searchParams.get('launch')).toBe(mode);
    expect(target.searchParams.get('url')).toBe('https://example.com');
    expect(target.searchParams.get('boost')).toBe(mode === 'instant' ? '9989' : null);
  });
}

for (const width of [390, 1280]) test(`reviews and rating precede related products at ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:844});
  await openReview(page);
  const suggestions = page.locator('[data-suggestions]');
  await suggestions.evaluate(section => {
    section.removeAttribute('hidden');
    section.textContent = 'More in AI tools';
  });
  const stars = page.locator('#reviews .review-heads label');
  await expect(stars).toHaveCount(5);
  await stars.last().click();
  await expect(page.locator('[data-review-body]')).toBeVisible();
  const review = (await page.locator('#reviews').boundingBox())!;
  const top = (await suggestions.boundingBox())!.y;
  expect(review.y + review.height).toBeLessThanOrEqual(top + 1);
  for (const selector of ['[data-launch-points]', '[data-share-link]']) {
    const box = (await page.locator(selector).boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(top + 1);
  }
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});
