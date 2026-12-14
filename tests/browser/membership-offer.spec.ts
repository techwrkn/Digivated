import {test,expect} from '@playwright/test';
const base='http://127.0.0.1:4321';
const plans={starter:{price:300,limit:3},member:{price:500}};
const stripeUrl='https://checkout.stripe.com/c/pay/cs_test_fixture';
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>sessionStorage.setItem('digivated-announcement-seen-v2','1'));
 await page.route('**/api/**',r=>r.fulfill({json:{ready:false,items:[],next:null,member:false,counts:{},views:{}}}));
});
async function signIn(page){
 const user={id:'plan-owner',email:'builder@example.com',email_confirmed_at:new Date().toISOString()};
 const expires=Math.floor(Date.now()/1000)+3600;
 const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,email:user.email,exp:expires})).toString('base64url'),'fixture'].join('.');
 await page.addInitScript(({token,user,expires})=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',expires_at:expires,expires_in:3600,token_type:'bearer',user})),{token,user,expires});
 await page.route('https://fixture.supabase.co/**',route=>route.fulfill({json:user}));
 await page.route('**/api/project-account*',route=>route.fulfill({json:new URL(route.request().url()).searchParams.get('action')==='config'?{ready:true,url:'https://fixture.supabase.co',key:'sb_publishable_fixture'}:{id:user.id,email:user.email}}));
 return token;
}
for(const width of [390,1440])test(`one membership offer is honest and usable at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:950});
 for(const path of ['/membership','/pricing','/products','/promote','/founding-members']){
  await page.goto(base+path);await expect(page.locator('.membership-offer')).toHaveCount(1);
  await expect(page.locator('.membership-price strong')).toHaveText('$5');
  await expect(page.locator('.membership-soon')).toHaveCount(0);
  await expect(page.locator('.membership-benefits')).not.toContainText('News');
  await expect(page.locator('.membership-benefits')).not.toContainText('Playbook');
  // Until availability is confirmed the buy buttons stay disabled.
  await expect(page.locator('[data-checkout-plan="member"]')).toBeDisabled();
  await expect(page.locator('a[href*="gumroad.com/l/"]')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});
test('Pro checkout hands a signed-in buyer to Stripe with only the plan name',async({page})=>{
 const token=await signIn(page);
 await page.route('**/api/submissions?action=launch-options',route=>route.fulfill({json:{instant:null,plans}}));
 let posted:any=null,auth='';
 await page.route('**/api/stripe-checkout',route=>{posted=route.request().postDataJSON();auth=route.request().headers().authorization||'';return route.fulfill({json:{url:stripeUrl}});});
 await page.context().route(/checkout\.stripe\.com/,route=>route.fulfill({contentType:'text/html',body:'<title>Stripe Checkout</title>pay'}));
 await page.goto(base+'/membership');
 const buy=page.locator('[data-checkout-plan="member"]');
 await expect(buy).toBeEnabled();
 await buy.click();
 await page.waitForURL(stripeUrl);
 expect(posted).toEqual({plan:'member'});
 expect(auth).toBe(`Bearer ${token}`);
});
test('a signed-out visitor is sent to sign in, then back to the plans',async({page})=>{
 await page.route('**/api/project-account*',route=>route.fulfill({json:new URL(route.request().url()).searchParams.get('action')==='config'?{ready:true,url:'https://fixture.supabase.co',key:'sb_publishable_fixture'}:{}}));
 await page.route('**/api/submissions?action=launch-options',route=>route.fulfill({json:{instant:null,plans}}));
 await page.goto(base+'/membership');
 await expect(page.locator('[data-checkout-plan="starter"]')).toBeEnabled();
 await page.locator('[data-checkout-plan="starter"]').click();
 await page.waitForURL(/\/login\?next=%2Fmembership/);
});
test('a checkout error is explained on the card and the button comes back',async({page})=>{
 await signIn(page);
 await page.route('**/api/submissions?action=launch-options',route=>route.fulfill({json:{instant:null,plans}}));
 await page.route('**/api/stripe-checkout',route=>route.fulfill({status:409,json:{error:'You already have this plan.'}}));
 await page.goto(base+'/membership');
 const buy=page.locator('[data-checkout-plan="member"]');
 await buy.click();
 await expect(page.locator('.membership-offer .shop-note')).toContainText('You already have this plan.');
 await expect(buy).toBeEnabled();
 await expect(buy).toContainText('Get Pro');
});
for (const width of [390, 1440]) test(`shop plans lead to the correct launch paths at ${width}px`, async ({ page }) => {
 await page.setViewportSize({ width, height: 950 });
 await page.route('**/api/submissions?action=launch-options', route => route.fulfill({ json: { instant: null, plans } }));
 await page.goto(base + '/pricing');
 const free = page.getByRole('article', { name: 'Free', exact: true });
 const starter = page.getByRole('article', { name: 'Starter', exact: true });
 const membership = page.getByRole('article', { name: 'Pro', exact: true });
 await expect(free.locator('.shop-price')).toHaveText('$0');
 await expect(starter.locator('[data-shop-price]')).toHaveText('$3');
 await expect(free).toContainText('Instant or scheduled launch');
 await expect(free).toContainText('Verified badge required');
 await expect(starter).toContainText('Promotional post on X');
 await expect(membership).toContainText('1on1 Verified Direct Product Feedback');
 for (const card of [starter, membership]) await expect(card).not.toContainText(/instant/i);
 await expect(free.getByRole('link', { name: 'Start free' })).toHaveAttribute('href', '/launch#project-form');
 await expect(free.getByRole('link', { name: 'Start free' })).toHaveCSS('color', 'rgb(10, 10, 11)');
 await expect(starter.getByRole('button', { name: 'Get Starter' })).toBeEnabled();
 await expect(membership.getByRole('button', { name: 'Get Pro' })).toBeEnabled();
 await expect(membership.locator('.shop-list')).toHaveCSS('row-gap', '10px');

 const bounds = await Promise.all([free.boundingBox(), starter.boundingBox(), membership.boundingBox()]);
 const [freeBox, starterBox, memberBox] = bounds;
 expect(freeBox && starterBox && memberBox).toBeTruthy();
 if (!freeBox || !starterBox || !memberBox) throw new Error('Expected all three plan cards to be visible');
 if (width === 390) {
  expect(starterBox.y).toBeGreaterThan(freeBox.y);
  expect(memberBox.y).toBeGreaterThan(starterBox.y);
 } else {
  expect(starterBox.y).toBe(freeBox.y);
  expect(memberBox.y).toBe(freeBox.y);
 }
});

test('paused paid checkout says so and leaves the free launch available', async ({ page }) => {
 await page.route('**/api/submissions?action=launch-options', route => route.fulfill({ json: { instant: null, plans: { starter: null, member: null } } }));
 await page.goto(base + '/pricing');
 const starter = page.getByRole('article', { name: 'Starter', exact: true });
 await expect(starter.getByRole('status')).toContainText('Checkout is paused');
 await expect(starter.getByRole('button', { name: 'Unavailable right now' })).toBeDisabled();
 await expect(page.getByRole('article', { name: 'Free', exact: true }).getByRole('link', { name: 'Start free' })).toHaveAttribute('href', '/launch#project-form');
});
test('pricing and related pages only describe current offers', async ({ page }) => {
 for (const path of ['/pricing', '/tools', '/resources/guides', '/terms', '/privacy', '/launch']) {
  const response = await page.goto(base + path);
  expect(response?.ok()).toBe(true);
  await expect(page.locator('main')).not.toContainText(/gumroad|prompt packet|previous purchase|license key/i);
 }
 await page.goto(base + '/pricing');
 await expect(page.getByText('Checkout is handled by Stripe.')).toBeVisible();
 await page.getByText('How do project limits work?').press('Enter');
 await expect(page.getByText(/Live and pending projects both count/)).toBeVisible();
});
