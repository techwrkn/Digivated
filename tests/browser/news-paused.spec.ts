import {readFile} from 'node:fs/promises';
import {renderNewsIndex} from '../../server/news-feed-page.mjs';
import {test,expect} from '@playwright/test';
for(const width of [390,1440])test(`Indie Building stories appear once in Latest and can be filtered at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:1000});
 const at=new Date(Date.now()-3600000).toISOString();
 const indie={id:'d'.repeat(24),headline:'New deployment pricing for independent builders',summary:'A verified platform update with original source details for software teams.',category:'indie-building',classification:'update',sourceName:'Vercel',sourceUrl:'https://vercel.com/changelog/build-pricing',sourcePublishedAt:at,publishedAt:at};
 const security={...indie,id:'e'.repeat(24),headline:'A confirmed security patch for developers',category:'security'};
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/news*',route=>{
  const category=new URL(route.request().url()).searchParams.get('category');
  return route.fulfill({json:{items:category==='indie-building'?[indie]:[indie,security],indie:[indie],featured:category==='all'?security:null,next:null,updatedAt:at,pipeline:{status:'ok'},stocks:[]}});
 });
 await page.goto('http://127.0.0.1:4321/news');
 const feed=page.locator('[data-news-feed]');
 const storyLink=feed.getByRole('link',{name:indie.headline,exact:true});
 await expect(page.locator('[data-news-category]').first()).toHaveText('Indie Building');
 await expect(page.locator('[data-news-category="all"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('[data-news-indie]')).toHaveCount(0);
 await expect(page.locator('[data-news-feature]')).toContainText(security.headline);
 await expect(page.getByRole('link',{name:indie.headline,exact:true})).toHaveCount(1);
 await expect(storyLink).toHaveAttribute('href',/\/news\/.*dddddddddddddddddddddddd$/);
 await expect(page.locator('[data-news-updated]')).toContainText('Sources checked');
 await page.locator('[data-news-category="indie-building"]').click();
 await expect(page).toHaveURL(/\?category=indie-building/);
 await expect(page.locator('[data-news-latest-title]')).toHaveText('Indie Building');
 await expect(storyLink).toBeVisible();
 await expect(page.locator('[data-news-feature]')).toBeHidden();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 expect(errors).toEqual([]);
});
for(const width of [320,390,1440])test(`News access, categories and layout at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.addInitScript(()=>sessionStorage.setItem('digivated-announcement-seen-v2','1'));
 const at=new Date().toISOString();
 await page.route('**/api/**',r=>{
  if(!r.request().url().includes('/api/news'))return r.fulfill({json:{ready:false,items:[],next:null,counts:{},views:{}}});
  const category=new URL(r.request().url()).searchParams.get('category');
  const item={id:'a'.repeat(24),headline:'Microsoft confirms a critical Windows security update',summary:'Microsoft published a security update.',locked:false,category:'security',classification:'breaking',sourceName:'Microsoft Security',sourceUrl:'https://www.microsoft.com/en-us/security/blog/',sourcePublishedAt:at,publishedAt:at,verifiedAt:at};
  return r.fulfill({json:{items:category==='markets'?[]:[item],featured:category==='markets'?null:item,next:null,member:true,updatedAt:at,pipeline:{status:'ok'},markets:{status:'unavailable',items:[]}}});
 });
 await page.goto('http://127.0.0.1:4321/news');
 await expect(page.locator('#news-title')).toBeVisible();
 await expect(page.locator('.news-editorial')).toContainText('Microsoft');
 await expect(page.locator('[data-news-refresh] svg')).toHaveCount(0);
 expect(await page.locator('.news-filters').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 await expect(page.locator('[data-news-page] a[href^="https://www.microsoft.com"]').first()).toHaveAttribute('rel',/noopener/);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.locator('[data-news-category="markets"]').click();
 await expect(page.locator('.news-editorial')).not.toContainText('Microsoft');
 await page.locator('[data-news-category="security"]').click();
 await expect(page.locator('.news-editorial')).toContainText('Microsoft');
 await page.goBack();
 await expect(page.locator('[data-news-category="markets"]')).toHaveAttribute('aria-pressed','true');
 await page.goForward();
 await expect(page.locator('[data-news-category="security"]')).toHaveAttribute('aria-pressed','true');
 await page.locator('[data-news-search]').fill('Windows');
 await expect.poll(()=>new URL(page.url()).searchParams.get('q')).toBe('Windows');
});
test('News failure offers an honest retry without showing sample reporting',async({page})=>{
 await page.route('**/api/news*',r=>r.fulfill({status:503,json:{error:'News is temporarily unavailable.'}}));
 await page.goto('http://127.0.0.1:4321/news');
 await expect(page.locator('[data-news-page]')).toContainText('temporarily unavailable');
 await expect(page.locator('[data-news-refresh]')).toBeEnabled();
});
test('refresh and pagination failures preserve the visible briefing and can be retried',async({page})=>{
 const at=new Date().toISOString();
 const item={id:'a'.repeat(24),headline:'AI reporting from an original source',category:'ai-tech',sourceName:'The Decoder',sourceUrl:'https://the-decoder.com/example/',sourcePublishedAt:at,publishedAt:at};
 let unavailable=false;
 await page.route('**/api/news*',route=>{
  if(unavailable)return route.fulfill({status:503,json:{error:'Temporarily unavailable'}});
  const older=new URL(route.request().url()).searchParams.has('cursor');
  return route.fulfill({json:{items:older?[{...item,id:'b'.repeat(24),headline:'Older verified AI reporting'}]:[item],next:older?null:'20',updatedAt:at,pipeline:{status:'ok'}}});
 });
 await page.goto('http://127.0.0.1:4321/news');
 const story=page.getByRole('link',{name:item.headline,exact:true});
 const refresh=page.getByRole('button',{name:'Refresh news'});
 const more=page.getByRole('button',{name:'Load older stories'});
 await expect(story).toBeVisible();
 unavailable=true;
 await refresh.click();
 await expect(page.locator('[data-news-updated]')).toContainText('Couldn’t refresh');
 await expect(story).toBeVisible();
 await more.click();
 await expect(page.locator('[data-news-more-status]')).toContainText('Couldn’t load older stories');
 await expect(story).toBeVisible();
 unavailable=false;
 await more.click();
 await expect(page.getByRole('link',{name:'Older verified AI reporting'})).toBeVisible();
 await expect(page.locator('[data-news-more-status]')).toBeHidden();
});
test('members can load older stories and jump back to News navigation',async({page})=>{
 const recent='2026-11-09T09:00:00.000Z',older='2026-11-08T09:00:00.000Z';
 const item=(index:number,at:string)=>({id:String(index).padStart(24,'0'),headline:`Verified story ${index}`,summary:'A concise member briefing.',category:'security',classification:'update',sourceName:'Microsoft Security',sourceUrl:'https://www.microsoft.com/en-us/security/blog/',sourcePublishedAt:at,publishedAt:at});
 await page.route('**/api/news*',route=>{const cursor=new URL(route.request().url()).searchParams.get('cursor');return route.fulfill({json:{items:cursor?[item(21,older)]:Array.from({length:20},(_,index)=>item(index+1,recent)),featured:null,next:cursor?null:'20',member:true,markets:{items:[]},pipeline:{status:'ok'}}});});
 await page.goto('http://127.0.0.1:4321/news');
 await expect(page.locator('.news-story')).toHaveCount(20);
 await page.locator('[data-news-more]').click();
 await expect(page.locator('.news-story')).toHaveCount(21);
 await expect(page.locator('.news-day')).toHaveCount(2);
 await expect(page.locator('[data-news-top]')).toBeVisible();
 await expect(page.locator('[data-news-more]')).toBeHidden();
});
test('News desk protects its contents when signed out',async({page})=>{
 await page.route('**/api/admin*',r=>r.fulfill({status:401,json:{error:'Sign in required.'}}));
 await page.goto('http://127.0.0.1:4321/admin/news');
 await expect(page.locator('#news-owner')).toBeHidden();
 await expect(page.locator('#news-owner-signin')).toBeVisible();
});
test('News desk loads a published story and requires source confirmation for corrections',async({page})=>{
 const at=new Date().toISOString(),record={id:'b'.repeat(24),revision:0,headline:'Verified source candidate for review',summary:'A concise supported summary with sufficient detail for the member briefing.',category:'security',classification:'update',status:'published',sourceName:'Microsoft Security',sourceUrl:'https://www.microsoft.com/en-us/security/blog/',sourcePublishedAt:at,sourceText:'Original source evidence.',evidence:{verified:true},reasons:['Importance needs review']};
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/admin*',r=>{const action=new URL(r.request().url()).searchParams.get('action');return r.fulfill({json:action==='news-list'?{items:[record],next:null}:action==='news-record'?{record,audit:[]}:action==='news-status'?{enabled:true,status:'ok',paused:false,lastCheckedAt:at,report:{sources:[]}}:{csrf:'fixture-only'}});});
 await page.goto('http://127.0.0.1:4321/admin/news');
 await expect(page.locator('#news-owner')).toBeVisible();
 await expect(page.locator('#news-owner-filter')).toHaveValue('published');
 await expect(page.locator('.news-owner-summary')).toHaveText(record.summary);
 await expect(page.getByRole('link',{name:'Read original article',exact:true})).toHaveAttribute('href',record.sourceUrl);
 await page.getByRole('button',{name:'Edit story',exact:true}).click();
 await expect(page.locator('#news-review-dialog')).toBeVisible();
 await page.locator('#news-review-state').selectOption('published');
 await page.locator('#news-review-summary').fill(record.summary+' Corrected.');
 await expect(page.locator('#news-review-confirm')).toHaveAttribute('required','');
 await expect(page.locator('#news-review-source-time')).not.toHaveValue('');
 expect(errors).toEqual([]);
});

