import {test,expect} from '@playwright/test';
const base='http://127.0.0.1:4321';
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>sessionStorage.setItem('digivated-announcement-seen-v2','1'));
 await page.route('**/api/**',r=>{
  const items=new URL(r.request().url()).pathname==='/api/projects'?[{id:'motion-fixture',name:'Motion project',creator:'Builder',category:'Apps',status:'featured',date:new Date().toISOString(),pageUrl:'/projects/listing/motion-fixture',url:'https://example.invalid',image:'/digivated-dark-mark.svg',description:'An independent project.'}]:[];
  return r.fulfill({json:{ready:false,items,next:null,views:{},counts:{}}});
 });
});
test('launch rows stay lightweight and calm under reduced motion',async({page})=>{
 await page.setViewportSize({width:1440,height:950});await page.goto(base+'/');
 const row=page.locator('[data-launch-id="motion-fixture"]');
 await expect(row).toBeVisible();
 await row.hover();
 const costs=await page.locator('.dg-row,.dg-vote').evaluateAll(elements=>elements.map(e=>getComputedStyle(e).backdropFilter));
 expect(costs.length).toBeGreaterThan(0);
 expect(costs.every(blur=>blur==='none')).toBe(true);
 await page.emulateMedia({reducedMotion:'reduce'});
 expect(await row.evaluate(e=>getComputedStyle(e).animationName)).toBe('none');
 await expect(row).toBeVisible();
});
test('reduced motion keeps all content visible and native search focus working',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await page.setViewportSize({width:390,height:900});await page.goto(base+'/');
 await expect(page.locator('#dg-home-title')).toBeVisible();
 await expect(page.locator('[data-site-backdrop]')).toHaveCount(0);
 expect(await page.locator('.dg-title-accent').evaluate(node => getComputedStyle(node, '::after').animationName)).toBe('none');
 const [hero, title, actions] = await Promise.all(['[data-discovery-hero]', '#dg-home-title', '.dg-hero-actions'].map(selector => page.locator(selector).boundingBox()));
 for (const bounds of [title, actions]) {
  expect(bounds!.x).toBeGreaterThanOrEqual(hero!.x);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(hero!.x + hero!.width + 1);
 }
 expect(title!.x + title!.width / 2).toBeCloseTo(actions!.x + actions!.width / 2, 0);

 expect(await page.evaluate(()=>document.getAnimations().filter(a=>a.id==='digivated-content-entrance').length)).toBe(0);
 expect(await page.locator('.dg-home-hero').evaluate(e=>getComputedStyle(e).animationName)).toBe('none');
 const login = page.getByRole('link', { name: 'Log In', exact: true });
 await login.focus();
 await page.keyboard.press('/');await expect(page.locator('#unified-search-input')).toBeFocused();
 await page.keyboard.press('Escape');await expect(login).toBeFocused();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('section entrances never leave content hidden and stop after completion',async({page})=>{
 await page.goto(base+'/');await expect(page.locator('#dg-home-title')).toBeVisible();
 await expect.poll(()=>page.locator('#dg-home-title').evaluate(e=>Number(getComputedStyle(e).opacity))).toBe(1);
 await page.locator('#this-week .dg-list-head').scrollIntoViewIfNeeded();
 await expect.poll(()=>page.locator('#this-week .dg-list-head').evaluate(e=>Number(getComputedStyle(e).opacity))).toBe(1);
 await expect.poll(()=>page.evaluate(()=>document.getAnimations().filter(a=>a.id==='digivated-content-entrance').length)).toBe(0);
});
test('hero stays readable when JavaScript is disabled',async({browser})=>{
 const c=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:900}});const p=await c.newPage();await p.goto(base+'/');
 await expect(p.locator('#dg-home-title')).toBeVisible();
 await expect(p.locator('[data-site-backdrop]')).toHaveCount(0);
 const menu = p.locator('.site-menu-trigger');
 await menu.click();
 await expect(p.getByRole('navigation',{name:'Site menu'}).getByRole('link',{name:'New Launch',exact:true})).toHaveAttribute('href','/launch');
 await menu.click();
 expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await p.getByRole('searchbox').fill('indie projects');
 await p.getByRole('button',{name:'Search products',exact:true}).click();
 await expect(p).toHaveURL(/\/discover\?q=indie\+projects$/);
 await c.close();
});
test('resources search and home hero actions stay usable',async({page})=>{
 await page.setViewportSize({width:390,height:900});
 await page.goto(base+'/tools');
 await page.keyboard.press('/');
 await expect(page.locator('#discovery-search')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.goto(base+'/');
 await expect(page.locator('[data-ascii-field],.ascii-ambient')).toHaveCount(0);
 await expect(page.locator('.dg-hero-panel [role=timer]')).toHaveCount(0);
 await page.locator('.dg-home-hero').getByRole('link',{name:'Launch My Product',exact:true}).click();
 await expect(page).toHaveURL(base + '/launch');
});

test('the homepage accent follows system motion preferences and launch links stay usable', async ({ page }) => {
 await page.setViewportSize({ width: 1440, height: 900 });
 await page.goto(base + '/');
 const accent = page.locator('.dg-title-accent');
 const animation = () => accent.evaluate(node => getComputedStyle(node, '::after').animationName);
 expect(await accent.evaluate(node => getComputedStyle(node, '::after').backgroundImage)).toContain('linear-gradient');
 await expect.poll(animation).toContain('dg-accent-in');
 await expect(page.locator('[data-scene-toggle]')).toHaveCount(0);
 await page.emulateMedia({ reducedMotion: 'reduce' });
 await expect(page.locator('[data-site-backdrop]')).toHaveCount(0);
 await expect.poll(animation).toBe('none');
 await page.emulateMedia({ reducedMotion: 'no-preference' });
 await expect.poll(animation).toContain('dg-accent-in');

 await page.locator('.dg-home-hero').getByRole('link', { name: 'Launch My Product', exact: true }).focus();
 await page.keyboard.press('Enter');
 await expect(page).toHaveURL(base + '/launch');
});


test('public and account layouts use a static background without decorative canvas', async ({ page }) => {
 await page.setViewportSize({ width: 1440, height: 900 });
 for (const path of ['/', '/discover', '/threads', '/news', '/tools', '/login', '/dashboard', '/start', '/launch']) {
  await page.goto(base + path);
  await expect(page.locator('[data-site-backdrop], [data-ascii-field], .ascii-ambient, .ascii-rule')).toHaveCount(0);
  await expect(page.locator('body')).toHaveCSS('background-image', 'none');
 }
});

test('search stays usable in forced colors', async ({ page }) => {
 await page.emulateMedia({ forcedColors: 'active' });
 await page.goto(base + '/discover');
 await page.keyboard.press('/');
 await expect(page.locator('#unified-search-input')).toBeFocused();
});

test('the centered homepage leads into launch search below the activity counts', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + '/');
  const hero = page.locator('[data-discovery-hero]');
  await expect(hero).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(hero).toHaveCSS('background-image', /^radial-gradient/);
  await expect(hero).toHaveCSS('border-top-width', '0px');
  await expect(hero).toHaveCSS('box-shadow', 'none');
  await expect(hero).not.toHaveAttribute('data-nav-reflection', '');
  const title = (await hero.getByRole('heading').boundingBox())!;
  const frame = (await page.locator('#main').boundingBox())!;
  expect(title.x + title.width / 2).toBeCloseTo(frame.x + frame.width / 2, 0);
  const search = page.locator('#dg-launch-search');
  await expect(search).toBeVisible();
  const panel = (await page.locator('.dg-hero-panel').boundingBox())!;
  expect((await search.boundingBox())!.y).toBeGreaterThan(panel.y + panel.height);
});

test('sidebar and launch actions work with reduced motion and no hydrated visual effects', async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(base+'/');
  await expect(page.locator('[data-react-bits]')).toHaveCount(0);
  await expect(page.locator('.dg-home-hero').getByRole('link',{name:'Launch My Product',exact:true})).toHaveAttribute('href','/launch');
  await page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('link',{name:'Directory'}).press('Enter');
  await expect(page).toHaveURL(base+'/discover');
});
