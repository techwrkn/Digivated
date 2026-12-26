import { test, expect } from '@playwright/test';

test('Pilot checks a free launch, waits for confirmation and remembers the result', async ({ page }) => {
  const card = { kind: 'launch', name: 'Fieldnotes', url: 'https://fieldnotes.app/', tagline: 'Quiet notes', description: 'A quiet notebook.', category: 'productivity' };
  const submissions: Record<string, unknown>[] = [];
  let spots = 3;
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/agent') return route.fulfill({ body: [{ type: 'card', card }, { type: 'done', text: 'Review your launch.' }].map(item => JSON.stringify(item)).join('\n') });
    if (path === '/api/creator-profile') return route.fulfill({ json: { profile: { name: 'Sam', handle: 'sam', hasLogo: true } } });
    if (path === '/api/wall') return route.fulfill({ json: { listings: Array(spots).fill({}) } });
    if (path === '/api/helper') return route.fulfill({ json: { logo: null } });
    if (path === '/api/listings') {
      submissions.push(route.request().postDataJSON());
      return route.fulfill({ json: { listing: { status: 'queued' } } });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto('http://127.0.0.1:4321/pricing');
  await page.locator('[data-helper-open]:visible').first().click();
  await page.getByRole('button', { name: 'Submit my product' }).click();
  const review = page.getByRole('button', { name: 'Review free submission' });
  await review.click();
  await expect(page.getByText(/All three included spots/)).toBeVisible();
  spots = 1;
  await review.click();
  await page.getByLabel('Choose launch logo').setInputFiles({ name: 'icon.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64') });
  await expect(page.getByText(/Submit as @sam/)).toBeVisible();
  expect(submissions).toHaveLength(0);
  await page.getByRole('button', { name: 'Confirm free submission' }).click();
  await expect(page.getByText('Your product is in the free queue.')).toBeVisible();
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({ url: card.url, launch: 'free', name: card.name });
  await page.reload();
  await page.locator('[data-helper-open]:visible').first().click();
  await expect(page.getByText('Your product is in the free queue.')).toBeVisible();
  await expect(review).toHaveCount(0);
});

test('Ask Pilot uses the profile tab and hands off an undoable profile draft', async ({ page }) => {
  const user = { id: 'fixture', email: 'maker@example.com' };
  await page.addInitScript(user => localStorage.setItem('sb-fixture-auth-token', JSON.stringify({
    access_token: 'fixture', refresh_token: 'fixture', expires_at: Date.now() / 1000 + 3600, user,
  })), user);
  let tab, writes = 0;
  await page.route('**/api/**', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.pathname === '/api/agent') {
      tab = request.postDataJSON().tab;
      const card = { kind: 'profile', name: 'New name', bio: 'I make notebooks.', skills: ['Design'], github: 'https://github.com/sam' };
      return route.fulfill({ body: [{ type: 'card', card }, { type: 'done', text: 'Review the draft.' }].map(item => JSON.stringify(item)).join('\n') });
    }
    if (url.pathname === '/api/creator-profile') {
      if (request.method() === 'POST') writes++;
      return route.fulfill({ json: { id: user.id, profile: { name: 'Sam', bio: 'Old bio' } } });
    }
    if (url.searchParams.get('action') === 'config') return route.fulfill({ json: { ready: true, url: 'https://fixture.supabase.co', key: 'fixture' } });
    return route.fulfill({ json: { email: user.email, projects: [], listings: [] } });
  });
  await page.goto('http://127.0.0.1:4321/dashboard?tab=profile');
  const form = page.locator('#creator-profile-form');
  await form.getByRole('button', { name: 'Ask Pilot' }).click();
  await page.getByRole('button', { name: 'Open in my profile' }).click();
  await expect(form.locator('[name=bio]')).toHaveValue('I make notebooks.');
  expect(tab).toBe('profile');
  await expect(form.locator('[name=name]')).toHaveValue('Sam');
  await expect(form.locator('[name=github]')).toHaveValue('https://github.com/sam');
  await form.getByRole('button', { name: 'Undo' }).click();
  await expect(form.locator('[name=bio]')).toHaveValue('Old bio');
  await expect(form.locator('[name=github]')).toHaveValue('');
  expect(writes).toBe(0);
});

