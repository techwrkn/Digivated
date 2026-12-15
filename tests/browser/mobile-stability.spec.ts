import {test,expect} from '@playwright/test';
const base='http://127.0.0.1:4321';
const project={id:'mobile-card',name:'Mobile Card',description:'A useful project',creator:'Builder',category:'Business',url:'https://example.com',image:'',status:'approved',pick:true,views:5};

for(const width of [320,375,390])test(`mobile controls and project card stay at a stable viewport at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:812});
 await page.route('**/api/projects*',route=>route.fulfill({json:{items:[project],next:null}}));
 await page.goto(base+'/discover');
 await expect(page.getByRole('button',{name:'Open Mobile Card'})).toBeVisible();
 const search=page.getByRole('searchbox',{name:'Search products or makers'});
 expect(await search.evaluate(element=>parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
 const open=page.getByRole('button',{name:'Open Mobile Card'});
 expect(await open.evaluate(element=>getComputedStyle(element).touchAction)).toBe('manipulation');
 for (const select of await page.locator('.dg-dir-filters select').all()) {
  expect(await select.evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(16);
 }
 await open.scrollIntoViewIfNeeded();
 const before=await page.evaluate(()=>scrollY);
 await open.evaluate(element=>(element as HTMLElement).click());
 await expect(page.locator('#wall-focus-title')).toHaveText('Mobile Card');
 expect(await page.evaluate(()=>({scale:visualViewport?.scale,overflow:document.documentElement.scrollWidth-innerWidth}))).toEqual({scale:1,overflow:0});
 await page.locator('.wall-focus-close').evaluate(element=>(element as HTMLElement).click());
 expect(Math.abs((await page.evaluate(()=>scrollY))-before)).toBeLessThanOrEqual(2);
});

test('resource search and category picker use iOS-safe text sizes',async({page})=>{
 await page.setViewportSize({width:375,height:812});
 await page.goto(base+'/tools');
 for(const locator of [page.locator('[data-link-search]'),page.locator('[data-link-select]')]){
  await expect(locator).toBeVisible();
  expect(await locator.evaluate(element=>parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
 }
});

test('homepage stats fit at narrow sizes and between the desktop sidebars', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/**', route => route.fulfill({ json: { items: [], next: null } }));
  await page.goto(base + '/');
  await page.evaluate(() => document.fonts.ready);
  const stats = page.locator('.home-stats');
  await expect(stats.locator('[data-home-metric]')).toHaveCount(3);
  await expect(page.locator('.home-stats-source time[data-stats-asof]')).toHaveCount(1);

  for (const width of [320, 390, 520, 681, 1200, 1366, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    const hero = (await page.locator('.home-hero').boundingBox())!;
    const content = (await page.locator('.dg-workspace-content').boundingBox())!;
    expect(hero.x).toBeGreaterThanOrEqual(content.x - 1);
    expect(hero.x + hero.width).toBeLessThanOrEqual(content.x + content.width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width < 680) await expect(page.locator('#home-launch-url')).toHaveCSS('font-size', '16px');
    for (const counts of [['72', '2', '8,701'], ['12,345', '987', '1,234,567']]) {
      const layout = await stats.evaluate((list, values) => {
        const selectors = ['[data-stat-products]', '[data-site-online]', '[data-site-visits]'];
        const counters = selectors.map(selector => list.querySelector(selector)!);
        counters.forEach((counter, i) => { counter.dispatchEvent(new CustomEvent('digivated:metric', { detail: values[i], cancelable: true })); });
        const bounds = list.closest('.home-hero')!.getBoundingClientRect();
        return counters.map(counter => {
          const cell = counter.closest('dd')!.getBoundingClientRect();
          return cell.left >= bounds.left - 1 && cell.right <= bounds.right + 1 && cell.width > 0;
        });
      }, counts);
      for (const fits of layout) expect(fits, `stats fit at ${width}px with ${counts.join(' / ')}`).toBe(true);
    }
  }
});

for(const width of [320,375])test(`primary mobile routes never force sideways scrolling at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:812});
 for(const path of ['/','/discover','/news','/tools','/membership','/dashboard','/login','/launch']){
  await page.goto(base+path);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path).toBe(true);
 }
});


test('touch devices keep static navigation and skip pointer effects', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    const effects: string[] = [];
    page.on('request', request => {
      if (/\/DigivatedSurfaces[.\w-]*\.js$/.test(new URL(request.url()).pathname)) effects.push(request.url());
    });
    await page.goto('http://127.0.0.1:4321/');
    await expect(page.getByRole('navigation', { name: 'Browse launches' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'This week’s launches' })).toBeVisible();
    await page.goto('http://127.0.0.1:4321/saved');
    await expect(page.getByRole('heading', { name: 'Saved', exact: true })).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Saved items (0)' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'New collection' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Nothing saved yet.' })).toBeVisible();
    await expect(page.getByLabel('Search saved items')).toBeHidden();
    await page.getByRole('button', { name: 'New collection' }).click();
    const collection = page.getByRole('dialog', { name: 'New collection' });
    await collection.getByRole('textbox', { name: 'Name', exact: true }).fill('Weekend tools');
    await collection.getByRole('button', { name: 'Save collection' }).click();
    await expect(page.getByRole('heading', { name: 'Weekend tools' })).toBeVisible();
    expect(effects).toEqual([]);
  } finally {
    await context.close();
  }
});

