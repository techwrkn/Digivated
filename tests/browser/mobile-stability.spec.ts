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

for(const width of [320,375])test(`primary mobile routes never force sideways scrolling at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:812});
 for(const path of ['/','/discover','/news','/tools','/membership','/dashboard','/login','/launch']){
  await page.goto(base+path);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path).toBe(true);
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

test('mobile theme persists and zero unread badges stay empty',async ({page})=>{
  await page.setViewportSize({width:320,height:812});
  await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'});
  await page.goto(base);
  await page.getByRole('button',{name:'Switch to dark mode'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  // Signed-out visitors see no notification bell or unread count.
  await expect(page.locator('[data-wall-bell]')).toBeHidden();
  await expect(page.locator('[data-wall-bell-count]')).toHaveText('');
  await page.getByRole('button',{name:'Switch to light mode'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
});