test('a mobile maker can remember preferences, forget them and follow a walkthrough', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('sb-fixture-auth-token', JSON.stringify({
    access_token: 'fixture', refresh_token: 'fixture', expires_at: Date.now() / 1000 + 3600, user: { id: 'mobile' },
  })));
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('action') === 'config') return route.fulfill({ json: { ready: true, url: 'https://fixture.supabase.co', key: 'fixture' } });
    return route.fulfill({ json: { profile: { name: 'Sam' }, listings: [{ slug: 'demo', name: 'Demo' }] } });
  });
  await page.goto('http://127.0.0.1:4321/pricing');
  const pilot = page.locator('#wall-pilot');
  async function open() {
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.locator('#wall-mobile-menu [data-helper-open]').click();
    await pilot.getByRole('button', { name: /Complete your profile/ }).waitFor();
    await pilot.getByRole('button', { name: 'Actions', exact: true }).click();
  }
  await open();
  const allowed = await pilot.locator('[data-d-jobs]').evaluate(section => {
    const touch = (name: string, y: number) => section.dispatchEvent(new TouchEvent(name, {
      touches: [new Touch({ identifier: 1, target: section, clientY: y })], bubbles: true, cancelable: true,
    }));
    section.scrollTop = 0;
    touch('touchstart', 500);
    return touch('touchmove', 300);
  });
  expect(allowed).toBe(true);
  await pilot.getByLabel('Preferred product').selectOption('demo');
  const goal = pilot.getByLabel('Goal and preferences');
  await goal.fill('Free growth');
  await pilot.getByText('Save preferences', { exact: true }).click();
  await page.reload();
  await open();
  await expect(goal).toHaveValue('Free growth');
  await expect(pilot.getByLabel('Preferred product')).toHaveValue('demo');
  await pilot.getByText('Forget', { exact: true }).click();
  await expect(goal).toHaveValue('');
  await pilot.getByRole('link', { name: 'Compare prices' }).click();
  await expect(page.locator('#price-free')).toHaveClass(/pilot-target/);
  await page.locator('.pilot-guide').getByText('Next').click();
  await expect(page.locator('#price-instant')).toHaveClass(/pilot-target/);
  await page.locator('.pilot-guide').getByText('Close').click();
  await expect(page.locator('.pilot-target')).toHaveCount(0);
});

test('a streamed answer stays readable through a lookup, completion and reload', async ({ page }) => {
  await page.addInitScript(() => {
    const fetchPage = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      if (input !== '/api/agent') return fetchPage(input, init);
      return new Response(new ReadableStream({
        start(controller) {
          const send = (event: object) => controller.enqueue(new TextEncoder().encode(JSON.stringify(event) + '\n'));
          send({ type: 'text', text: 'Here is your answer.' });
          window.addEventListener('lookup', () => {
            send({ type: 'clear' });
            send({ type: 'step', id: 1, text: 'Looking up data' });
          });
          window.addEventListener('finish', () => {
            send({ type: 'text', text: 'The second paragraph.' });
            send({ type: 'done', text: '' });
            controller.close();
          });
        },
      }));
    };
  });
  await page.goto('http://127.0.0.1:4321/pricing');
  const open = () => page.locator('[data-helper-open]:visible').first().click();
  await open();
  const box = page.locator('#pilot-text');
  await box.fill('Check my position');
  await box.press('Enter');
  const answer = page.locator('.pilot-text');
  await expect(answer).toHaveText('Here is your answer.');
  await page.evaluate(() => window.dispatchEvent(new Event('lookup')));
  await expect(page.locator('.pilot-now')).toHaveText('Looking up data');
  await expect(answer).toHaveText('Here is your answer.');
  await page.evaluate(() => window.dispatchEvent(new Event('finish')));
  await expect(answer.locator('p')).toHaveText(['Here is your answer.', 'The second paragraph.']);
  await page.reload();
  await open();
  await expect(answer.locator('p')).toHaveText(['Here is your answer.', 'The second paragraph.']);
});

test('long mobile answers open at the first day, even with a large card', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 640 });
  await page.route('**/api/agent', route => route.fulfill({ body: [
    { type: 'card', card: { kind: 'drafts', drafts: [{ label: 'Draft', text: 'Long text. '.repeat(200) }] } },
    { type: 'done', text: Array.from({length:7}, (_,i) => '**Day ' + (i+1) + '** — ' + 'Do this today. '.repeat(12)).join('\n\n') },
  ].map(item => JSON.stringify(item)).join('\n') }));
  await page.goto('http://127.0.0.1:4321/pricing');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.locator('#wall-mobile-menu [data-helper-open]').click();
  await page.locator('#pilot-text').fill('give me a 7 day plan');
  await page.locator('#pilot-text').press('Enter');
  await expect(page.getByText('Day 1', { exact: true })).toBeInViewport();
  await expect(page.locator('[data-d-down]')).toBeVisible();
  await page.locator('[data-d-down]').click();
  await expect(page.locator('.pilot-tools')).toBeInViewport();
});

