import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { renderLaunch } from '../../server/launch-pages.mjs';

const base = 'http://127.0.0.1:4321';
const path = '/projects/vote-display-fixture';

for (const { width, theme, likes } of [
  { width: 320, theme: 'dark', likes: null },
  { width: 390, theme: 'light', likes: 0 },
  { width: 1280, theme: 'dark', likes: 32 },
  { width: 1280, theme: 'light', likes: null },
]) {
  test(`project vote is readable with ${theme} theme and ${likes} votes at ${width}px`, async ({ page }) => {
    const html = await renderLaunch({
      id: 'vote-fixture', path, name: 'Vote fixture', creator: 'Example maker', category: 'Apps',
      description: 'A project to check the upvote UI.', ctaUrl: 'https://example.com', gallery: [],
    }, { template: readFileSync('server/generated/project.html', 'utf8') });
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(t => localStorage.setItem('dg-theme', t), theme);
    await page.route('**/api/**', route => route.fulfill({ json: { ready: false, items: [] } }));
    let sent = '';
    await page.route('**/api/card-interactions*', route => {
      if (route.request().method() === 'POST') sent = route.request().postDataJSON().action;
      return route.fulfill({ json: { likes: likes === null ? null : likes + (sent === 'upvote' ? 1 : 0), liked: sent === 'upvote', comments: [] } });
    });
    await page.route(base + path, route => route.fulfill({ contentType: 'text/html', body: html }));
    const loaded = page.waitForResponse(r => r.url().includes('/api/card-interactions?type=project&id=vote-fixture'));
    await page.goto(base + path);
    await loaded;
    const button = page.locator('.launch-vote');
    const count = button.locator('[data-like-count]');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(button).toHaveAccessibleName('Upvote this project');
    await expect(button.locator('[data-launch-vote-label]')).toHaveText('Upvote');
    if (likes === null) {
      await expect(count).toBeHidden();
      await expect(count).toBeEmpty();
    } else {
      await expect(count).toBeVisible();
      await expect(count).toHaveText(String(likes));
    }
    const box = await button.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    await button.click();
    await expect.poll(() => sent).toBe('upvote');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(button).toHaveAccessibleName(/Remove upvote/);
    await expect(button.locator('[data-launch-vote-label]')).toHaveText('Upvoted');
    if (likes === null) await expect(count).toBeHidden();
    else await expect(count).toHaveText(String(likes + 1));
    await button.click();
    await expect.poll(() => sent).toBe('remove-upvote');
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect(button.locator('[data-launch-vote-label]')).toHaveText('Upvote');
  });
}
