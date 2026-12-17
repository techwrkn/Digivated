import assert from 'node:assert/strict';
import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {testRedis} from '../helpers/redis.mjs';
import {passwordHash} from '../../server/admin-auth.mjs';
import {makeAdminHandler} from '../../server/admin-handler.mjs';
import {makePublicHandler} from '../../server/public-community.mjs';
import {saveRecord} from '../../server/admin-store.mjs';
const base='http://127.0.0.1:4321',password='Fixture12!';
test.describe.configure({mode:'serial'});
test.skip(!process.env.DIGIVATED_TEST_REDIS_PORT,'Needs isolated local Redis.');
for(const width of [375,768,1440])test(`owner workspace, review, library and sign-out at ${width}px`,async({page})=>{
 test.setTimeout(60000);const redis=testRedis(13);await redis(['FLUSHDB']);
 const image='data:image/webp;base64,'+(await readFile('public/digivated-logo.webp')).toString('base64');
 for(let i=0;i<29;i++){
  const record={id:'workspace-'+i,name:i===0?'Orbit workspace':'Project '+i,creator:'Independent builder',email:`private${i}@example.com`,notes:'PRIVATE-REVIEW-NOTE',category:'Apps',description:'A useful independent workspace for small creative teams.',url:'https://example.com',image,consent:true,date:new Date(Date.now()-i*43200000).toISOString(),status:i===28?'featured':[3,13].includes(i)?'approved':'pending',revision:0};
  await redis(['SET','digivated:submission:'+record.id,JSON.stringify(record)]);await saveRecord(redis,'submission',record);
 }
 const archiveDate='2026-11-01T12:00:00.000Z';
 for(const record of [
  {id:'workspace-archived',name:'Archived workspace',status:'archived'},
  {id:'workspace-held',name:'Badge hold workspace',status:'pending',launch:{kind:'free',scheduledAt:'2026-11-02T14:00:00.000Z'},badgeHold:{previousStatus:'featured',publishedAt:archiveDate}},
 ]){
  const listing={creator:'Archive fixture',category:'Apps',description:'An older independent workspace saved for later review.',url:'https://example.com',image,consent:true,date:archiveDate,revision:1,ownerFollowUp:{open:true},...record};
  await redis(['SET','digivated:submission:'+record.id,JSON.stringify(listing)]);
  await redis(['ZADD','digivated:submissions',Date.parse(archiveDate),record.id]);
 }
 const env={COMMUNITY_SUPABASE_URL:'https://fixture.supabase.co',COMMUNITY_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',NODE_ENV:'test',DIGIVATED_ADMIN_ORIGIN:base,DIGIVATED_ADMIN_PASSWORD_HASH:await passwordHash(password),DIGIVATED_ADMIN_SESSION_SECRET:'a'.repeat(64)};
 let user={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',email:'account@example.com',created_at:'2026-11-01T12:00:00Z',email_confirmed_at:'2026-11-01T12:00:00Z',app_metadata:{providers:['email']},banned_until:null};
 const accountClient={auth:{admin:{listUsers:async()=>({data:{users:[user]}}),getUserById:async()=>({data:{user}}),updateUserById:async(id,values)=>{user={...user,banned_until:values.ban_duration==='none'?null:'2099-01-01T00:00:00Z'};return {data:{user}}}}}};
 const owner={id:'3e8db551-84e8-4776-b1f1-7a14a0d7d740',email:'techwrk@outlook.com',email_confirmed_at:'2026-11-01T12:00:00Z'};
 const token='fixture.'+Buffer.from(JSON.stringify({sub:owner.id,email:owner.email,amr:[{method:'password'}]})).toString('base64url')+'.fixture';
 await page.addInitScript(({owner,token})=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({user:owner,access_token:token,refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600})),{owner,token});
 const fetcher=async (url,init)=>{
  assert.equal(url,env.COMMUNITY_SUPABASE_URL+'/auth/v1/user');
  assert.equal(init.headers.Authorization,'Bearer '+token);
  return {ok:true,json:async()=>owner};
 };
 const handler=makeAdminHandler({env,redis,fetcher,accountClient,notifyProjectUpdate:async()=> 'skipped'});
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',async route=>{
  const u=new URL(route.request().url());let fn=u.pathname==='/api/admin'?handler:u.pathname==='/api/projects'?makePublicHandler('projects',{env,redis}):null;
  if(u.pathname==='/api/project-account')return route.fulfill({json:{ready:true,url:env.COMMUNITY_SUPABASE_URL,key:env.COMMUNITY_SUPABASE_PUBLISHABLE_KEY,email:owner.email}});
  if(!fn)return route.fulfill({json:{ready:false,items:[],next:null}});
  const req={url:u.pathname+u.search,method:route.request().method(),headers:await route.request().allHeaders(),body:route.request().postData()||undefined};let status=200,body:any;const headers:Record<string,string>={};
  await fn(req,{set statusCode(v){status=v},setHeader:(k,v)=>headers[k]=v,end:v=>body=v});await route.fulfill({status,headers,body});
 });
 await page.setViewportSize({width,height:1000});await page.goto(base+'/admin');
 await expect(page.locator('#owner-dashboard')).toBeHidden();await expect(page.getByLabel('Owner password')).toHaveAttribute('minlength','10');
 await page.getByLabel('Owner password').fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByRole('button',{name:'Overview',exact:true}).click();
 await expect(page.locator('[data-overview-number=pending]')).toHaveText('26');await expect(page.locator('[data-overview-number=total]')).toHaveText('29');await expect(page.locator('#owner-activity-chart li')).toHaveCount(7);
 await expect(page.locator('#owner-settings')).toBeHidden();await expect(page.locator('#owner-content')).toBeHidden();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:test.info().outputPath(`admin-overview-${width}.png`),fullPage:true});
 await page.locator('[data-open-kind=submission][data-open-status=pending]').click();await expect(page.locator('#owner-content-title')).toBeFocused();
 await expect(page.locator('#owner-stuck')).toBeHidden();
 await page.locator('#owner-maintenance summary').click();
 await expect(page.locator('#owner-stuck')).toBeVisible();
 await page.locator('#owner-maintenance summary').click();
 await expect(page.locator('#owner-filter')).toHaveValue('pending');await expect(page.locator('.owner-row')).toHaveCount(25);
 await page.getByRole('button',{name:'Load more',exact:true}).click();await expect(page.locator('.owner-row')).toHaveCount(26);
 await page.getByRole('searchbox',{name:'Search all submissions'}).fill('Project 28');
 await expect(page.locator('.owner-row')).toHaveCount(0);
 await page.locator('#owner-filter').selectOption('');
 await expect(page.locator('.owner-row h2')).toHaveText('Project 28');
 await page.locator('#owner-filter').selectOption('pending');
 await page.getByRole('searchbox',{name:'Search all submissions'}).fill('Orbit');await expect(page.locator('.owner-row')).toHaveCount(1);
 await page.getByRole('button',{name:'Review & approve',exact:true}).click();await expect(page.locator('#owner-editor')).toBeVisible();
 await expect(page.locator('#owner-private-details')).toContainText('PRIVATE-REVIEW-NOTE');
 await expect(page.locator('#owner-editor-form .owner-editor-section')).not.toHaveAttribute('open','');
 await page.getByLabel('Project name',{exact:true}).fill('Orbit reviewed');await page.getByRole('button',{name:'Approve & publish',exact:true}).click();
 await expect(page.locator('#owner-editor-status')).toContainText('now public');
 const stored=JSON.parse(await redis(['GET','digivated:submission:workspace-0']) as string);expect(stored.status).toBe('approved');expect(stored.name).toBe('Orbit reviewed');
 await page.getByRole('button',{name:'Make Featured Build',exact:true}).click();await expect(page.locator('#owner-editor-status')).toContainText('now public');
 await page.getByText('Private owner follow-up',{exact:true}).click();
 await page.getByLabel('Needs follow-up',{exact:true}).check();
 await page.getByLabel('Owner note',{exact:true}).fill('Check launch copy next week.');
 await page.getByRole('button',{name:'Save follow-up',exact:true}).click();
 await expect(page.locator('#owner-editor-status')).toHaveText('Private follow-up saved.');
 await page.screenshot({path:test.info().outputPath(`admin-review-${width}.png`)});await page.getByRole('button',{name:'Close',exact:true}).click();
 await page.locator('[data-owner-panel=overview]').click();await expect(page.locator('[data-overview-number=pending]')).toHaveText('25');await expect(page.locator('[data-overview-number=featured]')).toHaveText('2');
 await expect(page.locator('[data-overview-number=followUp]')).toHaveText('1');
 await page.getByRole('button',{name:/Owner follow-ups/}).click();
 await expect(page.getByRole('combobox',{name:'Owner follow-up',exact:true})).toHaveValue('1');
 await expect(page.locator('.owner-row h2')).toHaveText('Orbit reviewed');
 await page.getByRole('button',{name:'Open project',exact:true}).click();
 await expect(page.getByLabel('Owner note',{exact:true})).toHaveValue('Check launch copy next week.');
 await page.getByLabel('Needs follow-up',{exact:true}).uncheck();
 await page.getByRole('button',{name:'Save follow-up',exact:true}).click();
 await expect(page.locator('#owner-editor-status')).toHaveText('Private follow-up saved.');
 await page.getByRole('button',{name:'Close',exact:true}).click();
 await expect(page.locator('.owner-row')).toHaveCount(0);
 await page.locator('[data-kind=submission]').click();
 await page.getByRole('searchbox',{name:'Search all submissions'}).fill('workspace-held');
 await expect(page.getByText('No items found.',{exact:true})).toBeVisible();
 await expect(page.locator('#owner-filter option[value=archived]')).toHaveCount(0);
 await page.locator('[data-owner-panel=overview]').click();
 await expect(page.locator('[data-nav-count=archives]')).toHaveText('2');
 await expect(page.locator('[data-overview-number=followUp]')).toHaveText('0');
 await page.locator('[data-kind=archive]').click();
 await expect(page.getByRole('heading',{name:'Archives',exact:true})).toBeVisible();
 await expect(page.locator('.owner-row h2')).toHaveText(['Badge hold workspace','Archived workspace']);
 await expect(page.getByLabel('Filter status')).toBeHidden();
 await page.getByRole('searchbox',{name:'Search all archives'}).fill('Archived workspace');
 await expect(page.locator('.owner-row h2')).toHaveText('Archived workspace');
 await page.getByRole('button',{name:'Open project',exact:true}).click();
 await page.getByRole('button',{name:'Restore & publish',exact:true}).click();
 await expect(page.locator('#owner-editor-status')).toContainText('now public');
 await page.getByRole('button',{name:'Archive',exact:true}).click();
 await expect(page.locator('#owner-editor-status')).toContainText('not public');
 await page.getByRole('button',{name:'Close',exact:true}).click();
 await expect(page.locator('.owner-row h2')).toHaveText('Archived workspace');
 await page.getByRole('searchbox',{name:'Search all archives'}).fill('Badge hold workspace');
 await expect(page.locator('.owner-row h2')).toHaveText('Badge hold workspace');
 await page.getByRole('button',{name:'Open project',exact:true}).click();
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Restore original listing',exact:true}).click();
 await expect(page.locator('#owner-editor-status')).toHaveText('Restored to the public site.');
 const restored=JSON.parse(await redis(['GET','digivated:submission:workspace-held']) as string);
 expect(restored).toMatchObject({status:'featured',publishedAt:archiveDate});
 expect(restored.badgeHold).toBeUndefined();
 await page.getByRole('button',{name:'Close',exact:true}).click();
 await expect(page.locator('.owner-row')).toHaveCount(0);
 await expect(page.locator('[data-nav-count=archives]')).toHaveText('1');
 // Badge queues apply to the full listing index and distinguish approval overrides.
 for (const [id, name, verification] of [
  ['workspace-1', 'Project 1', {}],
  ['workspace-2', 'Project 2', { badgeVerifiedAt: archiveDate }],
  ['workspace-4', 'Project 4', { ownerApprovedAt: archiveDate }],
 ] as const) {
  const key = 'digivated:submission:' + id;
  const record = JSON.parse(await redis(['GET', key]) as string);
  await redis(['SET', key, JSON.stringify({ ...record, name, accountId: 'fixture-maker', launch: { kind: 'free', scheduledAt: '2099-01-05T14:00:00Z', ...verification } })]);
 }
 const draft = JSON.parse(await redis(['GET', 'digivated:submission:workspace-1']) as string);
 const olderDate = new Date(Date.now() - 15 * 86400_000).toISOString();
 const oldDraft = { ...draft, id: 'older-badge-draft', name: 'Older badge draft', date: olderDate };
 await redis(['SET', 'digivated:submission:' + oldDraft.id, JSON.stringify(oldDraft)]);
 await redis(['ZADD', 'digivated:submissions', Date.parse(olderDate), oldDraft.id]);
 await page.locator('[data-kind=submission]').click();
 const queues = page.getByRole('group', { name: 'Submission queues' });
 await queues.getByRole('button', { name: 'Awaiting badge' }).click();
 await expect(page.locator('.owner-row h2')).toHaveText(['Project 1']);
 await expect(page.locator('.owner-row [data-badge-status]')).toHaveText('Awaiting badge');
 await expect(page.getByRole('button', { name: 'Send badge reminder for Project 1' })).toBeVisible();
 await expect(page.getByRole('button', { name: 'Carousels', exact: true })).toHaveCount(0);
 await page.getByRole('button', { name: 'Check badge…', exact: true }).click();
 await expect(page.getByRole('button', { name: 'Check saved website for badge' })).toBeFocused();
 await page.getByRole('button', { name: 'Close', exact: true }).click();
 await queues.getByRole('button', { name: 'Older badge drafts' }).click();
 await expect(page.locator('.owner-row h2')).toHaveText(['Older badge draft']);
 expect(JSON.parse(await redis(['GET', 'digivated:submission:' + oldDraft.id]) as string)).toEqual(oldDraft);
 await queues.getByRole('button', { name: 'Badge verified' }).click();
 await expect(page.locator('.owner-row h2')).toHaveText(['Project 2']);
 await expect(page.getByRole('button', { name: /Send badge reminder/ })).toHaveCount(0);
 await page.getByRole('combobox', { name: 'Badge status', exact: true }).selectOption('exception');
 await expect(page.locator('.owner-row h2')).toHaveText(['Project 4']);
 await expect(page.locator('.owner-row [data-badge-status]')).toHaveText('Approved without badge');
 await page.locator('[data-kind=resource]').click();await page.getByRole('button',{name:'New article',exact:true}).click();
 await page.getByLabel('Article URL slug',{exact:false}).fill('workspace-article');await page.getByLabel('Article title',{exact:true}).fill('Workspace article');await page.getByLabel('Short description',{exact:true}).fill('An article draft from the owner workspace.');await page.getByLabel('Article content',{exact:false}).fill('## A useful heading\n\nA useful article for independent builders.');
 await page.getByRole('button',{name:'Save changes',exact:true}).click();await expect(page.locator('#owner-editor-status')).toContainText('not public');await page.getByRole('button',{name:'Publish',exact:true}).click();await expect(page.locator('#owner-editor-status')).toContainText('now public');await page.getByRole('button',{name:'Close',exact:true}).click();
 await page.locator('[data-kind=product]').click();await expect(page.getByRole('button',{name:'New product',exact:true})).toBeVisible();await expect(page.locator('#owner-protected')).toHaveCount(0);
 await page.locator('[data-kind=accounts]').click();await expect(page.locator('.owner-row')).toContainText('account@example.com');page.on('dialog',d=>d.accept());await page.getByRole('button',{name:'Block sign-in',exact:true}).click();await expect(page.getByRole('button',{name:'Restore sign-in',exact:true})).toBeVisible();await page.getByRole('button',{name:'Restore sign-in',exact:true}).click();await expect(page.getByRole('button',{name:'Block sign-in',exact:true})).toBeVisible();
 await page.locator('[data-owner-panel=settings]').click();await expect(page.locator('#gumroad-setup')).toHaveCount(0);
 await page.getByRole('button',{name:'Sign out',exact:true}).click();await expect(page.locator('#owner-dashboard')).toBeHidden();await expect(page.getByLabel('Owner password')).toBeVisible();
 const status=await page.evaluate(async()=> (await fetch('/api/admin?action=overview')).status);expect(status).toBe(401);expect(errors).toEqual([]);await redis(['FLUSHDB']);
});
