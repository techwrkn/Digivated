import { test, expect } from '@playwright/test';
const base='http://127.0.0.1:4321';const me='4ad90c9b-5666-482d-899c-d0d3ef41ee46',ava='11111111-1111-4111-8111-111111111111',marcus='22222222-2222-4222-8222-222222222222';
const date='2026-11-27T12:00:00.000Z';
const thread={id:'t1',slug:'fixture-thread-1',title:'How do you get your first ten users?',forum:'feedback',forumName:'Ask for feedback',author:{name:'Ava Chen',profileUrl:'/creator?id='+ava},createdAt:date,comments:2,votes:3,body:'Shipped my app last week and want honest advice on getting early users.'};
const comments=[
 {id:'c1',author:{name:'Marcus Bell',profileUrl:'/creator?id='+marcus,role:'browser'},date,body:'Start with the communities where your users already hang out.',likes:2},
 {id:'c2',author:{name:'Me Myself',profileUrl:'/creator?id='+me},date,body:'Thanks, this is useful.',likes:0},
 {id:'c3',author:{name:'Ava Chen',profileUrl:'/creator?id='+ava},date,body:'Agreed, replying from the author.',likes:1},
];
for(const [w,h] of [[1440,900],[390,844]]) test(`comments and thread pages let you follow and unfollow at ${w}px`,async({page})=>{
  await page.setViewportSize({width:w,height:h});
  const email='m@example.invalid',expires=Math.floor(Date.now()/1000)+3600;
  const user={id:me,email,email_confirmed_at:date,role:'authenticated',aud:'authenticated'};
  const token=[Buffer.from('{"alg":"HS256"}').toString('base64url'),Buffer.from(JSON.stringify({sub:me,email,exp:expires})).toString('base64url'),'fixture'].join('.');
  await page.addInitScript(({token,user,expires})=>{try{localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture',expires_at:expires,expires_in:3600,token_type:'bearer',user}));}catch{}},{token,user,expires});
  await page.route('**/api/**',r=>r.fulfill({json:{ready:false,items:[],comments:[],next:null}}));
  await page.route('**/api/project-account?action=config',r=>r.fulfill({json:{ready:true,url:'https://fixture.supabase.co',key:'sb_publishable_fixture'}}));
  await page.route('https://fixture.supabase.co/auth/v1/**',r=>r.fulfill({json:user}));
  await page.route('**/api/project-account?action=me',r=>r.fulfill({json:{email}}));
  await page.route('**/api/creator-profile*',async r=>{const u=new URL(r.request().url());
    if(u.searchParams.get('action')==='follow-status'){return r.fulfill({json:{following:u.searchParams.get('ids').split(',').filter(x=>x===ava)}});}
    if(u.searchParams.get('action')==='follow'){return r.fulfill({json:{following:r.request().postDataJSON().operation==='follow',followers:5}});}
    return r.fulfill({json:{profile:{name:'Me'}}});});
  await page.route('**/api/threads?slug=fixture-thread-1',r=>r.fulfill({json:{thread}}));
  await page.route('**/api/discussions?**',r=>r.fulfill({json:{comments,viewer:{signedIn:true,name:'Me Myself'}}}));
  await page.route(base+'/threads/'+thread.slug,r=>r.fulfill({path:'dist/threads/thread/index.html',contentType:'text/html'}));
  await page.goto(base+'/threads/'+thread.slug);
  await expect(page.getByText('Start with the communities')).toBeVisible();
  await page.waitForTimeout(600);
  await expect(page.locator('.dg-follow:visible')).toHaveCount(3);   // thread author + Ava's comment + Marcus; never yourself
  const marcusBtn=page.locator('.talk-item',{hasText:'Marcus Bell'}).locator('.dg-follow');
  await marcusBtn.click();await page.waitForTimeout(300);
  await expect(marcusBtn).toHaveAttribute('aria-pressed','true');
  await page.mouse.move(0,0);await marcusBtn.hover();await page.waitForTimeout(200);
  await page.locator('.talk-byline .dg-follow').click();await page.waitForTimeout(300);
  await expect(page.locator('.dg-follow[aria-label*="Ava Chen"]').first()).toHaveAttribute('aria-pressed','false');
  await expect(page.locator('.dg-follow[aria-label*="Ava Chen"]').nth(1)).toHaveAttribute('aria-pressed','false');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
