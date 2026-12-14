import {test,expect} from '@playwright/test';
const base='http://127.0.0.1:4321';
const stripeUrl='https://checkout.stripe.com/c/pay/cs_test_fixture';
const freePlan={plan:'free',name:'Free',limit:1,used:0,remaining:1,instant:false,checkFailed:false,offers:{starter:{price:300,limit:3},member:{price:500}}};
const starterPlan={plan:'starter',name:'Starter',limit:3,used:0,remaining:3,instant:true,checkFailed:false,offers:{starter:null,member:freePlan.offers.member}};
async function signedIn(page,{paidOnCheckout=true,submissions=[] as any[]}={}){
 const user={id:'instant-owner',email:'builder@example.com',email_confirmed_at:new Date().toISOString()};
 const expires=Math.floor(Date.now()/1000)+3600;
 const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,email:user.email,exp:expires})).toString('base64url'),'fixture'].join('.');
 await page.addInitScript(({token,user,expires})=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',expires_at:expires,expires_in:3600,token_type:'bearer',user})),{token,user,expires});
 await page.route('https://fixture.supabase.co/**',route=>route.fulfill({json:user}));
 await page.context().route(/checkout\.stripe\.com/,route=>route.fulfill({contentType:'text/html',body:'<title>Stripe Checkout</title>pay'}));
 const calls={submit:0,planChecks:0,fresh:0,checkouts:0,plan:'',paid:false,payload:null as any};
 await page.route('**/api/**',route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/project-account')return route.fulfill({json:url.searchParams.get('action')==='config'?{ready:true,url:'https://fixture.supabase.co',key:'sb_publishable_fixture'}:{id:user.id,email:user.email,submissions}});
  if(url.pathname==='/api/submissions'){
   if(route.request().method()==='GET')return route.fulfill({json:{instant:null,plans:{starter:{price:300,limit:3},member:{price:500}},nextFreeLaunch:'2026-11-23T00:00:00.000Z'}});
   const body=route.request().postDataJSON();
   if(body.action==='reserve-badge')return route.fulfill({json:{id:'123e4567-e89b-42d3-a456-426614174055',token:'signed-fixture'}});
   if(body.action==='plan'){calls.planChecks++;if(body.fresh)calls.fresh++;return route.fulfill({json:calls.paid?starterPlan:freePlan});}
   calls.submit++;calls.payload=body;
   return route.fulfill({status:201,json:{ok:true,id:'starter-fixture',status:'approved',plan:'starter',pageUrl:'/projects/listing/starter-fixture'}});
  }
  if(url.pathname==='/api/stripe-checkout'){calls.checkouts++;calls.plan=route.request().postDataJSON().plan;if(paidOnCheckout)calls.paid=true;return route.fulfill({json:{url:stripeUrl}});}
  return route.fulfill({json:{ready:false,items:[],counts:{}}});
 });
 return calls;
}
async function fill(page){
 await page.goto(base+'/launch');
 await expect(page.locator('#submission-details')).toBeVisible();
 await page.getByRole('button', { name: 'Enter details manually' }).click();
 for(const [name,value] of Object.entries({name:'Orbit',url:'https://example.com',description:'A useful workspace for independent builders to organize projects.',creator:'Builder'}))await page.locator(`#project-form [name=${name}]`).fill(value);
 await page.locator('#project-form [name=category]').selectOption('Developer Tools');
 const image=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=64;c.getContext('2d')!.fillRect(0,0,64,64);return c.toDataURL('image/png').split(',')[1];});
 await page.locator('#project-image').setInputFiles({name:'logo.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
 await page.locator('#project-form [name=consent]').check();
}
for(const width of [390,1440])test(`Starter: buy through Stripe, unlock automatically, then publish instantly at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 const calls=await signedIn(page);
 await fill(page);
 await expect(page.locator('#plan-status')).toContainText('Free');
 await expect(page.locator('#plan-status')).toContainText('0 of 1 project used');
 await page.locator('.dg-tiers [data-tier="instant"]').click();
 await expect(page.locator('#instant-launch-help')).toContainText('3 projects');
 const submit=page.locator('#project-form button[type=submit]');
 await expect(submit).toBeDisabled();
 await expect(submit).toContainText('Buy Starter above to publish');
 const buy=page.locator('#plan-buy');
 await expect(buy).toBeVisible();
 await expect(buy).toContainText('Buy Starter · $3 once');
 await buy.click();
 await expect(page.locator('#plan-buy-status')).toContainText('Finish checkout in the new tab');
 expect(calls.plan).toBe('starter');
 await expect(page.locator('#plan-buy-status')).toContainText('You’re on Starter', { timeout: 15000 });
 await expect(page.locator('#membership-fields')).toBeHidden();
 await expect(page.locator('.dg-tiers [data-tier="instant"] [data-tier-own]')).toBeVisible();
 await expect(page.locator('.dg-tiers [data-tier="directory"]')).toBeHidden();
 await expect(submit).toBeEnabled();
 await expect(submit).toHaveText('Publish now');
 await submit.click();
 await expect(page.locator('#submission-status')).toContainText('Your project is live');
 await expect(page.locator('#submission-status a')).toHaveAttribute('href','/projects/listing/starter-fixture');
 expect(calls.submit).toBe(1);
 expect(calls.payload.submissionType).toBe('instant');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('free stays the default and keeps the badge flow when no purchase is found',async({page})=>{
 const calls=await signedIn(page,{paidOnCheckout:false});
 await fill(page);
 await page.locator('.dg-tiers [data-tier="founding-feature"]').click();
 await expect(page.locator('#plan-buy')).toContainText('Buy Pro · $5 once');
 await expect(page.locator('#plan-recheck')).toHaveCSS('color', 'rgb(11, 11, 12)');
 await expect(page.locator('#plan-buy-copy')).toHaveCSS('color', 'rgb(42, 42, 46)');
 await page.locator('#plan-recheck').click();
 await expect(page.locator('#plan-buy-status')).toContainText('No purchase found');
 await page.locator('.dg-tiers [data-tier="directory"]').click();
 await expect(page.locator('#membership-fields')).toBeHidden();
 await expect(page.locator('#project-form button[type=submit]')).toContainText('Verify badge & submit');
 expect(calls.submit).toBe(0);
});

test('Free sends an instant launch with a badge and never opens checkout', async ({page}) => {
 const calls = await signedIn(page, {paidOnCheckout:false});
 await fill(page);
 await expect(page.locator('#launch-mode')).toHaveValue('now');
 await expect(page.locator('#launch-date')).toBeDisabled();
 await page.getByRole('button', {name:'Verify badge & submit'}).click();
 await expect.poll(() => calls.submit).toBe(1);
 expect(calls.payload).toMatchObject({submissionType:'directory', launchNow:true, verifyBadge:true});
 expect(calls.payload).not.toHaveProperty('launchAt');
 expect(calls.checkouts).toBe(0);
});

test('returning Starter owner can draft and publish both remaining projects in one session',async({page})=>{
 const calls=await signedIn(page,{submissions:[{id:'first',name:'First',status:'approved'}]});
 await page.route('**/api/submissions',route=>{
  const req=route.request();
  const body=req.method()==='POST'?req.postDataJSON():{};
  if(body.action==='plan')return route.fulfill({json:{...starterPlan,used:1,remaining:2}});
  if(body.action==='read-site')return route.fulfill({json:{
   name:new URL(body.url).hostname,description:'A product for independent software developers.',category:'Developer Tools'
  }});
  return route.fallback();
 });
 await page.goto(base+'/launch');
 await expect(page.locator('#submission-details')).toBeVisible();
 const field=name=>page.locator('#project-form [name='+name+']');
 for(const host of ['second.dev','third.dev']){
  await field('url').fill(host);
  await page.locator('#project-import').click();
  await expect(field('name')).toHaveValue(host);
  await expect(field('submissionType')).toHaveValue('instant');
  await expect(page.locator('#project-image')).toHaveValue('');
  await field('creator').fill('Builder');
  const logo=await page.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1]);
  await field('image').setInputFiles({name:'logo.png',mimeType:'image/png',buffer:Buffer.from(logo,'base64')});
  await page.locator('#project-form button[type=submit]').click();
  await expect(field('url')).toHaveValue('');
  await expect(page.locator('#submission-status')).toContainText('Your project is live');
  expect(calls.payload).toMatchObject({submissionType:'instant',name:host,url:'https://'+host});
  expect(calls.payload.reservedId).toBeUndefined();
 }
 expect(calls.submit).toBe(2);
 await expect(page.locator('#submission-slot-empty')).toBeVisible();
});

test('changing links cancels stale imports, preserves edits and allows a clean restart',async({page})=>{
 await signedIn(page,{submissions:[{id:'first',name:'First',status:'approved'}]});
 let release!:()=>void;
 const pending=new Promise<void>(resolve=>release=resolve);
 await page.route('**/api/submissions',async route=>{
  const req=route.request();
  if(req.method()!=='POST'||req.postDataJSON().action!=='read-site')return route.fallback();
  const url=req.postDataJSON().url;
  const name=new URL(url).hostname;
  if(name==='slow.dev')await pending;
  await route.fulfill({json:{url,name,description:'A workspace for developers at '+name,category:'Developer Tools'}});
 });
 await page.goto(base+'/launch');
 await expect(page.locator('#submission-details')).toBeVisible();
 const url=page.getByLabel('Project URL');
 const draft=page.locator('#project-import');
 const name=page.getByLabel('Project name');
 const description=page.locator('#project-form [name=description]');
 const started=page.waitForRequest(req=>req.method()==='POST'&&req.postData()?.includes('slow.dev'));
 await url.fill('slow.dev');
 await draft.click();
 await started;
 await url.fill('second.dev');
 await draft.click();
 await expect(name).toHaveValue('second.dev');
 release();
 await description.fill('My manually edited project description.');
 await url.fill('third.dev');
 await draft.click();
 await expect(name).toHaveValue('third.dev');
 await expect(description).toHaveValue('My manually edited project description.');
 await page.reload();
 await expect(name).toHaveValue('third.dev');
 await expect(description).toHaveValue('My manually edited project description.');
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#launch-fresh').click();
 await expect(url).toHaveValue('');
 await url.fill('new.dev');
 await draft.click();
 await expect(description).toHaveValue('A workspace for developers at new.dev');
});

test('Free goes live on a later badge check without a scheduled date',async({page})=>{
 await signedIn(page);
 await page.route('**/api/submissions',route=>{
  const req=route.request();
  if(req.method()!=='POST')return route.fallback();
  const body=req.postDataJSON();
  if(body.action==='verify-badge')return route.fulfill({json:{verified:true,pageUrl:'/projects/orbit'}});
  if(body.action)return route.fallback();
  return route.fulfill({status:201,json:{id:body.reservedId,status:'pending',launch:{
   kind:'free',instant:true,scheduledAt:new Date().toISOString(),badge:'badge'
  }}});
 });
 await fill(page);
 await page.getByRole('button',{name:'Verify badge & submit'}).click();
 await expect(page.locator('#submission-badge-launch')).toContainText('as soon as we verify');
 await page.locator('#submission-badge-verify').click();
 await expect(page.locator('#submission-badge-status')).toContainText('Your project is live');
 await expect(page.locator('#submission-badge-dashboard')).toHaveAttribute('href','/projects/orbit');
 await expect(page.locator('#submission-badge')).not.toContainText(/9:00 AM|scheduled/);
});