test('Markets labels issuer announcements and explicit tickers for members',async({page})=>{
 const at=new Date().toISOString();
 const item={id:'c'.repeat(24),headline:'Example reports quarterly financial results',summary:'',locked:true,category:'markets',sourceType:'issuer-release',tickers:[{exchange:'NASDAQ',symbol:'SMALL'}],classification:'update',sourceName:'GlobeNewswire',sourceUrl:'https://www.globenewswire.com/news-release/example.html',sourcePublishedAt:at,publishedAt:at};
 await page.route('**/api/news*',r=>r.fulfill({json:{items:[item],featured:null,next:null,member:true,markets:{items:[]},pipeline:{status:'ok'}}}));
 await page.goto('http://127.0.0.1:4321/news?category=markets');
 await expect(page.locator('.news-story')).toContainText('Company announcement');
 await expect(page.locator('.news-story')).toContainText('NASDAQ: SMALL');
 await expect(page.locator('.news-story')).toContainText('Example reports');
});


test('server-rendered dollar amounts preserve controls and hydrate into working category filters',async({page})=>{
 const at=new Date().toISOString();
 const story={id:'c'.repeat(24),headline:'Founder raises $1.1M for independent creator tools',summary:'The founder raised $1.1M to expand the creator software product, while keeping the $2 monthly subscription tier available for existing customers.',category:'indie-building',classification:'update',sourceName:'Tech.eu',sourceUrl:'https://tech.eu/2026/11/28/creator-tools/',sourcePublishedAt:at,publishedAt:at};
 const payload={items:[story],featured:null,next:null,updatedAt:at,pipeline:{status:'ok'},stocks:[]};
 const template=await readFile('server/generated/news.html','utf8');
 const html=renderNewsIndex(template,{...payload,boot:{...payload,category:'all'}});
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/news*',route=>route.fulfill({json:payload}));
 await page.route('http://127.0.0.1:4321/news',route=>route.fulfill({contentType:'text/html',body:html}));
 await page.goto('http://127.0.0.1:4321/news');
 await expect(page.locator('[data-news-updated]')).toContainText('Sources checked');
 await expect(page.locator('[data-news-feed]')).toContainText(story.headline);
 await page.locator('[data-news-category="indie-building"]').click();
 await expect(page.locator('[data-news-latest-title]')).toHaveText('Indie Building');
 await expect(page.locator('[data-news-feed]')).toContainText(story.headline);
 await expect(page.locator('[data-news-more]')).toHaveCount(1);
 expect(errors).toEqual([]);
});