for (const width of [320, 390, 1440]) test(`Community stays readable when selected at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 850 });
  await page.goto('http://127.0.0.1:4321/community');
  const mobile = width < 1024;
  if (mobile) {
    await expect(page.locator('.tabbar')).toBeVisible();
    await expect(page.locator('.tabbar a.is-submit')).toHaveAttribute('href', '/launch');
    await page.locator('.drawer-toggle').click();
  }
  const nav = page.locator(mobile ? '#explore-navigation' : '.side-nav');
  const link = nav.getByRole('link', { name: 'Community', exact: true });
  await expect(link).toHaveAttribute('aria-current', 'page');
  const selected = await link.evaluate(node => getComputedStyle(node).backgroundColor);
  expect(selected).not.toBe('rgba(0, 0, 0, 0)');
  await link.hover();
  await expect(link).toHaveCSS('background-color', selected);
  await expect(link).toBeVisible();
});

test('topics follow the Threads column layout and fit the narrowest phone', async ({page}) => {
  await page.setViewportSize({width:320,height:812});
  await page.route('**/api/threads*', route=>route.fulfill({json:{items:[],counts:{}}}));
  await page.goto(base+'/threads');
  const topics = page.locator('.dg-forum-topics');
  await expect(topics).toHaveJSProperty('open',false);
  await topics.locator('summary').click();
  await expect(topics).toHaveJSProperty('open',true);
  for (const selector of ['.dg-forum-header','.dg-forum-tools','.dg-forum-topics']) {
    expect(await page.locator(selector).evaluate(el=>el.getBoundingClientRect().right)).toBeLessThanOrEqual(320);
  }
  await page.setViewportSize({width:1101,height:812});
  await expect(topics).toHaveJSProperty('open',true);
  await page.setViewportSize({width:1100,height:812});
  await expect(topics).toHaveJSProperty('open',false);
  await page.setViewportSize({width:1101,height:812});
  await expect(topics).toHaveJSProperty('open',true);
});

test('phone ranking explanation fits on screen and the drawer closes with Escape',async ({page})=>{
  await page.route('**/api/projects?*',r=>r.fulfill({json:{items:[{...project,date:new Date().toISOString()}],next:null}}));
  await page.setViewportSize({width:320,height:812});
  await page.goto(base);
  const drawer=page.locator('[data-navigation]');
  await drawer.locator('summary').click();
  await expect(drawer).toHaveJSProperty('open',true);
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveJSProperty('open',false);
  await page.locator('.board-rank-info summary').click();
  const panel=page.locator('.board-rank-panel');
  await expect(panel).toBeVisible();
  expect(await panel.evaluate(el=>el.getBoundingClientRect().right)).toBeLessThanOrEqual(320);
});

test('mobile theme persists and zero unread badges stay empty',async ({page})=>{
  await page.setViewportSize({width:320,height:812});
  await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'});
  await page.goto(base);
  await page.getByRole('button',{name:'Switch to dark mode'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('#header-account-dot')).toBeHidden();
  await expect(page.locator('#header-account-dot')).toHaveText('');
  await page.getByRole('button',{name:'Switch to light mode'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
});

test('smoke leaves the original launch heading readable and respects reduced motion', async ({page})=>{
  await page.setViewportSize({width:320,height:812});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.route('**/api/**',route=>route.fulfill({json:{items:[],next:null}}));
  await page.goto(base);
  const heading = page.getByRole('heading',{level:1,name:'Digivated: Launch it. Get seen.',exact:true});
  await expect(heading).toBeVisible();
  const smoke = heading.locator('.smoke-ink[aria-hidden=true]');
  await heading.hover();
  await expect(smoke).toHaveCount(0);
  const box = await heading.boundingBox();
  await page.mouse.move(0,0);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await heading.hover();
  await expect(smoke).toHaveCount(2);
  const letters = heading.locator('.smoke-ink > span');
  await expect(letters).toHaveCount("Launchit.Getseen.".length);
  const delays = await letters.evaluateAll(nodes => nodes.map(node => node.getAnimations()[0].effect!.getTiming().delay));
  expect(delays.every((value,i)=>!i || value > delays[i-1])).toBe(true);
  expect(await heading.boundingBox()).toEqual(box);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
  await expect(smoke).toHaveCount(0);
  await page.mouse.move(0,0);
  await heading.hover();
  await expect(smoke).toHaveCount(0);
  await expect(heading).toBeVisible();
  await expect(page.locator('[data-home-launch]')).toHaveAttribute('action','/launch');
});
