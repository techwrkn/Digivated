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