test('home headlines cycle by keyboard, honor reduced motion and fall back to News', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 800 });
  const items = [
    { id: 'a'.repeat(24), headline: 'Independent tools' },
    { id: 'invalid', headline: 'Skip this item' },
    { id: 'b'.repeat(24), headline: 'A long headline '.repeat(14).trim() },
  ];
  await page.route('**/api/news?view=brief', r => r.fulfill({ json: { items } }));
  await page.goto('http://127.0.0.1:4321/');
  const wire = page.getByRole('complementary', { name: 'News headlines' });
  const link = wire.locator('.wire-current a');
  await expect(link).toHaveText('Independent tools');
  await wire.getByRole('button', { name: 'Next headline' }).press('Enter');
  await expect(link).toHaveText(items[2].headline);
  await expect(link).toHaveAttribute('href', /^\/news\/.*b{24}$/);
  expect(await link.evaluate(node => node.getAnimations().length)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await wire.getByRole('button', { name: 'Previous headline' }).press('Enter');
  await expect(link).toHaveText(items[0].headline);
  await page.route('**/api/news?view=brief', r => r.fulfill({ status: 503, json: {} }));
  const response = page.waitForResponse('**/api/news?view=brief');
  await page.reload();
  await response;
  await expect(link).toHaveAttribute('href', '/news');
  await expect(wire.getByRole('button')).toHaveCount(0);
});