test('a different account cannot restore the previous maker’s chat or drafts', async ({ page }) => {
  await page.addInitScript(() => {
    const chat = { id: 'one', at: Date.now(), title: 'Private conversation', turns: [{ role: 'maker', text: 'Private question' }] };
    localStorage.setItem('digivated:pilot:v2', JSON.stringify({owner:'other', open:'one', chats:[chat]}));
    localStorage.setItem('sb-fixture-auth-token', JSON.stringify({ access_token:'fixture', refresh_token:'fixture', expires_at:Date.now()/1000+3600, user:{id:'current'} }));
    sessionStorage.setItem('digivated:listing-draft', JSON.stringify({ task:'listing', owner:'other', expires:Date.now()+50000, name:'Private launch' }));
  });
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('action') === 'config') return route.fulfill({ json: { ready:true, url:'https://fixture.supabase.co', key:'fixture' } });
    return route.fulfill({json:{listings:[],profile:{name:'Current',handle:'current',hasLogo:true}}});
  });
  await page.goto('http://127.0.0.1:4321/submit');
  await expect(page.locator('#submit-form [name=name]')).toBeVisible();
  await expect(page.locator('#submit-form [name=name]')).toHaveValue('');
  await page.locator('.wall-ask:visible').first().click();
  await expect(page.locator('[data-d-start]')).toBeVisible();
  await expect(page.locator('[data-d-history] li')).toHaveCount(0);
  await expect(page.getByText('Private question')).toHaveCount(0);
});

test('a buffered answer grows before the first draft card appears', async ({ page }) => {
  const text = 'Start with a clear goal. '.repeat(20).trim();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/api/agent', route => route.fulfill({ body: [
    { type: 'card', card: { kind: 'drafts', drafts: [{ label: 'Draft', text: 'Launch post' }] } },
    { type: 'text', text }, { type: 'done', text },
  ].map(event => JSON.stringify(event)).join('\n') }));
  await page.goto('http://127.0.0.1:4321/pricing');
  await page.locator('[data-helper-open]:visible').first().click();
  await page.locator('#pilot-text').fill('Plan my launch');
  const samples = await page.evaluate(async () => {
    const seen: { words: string, card: boolean }[] = [];
    const observer = new MutationObserver(() => {
      const words = document.querySelector('.pilot-text')?.textContent || '';
      const card = !!document.querySelector('.pilot-made > *');
      if (words || card) seen.push({ words, card });
    });
    observer.observe(document.querySelector('[data-helper]')!, { childList: true, subtree: true });
    document.querySelector<HTMLTextAreaElement>('#pilot-text')!.form!.requestSubmit();
    while (!seen.at(-1)?.card) await new Promise(requestAnimationFrame);
    observer.disconnect();
    return seen;
  });
  expect(samples[0].words.length).toBeGreaterThan(0);
  expect(samples[0].words.length).toBeLessThan(text.length);
  expect(samples.at(-1)).toEqual({ words: text, card: true });
  expect(samples.every((sample, i) => sample.words.startsWith(samples[i - 1]?.words || '') && (!sample.card || sample.words === text))).toBe(true);
});

test('Pilot searches local replies and keeps chats reachable when resized', async ({ page }) => {
  await page.route('**/api/**', route => route.request().url().includes('/api/agent')
    ? route.fulfill({body: JSON.stringify({type:'done',text:'Next availability is tentative.'})+'\n'})
    : route.fulfill({json:{}}));
  await page.goto('http://127.0.0.1:4321/pricing');
  await page.locator('[data-helper-open]:visible').first().click();
  const pilot = page.locator('#wall-pilot');
  await pilot.getByRole('button', {name:'Check the free queue'}).click();
  await expect(pilot.getByText('Next availability is tentative.', {exact:true})).toBeVisible();
  const search = pilot.getByLabel('Search chats');
  await search.fill('no matching phrase');
  await expect(pilot.getByText('No matching chats')).toBeVisible();
  await search.fill('tentative');
  await expect(pilot.locator('[data-d-history] li')).toHaveCount(1);
  await page.setViewportSize({width:390,height:844});
  await pilot.getByRole('button',{name:'Your chats'}).click();
  await expect(search).toBeVisible();
});
