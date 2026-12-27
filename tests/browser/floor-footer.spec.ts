import { test, expect } from '@playwright/test';

const base = 'http://127.0.0.1:4321';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('digivated:consent:analytics', 'declined'));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
});

test('badge strip moves, pauses and exposes one set of links to the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 850 });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  const strip = page.locator('.featured-on');
  const track = strip.locator('.wall-badges').first();
  await strip.scrollIntoViewIfNeeded();
  await expect(strip.getByRole('link')).toHaveCount(8);
  expect(await track.locator('a').evaluateAll(links => links.map(link => (link as HTMLAnchorElement).href))).toEqual([
    'https://launchnest.io/p/digivated',
    'https://twelve.tools/digivated',
    'https://fazier.com/launches/digivated',
    'https://startupfa.me/s/digivated',
    'https://turbo0.com/item/digivated',
    'https://www.showmysites.com/techwrk/digivated/',
    'https://sumodir.com/item/digivated',
    'https://peerpush.com/p/digivated',
  ]);
  for (const rel of await track.locator('a').evaluateAll(links => links.map(link => (link as HTMLAnchorElement).rel))) {
    expect(rel).not.toMatch(/nofollow|sponsored|ugc/);
  }
  await expect(track).toHaveCSS('animation-play-state', 'running');
  const x = () => track.evaluate(el => el.getBoundingClientRect().x);
  const start = await x();
  await expect.poll(x).toBeLessThan(start - 1);
  await strip.getByRole('button', { name: 'Pause badges' }).click();
  await expect(track).toHaveCSS('animation-play-state', 'paused');
  await strip.getByRole('button', { name: 'Resume badges' }).click();
  await expect(track).toHaveCSS('animation-play-state', 'running');
  await page.keyboard.press('Tab');
  await expect(strip.getByRole('link').first()).toBeFocused();
  await expect(track).toHaveCSS('animation-name', 'none');
});

test('narrow footer respects reduced motion and only links AI tools to public information', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await page.goto(base + '/pricing/?token=private-test', { waitUntil: 'domcontentloaded' });
  const footer = page.locator('footer.wall-footer');
  await expect(footer.locator('[data-badge-pause]')).toBeHidden();
  await expect(footer.locator('.wall-badges').first()).toHaveCSS('animation-name', 'none');
  const links = footer.locator('.footer-ai a');
  await expect(links).toHaveCount(5);
  for (const href of await links.evaluateAll(nodes => nodes.map(el => (el as HTMLAnchorElement).href))) {
    expect(decodeURIComponent(href)).toContain('https://digivated.com/how-the-floor-works');
    expect(href).not.toContain('private-test');
  }
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await expect(footer.getByRole('link', { name: 'Support' })).toBeInViewport();
  await footer.getByRole('link', { name: 'Support' }).click({ trial: true });
  expect(await footer.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('newsletter signup can retry a failed request and waits for inbox confirmation', async ({ page }) => {
  let attempts = 0;
  await page.route('**/api/return-emails?action=subscribe', async route => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual({ email: 'reader@example.org' });
    attempts++;
    await route.fulfill(attempts === 1 ? { status: 503, json: { error: 'Try again later.' } } : { json: { pending: true } });
  });
  await page.setViewportSize({ width: 390, height: 810 });
  await page.goto(base + '/community/', { waitUntil: 'domcontentloaded' });
  const form = page.getByRole('form', { name: 'Get the newsletter' });
  const input = form.getByRole('textbox');
  await input.fill('reader@example.org');
  await form.getByRole('button').click();
  await expect(form.getByRole('status')).toHaveText('Try again later.');
  await expect(input).toHaveValue('reader@example.org');
  await form.getByRole('button').click();
  await expect(form.getByRole('status')).toContainText('Check your inbox');
  await expect(input).toHaveValue('');
  expect(attempts).toBe(2);
});