test('news layout switches without losing links and the topic breakdown counts the lead once', async ({page})=>{
 const at=new Date(Date.now()-60000).toISOString();
 const stories=['markets','security','security'].map((category,i)=>({
  id:String(i+1).repeat(24),category,headline:'News item '+i,summary:'Summary '+i,
  sourceName:'Publisher',sourceUrl:'https://example.com/'+i,sourcePublishedAt:at,publishedAt:at,
 }));
 await page.route('**/api/news*',route=>{
  const filtered=new URL(route.request().url()).searchParams.get('category')==='security';
  return route.fulfill({json:{items:filtered?stories.slice(1):stories,featured:filtered?null:stories[0],next:null,updatedAt:at}});
 });
 await page.goto('http://127.0.0.1:4321/news');
 const mix=page.locator('.press-topics');
 await expect(mix.locator('strong')).toHaveText(['2','1']);
 const feature=page.locator('.news-lead');
 await expect(feature.locator('.news-summary')).toBeVisible();
 await page.getByRole('button',{name:'Headlines',exact:true}).press('Enter');
 await expect(feature.locator('.news-summary')).toBeHidden();
 await expect(feature.locator('.news-source')).toBeVisible();
 await expect(page.locator('.news-story-link')).toHaveCount(3);
 await mix.getByRole('button',{name:/Security/}).click();
 await expect(page.locator('.news-story-link')).toHaveCount(2);
 await expect(page.locator('.press-mix')).toBeHidden();
 await expect(page.locator('[data-news-category=security]')).toBeFocused();
 await expect(page.locator('.news-story .news-summary').first()).toBeHidden();
 await page.getByRole('button',{name:'Briefing',exact:true}).click();
 await expect(page.locator('.news-story .news-summary').first()).toBeVisible();
});
