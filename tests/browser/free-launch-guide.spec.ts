import {test,expect} from '@playwright/test';
const base='http://127.0.0.1:4321';
const scheduledAt='2026-11-23T00:00:00.000Z';
const badge='<a href="https://digivated.com/projects/listing/badge-fixture" data-digivated-project="badge-fixture">[ listed on Digivated ]</a>';
async function signedIn(page){
 const user={id:'badge-owner',email:'builder@example.com',email_confirmed_at:new Date().toISOString()};
 const expires=Math.floor(Date.now()/1000)+3600;
 const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,email:user.email,exp:expires})).toString('base64url'),'fixture'].join('.');
 await page.addInitScript(({token,user,expires})=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',expires_at:expires,expires_in:3600,token_type:'bearer',user})),{token,user,expires});
 await page.route('https://fixture.supabase.co/**',route=>route.fulfill({json:user}));
 await page.route('**/api/**',route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/project-account')return route.fulfill({json:url.searchParams.get('action')==='config'?{ready:true,url:'https://fixture.supabase.co',key:'sb_publishable_fixture'}:{id:user.id,email:user.email,mailboxVerified:true,submissions:[{id:'badge-fixture',name:'Orbit',date:'2026-11-14',status:'pending',launch:{kind:'free',scheduledAt,badge}}]}});
  if(url.pathname==='/api/submissions'){
   if(route.request().method()==='GET')return route.fulfill({json:{instant:null,nextFreeLaunch:scheduledAt}});
   const body=route.request().postDataJSON();
   return route.fulfill({status:body.action==='verify-badge'?200:201,json:body.action==='verify-badge'?{verified:true,scheduledAt}:{ok:true,id:'badge-fixture',status:'pending',launch:{kind:'free',scheduledAt,badge}}});
  }
  return route.fulfill({json:{ready:false,items:[],counts:{}}});
 });
}
for(const width of [390,1440])test(`free launch instructions, saved badge and verified state at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});await signedIn(page);
 await page.goto(base+'/launch');
 await page.getByRole('button', { name: 'Enter details manually' }).click();
 await expect(page.locator('#submission-details')).toBeVisible();
 await expect(page.getByLabel('Project URL')).toBeVisible();
 const form = page.locator('#project-form');
 // Stripe-style layout: each step is its own white card on the page background.
 await expect(page.locator('#sub-step-details')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
 await expect(page.locator('.launch-start')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
 expect((await form.boundingBox())!.width).toBeLessThanOrEqual(Math.min(740,width));
 const sections = page.locator('#submission-details fieldset[id^=sub-step], #launch-editor > .submission-review');
 const boxes = await sections.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
 expect(boxes).toHaveLength(5);
 for (let i=1; i<boxes.length; i++) {
  expect(boxes[i].top).toBeGreaterThanOrEqual(boxes[i-1].bottom-1);
  expect(boxes[i].right).toBeLessThanOrEqual(width);
 }
 const guide = page.getByText('How free launches work', { exact: true });
 await expect(page.locator('.free-launch-guide')).toBeHidden();
 await guide.click();
 await expect(page.locator('.free-launch-guide')).toBeVisible();
 await expect(page.locator('.free-launch-guide')).toContainText('schedule for 9:00 AM Eastern');
 await expect(page.locator('.free-launch-guide li')).toHaveCount(3);
 await expect(page.locator('.free-launch-guide a')).toHaveAttribute('href', '/dashboard#account-submissions');
 await guide.click();
 const preview = page.getByText('Preview your public listing', { exact: true });
 await expect(page.locator('[data-listing-name]')).toBeHidden();
 await preview.click();
 await expect(page.locator('[data-listing-name]')).toBeVisible();
 await preview.click();
 for(const [name,value] of Object.entries({name:'Orbit',url:'https://example.com',description:'A useful workspace for independent builders to organize projects.',creator:'Builder'}))await page.locator(`#project-form [name=${name}]`).fill(value);
 await page.locator('#project-form [name=category]').selectOption('Developer Tools');
 await preview.click();
 await expect(page.locator('[data-listing-name]')).toHaveText('Orbit');
 await expect(page.locator('[data-listing-category]')).toHaveText('Developer Tools');
 await expect(page.locator('.submission-listing-preview')).toHaveClass(/dg-project-tile/);
 await preview.click();
 const image=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=64;c.getContext('2d')!.fillRect(0,0,64,64);return c.toDataURL('image/png').split(',')[1];});
 await page.locator('#project-image').setInputFiles({name:'logo.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
 await page.locator('#project-form [name=consent]').check();
 await expect(page.locator('#launch-mode')).toHaveValue('now');
 await page.locator('#launch-mode').selectOption('date');
 await page.locator("#launch-date").fill("2032-07-04");
 await expect(page.locator("#submission-review-date")).toContainText("Sunday, July 4, 2032 at 9:00 AM Eastern");
 await page.locator('#project-form button[type=submit]').click();
 await expect(page.locator('#submission-badge')).toBeVisible();
 const picker=page.locator('#submission-badge [data-badge-picker]');
 await expect(picker.locator('[data-badge-style]')).toHaveCount(3);
 await expect(picker.locator('[data-badge-style=text] .listed-preview')).toBeVisible();
 await expect(picker.locator('[data-badge-style=text] code')).toContainText('data-digivated-project="badge-fixture"');
 await expect(picker.locator('[data-badge-style=text] code')).toHaveText(badge);
 await page.context().grantPermissions(['clipboard-read','clipboard-write']);
 await expect(picker.getByRole('radio',{name:/^(Honey|Mint|Iris)$/})).toHaveCount(0);
 await picker.getByRole('radio',{name:'White',exact:true}).click();
 await expect(picker.locator('.listed-preview:visible svg')).toBeVisible();
 await picker.locator('[data-copy-badge=minimal-light]').click();
 await expect(picker.locator('[data-copy-badge=minimal-light]')).toHaveText('Copied ✓');
 const html=await page.evaluate(()=>navigator.clipboard.readText());
 expect(html).toContain('data-digivated-project="badge-fixture"');
 expect(html).toContain('?theme=minimal-light');
 expect(html).toContain('<img');
 await picker.getByRole('radio',{name:'White',exact:true}).press('ArrowRight');
 await expect(picker.getByRole('radio',{name:'Black',exact:true})).toBeChecked();
 await expect(page.locator('#submission-badge-launch')).toContainText('November 23, 2026');
 await expect(page.locator('#submission-badge-launch')).toContainText('November 23, 2026 at 9:00 AM Eastern.');
 await expect(page.locator('#sub-step-details')).toBeHidden();
 await expect(page.locator('#submission-badge .fl-tracker [aria-current=step]')).toContainText('Badge verified');
 await page.goto(base+'/dashboard?tab=profile#project-badge-fixture');
 await expect(page).toHaveURL(/\/dashboard#project-badge-fixture$/);
 await expect(page.locator('#project-badge-fixture')).toBeInViewport();
 if(width===390){
  await page.goto(base+'/login?next='+encodeURIComponent('/dashboard#project-badge-fixture'));
  await expect(page).toHaveURL(/\/dashboard#project-badge-fixture$/);
  await expect(page.locator('#project-badge-fixture')).toBeInViewport();
 }
 await expect(page.locator('[data-submission-state]')).toHaveText('Action needed');
 await expect(page.locator('.account-launch')).toContainText('We check automatically every 5 minutes.');
 await expect(page.locator('.account-launch [data-badge-style]')).toHaveCount(3);
 await page.locator('[data-verify-badge]').click();
 await expect(page.locator('[data-submission-state]')).toHaveText('Scheduled');
 await expect(page.locator('.account-launch')).toContainText('at 9:00 AM Eastern');
 await expect(page.locator('.account-launch')).toContainText('Keep your badge on your site.');
 await expect(page.locator('[data-copy-badge]')).toHaveCount(0);
 await expect(page.locator('.fl-tracker [aria-current=step]')).toContainText('Launch day');
 const later=page.locator('[data-badge-later]');
 await expect(later).toBeVisible();
 await later.locator('summary').click();
 await expect(later.locator('[data-copy-badge]:visible')).toHaveCount(1);
 await later.getByRole('radio',{name:'Plain'}).click();
 await expect(later.locator('[data-copy-badge=text]')).toBeVisible();
 const bounds=await page.locator('.account-launch').boundingBox();
 expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(width+1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});

test('saved screen verifies the badge without leaving the page',async({page})=>{
 await page.setViewportSize({width:390,height:900});await signedIn(page);
 await page.goto(base+'/launch');
 await page.getByRole('button', { name: 'Enter details manually' }).click();
 for(const [name,value] of Object.entries({name:'Orbit',url:'https://example.com',description:'A useful workspace for independent builders to organize projects.',creator:'Builder'}))await page.locator(`#project-form [name=${name}]`).fill(value);
 await page.locator('#project-form [name=category]').selectOption('Developer Tools');
 const image=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=64;c.getContext('2d')!.fillRect(0,0,64,64);return c.toDataURL('image/png').split(',')[1];});
 await page.locator('#project-image').setInputFiles({name:'logo.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
 await page.locator('#project-form [name=consent]').check();
 await expect(page.locator('#launch-mode')).toHaveValue('now');
 await page.locator('#launch-mode').selectOption('date');
 await page.locator("#launch-date").fill("2032-07-04");
 await expect(page.locator("#submission-review-date")).toContainText("Sunday, July 4, 2032 at 9:00 AM Eastern");
 await page.locator('#project-form button[type=submit]').click();
 const verify=page.locator('#submission-badge-verify');
 await expect(verify).toBeVisible();
 await expect(page.locator('#submission-badge-dashboard')).toBeVisible();
 await verify.click();
 await expect(page.locator('#submission-badge-status')).toContainText('Badge verified. Your launch is scheduled for November 23, 2026');
 await expect(page.locator('#submission-badge .fl-tracker [aria-current=step]')).toContainText('Launch day');
 await expect(verify).toBeHidden();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('badge examples stay optional and share one account link', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:4321/badges');
  const styles = page.getByRole('region', { name: 'Badge styles' });
  const accountLinks = styles.locator('a[href^="/dashboard"]');
  await expect(accountLinks).toHaveCount(1);
  await expect(accountLinks.first()).toHaveAttribute('href', '/dashboard#account-submissions');

  for (const style of ['minimal-light', 'minimal-dark']) {
    const card = styles.locator('[data-badge-style='+style+']');
    await expect(card.getByRole('img', { name: 'Listed on Digivated · 24 upvotes' })).toBeVisible();
    await expect(card.locator('svg image')).toHaveCount(style === 'minimal-dark' ? 1 : 0);
    await card.locator('summary').click();
    await expect(card.locator('code')).toContainText('?theme='+style);
  }
  await expect(styles.locator('[data-badge-style]')).toHaveCount(3);
  await expect(styles.locator('[data-badge-style=honey], [data-badge-style=mint], [data-badge-style=iris]')).toHaveCount(0);
  {
    const card = styles.locator('[data-badge-style=text]');
    await expect(card.locator('.listed-preview')).toHaveText('[ listed on Digivated ]');
    await expect(card.locator('summary')).toBeVisible();
    await expect(card.locator('code')).toBeHidden();
    await card.getByText('Example embed code', { exact: true }).click();
    await expect(card.locator('code')).toContainText('data-digivated-project="YOUR_PROJECT_ID"');
    await expect(card.locator('code')).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('product URL opens an editable draft without publishing', async ({ page }) => {
 await signedIn(page);
 const actions: string[] = [];
 await page.route('**/api/submissions', async route => {
  if (route.request().method() !== 'POST') return route.fallback();
  const body = route.request().postDataJSON();
  actions.push(body.action);
  if (body.action === 'read-site') return route.fulfill({json:{name:'Orbit',description:'An independent planning tool for product makers.'}});
  return route.fallback();
 });
 await page.goto(base+'/launch');
 await expect(page.getByLabel('Project name')).toBeHidden();
 await expect(page.locator('#submission-account-status')).toBeVisible();
 for (const width of [320, 390, 1440]) {
  await page.setViewportSize({ width, height: 900 });
  const form = (await page.locator('#project-form').boundingBox())!;
  const field = (await page.getByLabel('Project URL').boundingBox())!;
  const primary = (await page.getByRole('button', { name: 'Draft from link' }).boundingBox())!;
  const manual = (await page.getByRole('button', { name: 'Enter details manually' }).boundingBox())!;
  expect(field.x - form.x).toBeGreaterThanOrEqual(16);
  expect(form.x + form.width - field.x - field.width).toBeGreaterThanOrEqual(16);
  expect(primary.x).toBeCloseTo(field.x, 0);
  expect(primary.y - field.y - field.height).toBeGreaterThanOrEqual(10);
  expect(manual.y >= primary.y + primary.height || manual.x >= primary.x + primary.width + 12).toBe(true);
  const bottomInset = form.y + form.height - manual.y - manual.height;
  expect(bottomInset).toBeGreaterThanOrEqual(12);
  expect(bottomInset).toBeLessThanOrEqual(32);
 }
 await page.getByLabel('Project URL').fill('example.com');
 await page.locator('#project-import').click();
 await expect(page.getByLabel('Project name')).toHaveValue('Orbit');
 await expect(page.getByLabel('Project URL')).toHaveValue('https://example.com');
 await expect(page.locator('#submission-badge')).toBeHidden();
 expect(actions).toContain('read-site');
 expect(actions.filter(action => !action)).toHaveLength(0);
});

// Onboarding: visitors start with their link, sign up, and come back to a drafted form.
async function makerSession(page, { start, metadata = {} }: { start?: object, metadata?: object } = {}) {
 const user = { id: 'maker-fixture', email: 'ada@example.com', email_confirmed_at: new Date().toISOString(), user_metadata: metadata };
 const expires = Math.floor(Date.now() / 1000) + 3600;
 const token = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ sub: user.id, email: user.email, exp: expires })).toString('base64url'), 'fixture'].join('.');
 await page.addInitScript(({ token, user, expires, start }) => {
  if (sessionStorage.getItem('maker-seeded')) return;
  sessionStorage.setItem('maker-seeded', '1');
  localStorage.setItem('sb-fixture-auth-token', JSON.stringify({ access_token: token, refresh_token: 'fixture', expires_at: expires, expires_in: 3600, token_type: 'bearer', user }));
  if (start) localStorage.setItem('digivated:launch-start:v1', JSON.stringify({ ...start, at: Date.now() }));
 }, { token, user, expires, start });
 await page.route('https://fixture.supabase.co/**', route => route.fulfill({ json: user }));
 const reads: string[] = [];
 await page.route('**/api/**', route => {
  const url = new URL(route.request().url());
  if (url.pathname === '/api/project-account') return route.fulfill({ json: url.searchParams.get('action') === 'config' ? { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture' } : { email: user.email, submissions: [], mailboxVerified: true } });
  if (url.pathname === '/api/submissions') {
   if (route.request().method() === 'GET') return route.fulfill({ json: { instant: null, nextFreeLaunch: scheduledAt } });
   const body = route.request().postDataJSON();
   if (body.action === 'read-site') { reads.push(body.url); return route.fulfill({ json: { name: 'Orbit', description: 'A calm workspace for indie makers to plan and share launches.', category: 'Developer Tools', url: body.url } }); }
   if (body.action === 'plan') return route.fulfill({ json: { plan: 'free', name: 'Free', limit: 1, used: 0, remaining: 1, instant: false, offers: {} } });
   if (body.action === 'reserve-badge') return route.fulfill({ json: { id: 'reserved-fixture', token: 'signed-fixture' } });
   return route.fulfill({ status: 400, json: { error: 'Unexpected request.' } });
  }
  return route.fulfill({ json: { ready: false, items: [], counts: {} } });
 });
 return reads;
}

test('signed-out visitors start with their link and carry it into sign-up', async ({ page }) => {
 await page.setViewportSize({ width: 390, height: 900 });
 const errors: string[] = [];
 page.on('pageerror', error => errors.push(error.message));
 await page.route('**/api/project-account**', route => route.fulfill({ json: { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture', google: true } }));
 await page.goto(base + '/launch');
 await expect(page.getByLabel('Project URL')).toBeVisible();
 await expect(page.locator('#launch-editor')).toBeHidden();
 await expect(page.locator('#submission-account-callout')).toContainText('free account');
 await expect(page.locator('[data-launch-signin]')).toHaveAttribute('href', '/login?next=%2Flaunch');
 await page.getByLabel('Project URL').fill('orbit.dev');
 await page.getByRole('button', { name: 'Draft from link' }).click();
 await page.waitForURL(/\/login\?mode=signup&next=%2Flaunch$/);
 await expect(page.locator('#login-subtitle')).toHaveText('Create your free account to launch orbit.dev.');
 await expect(page.locator('#login-google')).toBeVisible();
 const start = await page.evaluate(() => JSON.parse(localStorage.getItem('digivated:launch-start:v1') || 'null'));
 expect(start.url).toBe('https://orbit.dev');
 expect(errors).toEqual([]);
});

test('signed-out visitors can choose manual entry and still sign up first', async ({ page }) => {
 await page.route('**/api/project-account**', route => route.fulfill({ json: { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture' } }));
 await page.goto(base + '/launch');
 await page.getByRole('button', { name: 'Enter details manually' }).click();
 await page.waitForURL(/\/login\?mode=signup&next=%2Flaunch$/);
 await expect(page.locator('#login-subtitle')).toHaveText('Launch for free, upvote what you like and get feedback from other builders.');
 const start = await page.evaluate(() => JSON.parse(localStorage.getItem('digivated:launch-start:v1') || 'null'));
 expect(start.manual).toBe(true);
});

for (const width of [390, 1440]) test(`back from sign-up, the form drafts itself from the saved link at ${width}px`, async ({ page }) => {
 await page.setViewportSize({ width, height: 900 });
 const errors: string[] = [];
 page.on('pageerror', error => errors.push(error.message));
 const reads = await makerSession(page, { start: { url: 'https://orbit.dev' }, metadata: { full_name: 'Ada Lovelace' } });
 await page.goto(base + '/launch');
 await expect(page.locator('#submission-account-callout')).toBeHidden();
 await expect(page.locator('#launch-editor')).toBeVisible();
 await expect(page.locator('#project-form [name=name]')).toHaveValue('Orbit');
 await expect(page.locator('#project-form [name=category]')).toHaveValue('Developer Tools');
 await expect(page.locator('#project-form [name=creator]')).toHaveValue('Ada Lovelace');
 await expect(page.locator('#project-form [name=email]')).toHaveValue('ada@example.com');
 await expect(page.locator('#project-import-status')).toContainText('imported from orbit.dev');
 expect(reads).toEqual(['https://orbit.dev']);
 expect(await page.evaluate(() => localStorage.getItem('digivated:launch-start:v1'))).toBeNull();
 expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 expect(errors).toEqual([]);
});

test('signed-in makers can paste a link to draft right away, and manual entry still opens the form', async ({ page }) => {
 const reads = await makerSession(page);
 await page.goto(base + '/launch');
 await expect(page.locator('#submission-account-status')).toContainText('ada@example.com');
 await expect(page.locator('#launch-editor')).toBeHidden();
 await page.getByLabel('Project URL').focus();
 await page.evaluate(() => {
  const field = document.querySelector('#project-form [name=url]') as HTMLInputElement;
  field.value = 'orbit.dev';
  field.dispatchEvent(new ClipboardEvent('paste', { bubbles: true }));
 });
 await expect(page.locator('#project-form [name=name]')).toHaveValue('Orbit');
 await expect(page.locator('#project-form [name=creator]')).toHaveValue('');
 expect(reads).toEqual(['https://orbit.dev']);
});

test('Starter can switch between instant and a scheduled weekend launch', async ({ page }) => {
  await signedIn(page);
  let submitted;
  await page.route('**/api/submissions', async route => {
    const body = route.request().postDataJSON();
    if (body.action === 'plan') return route.fulfill({ json: {
      plan: 'starter', name: 'Starter', instant: true, used: 0, limit: 3, remaining: 3,
    } });
    if (body.action) return route.fallback();
    submitted = body;
    return route.fulfill({ status: 201, json: { status: 'pending', launch: {
      scheduledAt: body.launchAt, planApprovedAt: new Date().toISOString(),
    } } });
  });
  await page.goto(base + '/launch');
  await page.getByRole('button', { name: 'Enter details manually' }).click();
  const form = page.locator('#project-form');
  await expect(form.locator('#launch-mode')).toHaveValue('now');
  await expect(form.locator('#launch-date')).toBeDisabled();
  await form.locator('#launch-mode').selectOption('date');
  await form.locator('#launch-date').fill('2032-07-04');
  await expect(form.locator('#badge-first')).toBeHidden();
  for (const [name, value] of Object.entries({ name:'Orbit', url:'https://example.com', description:'A useful workspace for independent builders to organize projects.', creator:'Builder' })) {
    await form.locator('[name=' + name + ']').fill(value);
  }
  await form.locator('[name=category]').selectOption('Developer Tools');
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    canvas.getContext('2d')!.fillRect(0, 0, 64, 64);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await form.locator('#project-image').setInputFiles({name:'logo.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  await form.locator('[name=consent]').check();
  await form.getByRole('button', {name:'Schedule launch'}).click();
  await expect(page.getByText(/Launch scheduled. Goes live Sunday, July 4/)).toBeVisible();
  expect(submitted).toMatchObject({scheduleLaunch:true, launchAt:'2032-07-04T13:00:00.000Z'});
});

test('narrow dashboard cards keep all badge actions inside the card', async ({page}) => {
  await page.setViewportSize({width:320,height:850});
  await signedIn(page);
  await page.goto(base+'/dashboard#project-badge-fixture');
  const picker=page.locator('#project-badge-fixture [data-badge-picker]');
  await picker.getByRole('radio',{name:'Black',exact:true}).click();
  const card=picker.locator('[data-badge-style=minimal-dark]');
  await expect(picker.locator('.listed-preview:visible')).toHaveCount(1);
  await expect(card.locator('.listed-preview svg')).toBeVisible();
  await card.locator('summary').click();
  await expect(card.locator('code')).toBeVisible();
  expect(await card.evaluate(el => {
    const {left,right}=el.getBoundingClientRect();
    return [...el.querySelectorAll('button,pre')].every(n=>{
      const rect=n.getBoundingClientRect();
      return rect.left>=left && rect.right<=right && n.scrollWidth<=n.clientWidth+1;
    });
  })).toBe(true);
});

test('badge examples and AI instructions are readable in the original HTML',async({browser})=>{
  const page=await browser.newPage({javaScriptEnabled:false});
  try {
    for (const route of ['/badges','/how-to-launch']) {
      await page.goto(base+route);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href','https://digivated.com'+route);
      await expect(page.locator('h1')).toHaveCount(1);
      expect((await page.title()).match(/Digivated/g)).toHaveLength(1);
      if (route==='/badges') {
        await expect(page.locator('.listed-preview:visible')).toHaveCount(3);
        await page.locator('a[href="/how-to-launch#ai-assisted-badge"]').click();
        await expect(page.locator('#ai-assisted-badge')).toBeInViewport();
      } else {
        await page.getByText('Badge prompt',{exact:true}).click();
        await expect(page.locator('#badge-assistant-prompt')).toBeVisible();
        await expect(page.locator('#ai-assisted-badge [data-copy-task]')).toBeHidden();
      }
    }
  } finally { await page.close(); }
});

for (const width of [320,1440]) test(`expanded editor keeps the draft, spacing and required fields at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await signedIn(page);
  await page.goto(base+'/launch');
  await page.locator('#manual-launch').click();
  await expect(page.locator('.launch-plan-list strong')).toHaveText(['Free','Starter','Pro']);
  await expect(page.locator('.launch-plan-list b')).toHaveText(['$0','$3','$5']);
  const description=page.locator('#project-form textarea[name=description]');
  await expect(description).toHaveAttribute('minlength','20');
  await expect(description).toHaveAttribute('maxlength','600');
  expect((await description.boundingBox())!.height).toBeGreaterThanOrEqual(150);
  for(const name of ['url','name','description','category','image','creator','email','consent']){
    await expect(page.locator(`#project-form [name="${name}"]`)).toHaveJSProperty('required',true);
  }
  const link=(await page.locator('#project-import').boundingBox())!;
  const fresh=(await page.locator('#launch-fresh').boundingBox())!;
  expect(Math.max(fresh.x-link.x-link.width,fresh.y-link.y-link.height)).toBeGreaterThanOrEqual(12);
  await page.locator('#project-form [name=name]').fill('Orbit');
  await description.fill('Make notes together.'.repeat(30));
  await expect(page.locator('[data-draft-title]')).toHaveText('Orbit');
  await expect(page.locator('[data-description-length]')).toHaveText('600 / 600');
  await expect(page.locator('[data-draft-copy]')).toHaveText('Make notes together.'.repeat(30));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});
