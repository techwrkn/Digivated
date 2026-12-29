import { test, expect, type Page } from '@playwright/test';
import { seedMember } from './member-fixture';

// A maker's own subscriptions: what each one costs, when it renews, and one button to cancel or keep it.
test.use({ timezoneId: 'UTC', locale: 'en-US' });
const daily = { id: 'daily', kind: 'always_on_today', cents: 300, every: 'month', state: 'renews', until: '2027-01-14T12:00:00Z', can_keep: false, listing: { name: 'Fieldnotes' } };
const late = { id: 'late', kind: 'sponsor_slot', cents: 500, every: 'week', state: 'late', until: '2026-12-20T12:00:00Z', can_keep: false, listing: {} };

async function settings(page: Page, plans: (typeof daily | typeof late)[], site = { can_change: true, status: 200 }) {
  const sent: object[] = [];
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await seedMember(page);
  await page.route('**/api/checkout?action=plans', route => {
    if (site.status !== 200) return route.fulfill({ status: site.status, json: { error: 'Stripe didn’t answer. Please try again.' } });
    if (route.request().method() === 'GET') return route.fulfill({ json: { plans, can_change: site.can_change } });
    const body = route.request().postDataJSON(), plan = plans.find(item => item.id === body.id)!;
    sent.push(body);
    if (!site.can_change) return route.fulfill({ status: 503, json: { error: 'This can’t be changed here right now. Email us and we’ll do it for you.' } });
    return route.fulfill({ json: { plan: { ...plan, listing: undefined, state: body.renew ? 'renews' : plan.state === 'late' ? 'ended' : 'ends', can_keep: !body.renew && plan.state !== 'late' } } });
  });
  await page.goto('http://127.0.0.1:4321/dashboard?tab=settings');
  await expect(page.locator('#account-email-title')).toBeVisible();
  return { sent, section: page.locator('[data-plans]'), status: page.locator('[data-plans-status]') };
}

for (const width of [390, 1280]) test(`a maker cancels a subscription and changes their mind at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { sent, section, status } = await settings(page, [daily]);
  const row = section.getByRole('listitem');
  await expect(section.getByRole('heading', { name: 'Subscriptions' })).toBeVisible();
  await expect(row).toContainText('Always on Today for Fieldnotes');
  await expect(row).toContainText('$3 a month. Renews January 14.');
  await row.getByRole('button', { name: 'Cancel, Always on Today for Fieldnotes' }).click();
  await expect(row).toContainText('On until January 14. You won’t be charged again.');
  await expect(status).toHaveText('Canceled. Always on Today for Fieldnotes stays on until January 14.');
  const keep = row.getByRole('button', { name: 'Keep it, Always on Today for Fieldnotes' });
  await expect(keep).toBeFocused();
  await keep.press('Enter');
  await expect(row).toContainText('$3 a month. Renews January 14.');
  await expect(row.getByRole('button', { name: /^Cancel/ })).toBeFocused();
  expect(sent).toEqual([{ id: 'daily', renew: false }, { id: 'daily', renew: true }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('a refused payment is explained, and canceling ends it', async ({ page }) => {
  const { section, status } = await settings(page, [late]);
  const row = section.getByRole('listitem');
  await expect(row).toContainText('The last payment of $5 didn’t go through. Your card may be tried again until you cancel.');
  await row.getByRole('button', { name: 'Cancel now, Sponsor slot' }).click();
  await expect(row).toContainText('Canceled. You won’t be charged again.');
  await expect(status).toHaveText('Sponsor slot is canceled.');
  await expect(row).toBeFocused();
  await expect(row.getByRole('button')).toHaveCount(0);
});

test('without a subscription there is nothing to see', async ({ page }) => {
  const { section } = await settings(page, []);
  await expect(page.locator('#account-ai-title')).toBeVisible();
  await expect(section).toBeHidden();
});

test('when the site can’t change a subscription, there is an address to write to', async ({ page }) => {
  const site = { can_change: true, status: 200 };
  const { section, status } = await settings(page, [daily], site);
  const cancel = section.getByRole('button', { name: /^Cancel/ });
  await expect(cancel).toBeVisible();
  site.can_change = false;
  await cancel.click();
  await expect(status).toHaveText('This can’t be changed here right now. Email us and we’ll do it for you.');
  const mail = section.getByRole('link', { name: 'Email us to cancel, Always on Today for Fieldnotes' });
  await expect(mail).toBeFocused();
  expect(await mail.getAttribute('href')).toMatch(/^mailto:.+\?subject=Please%20cancel%20Always%20on%20Today%20for%20Fieldnotes$/);
});

test('a list that didn’t load says so', async ({ page }) => {
  const { section, status } = await settings(page, [daily], { can_change: true, status: 503 });
  await expect(section).toBeVisible();
  await expect(status).toHaveText('Your subscriptions could not be loaded. Refresh to try again.');
});
