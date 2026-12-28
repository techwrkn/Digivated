import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveRecord } from '../server/admin-store.mjs';
import { launchPublic, makeLaunchHandler, renderLaunch } from '../server/launch-pages.mjs';
import { makeSavedItemHandler } from '../server/saved-items.mjs';
import { makePublicHandler } from '../server/public-community.mjs';
import { createCollectionStore, initialCollections, mergeCollections, validateCollections } from '../src/lib/collections.mjs';
import { testRedis } from './helpers/redis.mjs';
import { nameSlug } from '../src/lib/public-slug.mjs';
const template='<html><head><title>LAUNCH_TITLE</title><meta name="description" content="LAUNCH_DESCRIPTION"><link rel="canonical" href="https://digivated.com/launch-template"></head><body><!--LAUNCH_BODY--></body></html>';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFJkAAAAASUVORK5CYII=';
const record=id=>({id,name:'Same name',creator:'Creator',email:'SECRET_EMAIL_'+id,notes:'SECRET_NOTES',description:'An independent project to help creators build.',url:'https://example.com',category:'Apps',status:'pending',consent:true,date:new Date().toISOString(),image:png});
const page={bio:'An approved bio.',alt:'Project dashboard',ctaLabel:'Try the app',ctaUrl:'https://example.com/app',consent:true,gallery:[{image:png,alt:'Settings screen'}]};
test('a published project shares its own card, whatever version the template names', async () => {
 const item={id:'project-one',slug:'same-name-project-one',name:'Same name',description:'A useful project.',creator:'Creator',category:'Apps',sponsored:false,bio:'',ctaLabel:'Visit project',ctaUrl:'https://example.com',socialUrl:'',image:'',gallery:[]};
 const shared=template.replace('</head>','<meta property="og:image" content="https://digivated.com/share/launch.png?v=20261228"/></head>');
 assert.match(await renderLaunch(item,{template:shared}),/og:image" content="https:\/\/digivated\.com\/projects\/same-name-project-one\?card=launch/);
});
test('published project pages lead to feedback and further discovery', async () => {
 const item={id:'project-one',slug:'same-name-project-one',name:'Same name',description:'A useful project.',creator:'Creator',category:'Apps',sponsored:false,bio:'',ctaLabel:'Visit project',ctaUrl:'https://example.com',socialUrl:'',image:'',gallery:[]};
 const html=await renderLaunch(item,{template});
 assert.match(html,/href="#feedback">Discussion<\/a>/);
 assert.match(html,/id="feedback" class="launch-panel launch-comments" data-project-comments="project-one"/);
 assert.match(html,/<h2 id="launch-comments-title">Discussion<\/h2>/);
 assert.doesNotMatch(html,/launch-comment-form/,'guests no longer get a posting form; the signed-in discussion replaces it');
 const draft = await renderLaunch(item,{template,draft:true});
 assert.doesNotMatch(draft,/data-project-comments|href="#feedback"/);
 assert.match(html,/href="#similar">Similar<\/a>/);
 assert.match(html,/href="\/categories\/productivity">Browse category/);
 assert.doesNotMatch(html, /<dt>Website<\/dt>/);
 const distinctSite = await renderLaunch({...item, website:'https://example.com/about'}, {template});
 assert.match(distinctSite, /<dt>Website<\/dt><dd><a href="https:\/\/example.com\/about"/);
 assert.match(html,/rel="canonical" href="https:\/\/digivated.com\/projects\/same-name-project-one"/);
 const graph=JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1]||'{}')['@graph']||[];
 const schema=graph.find(node=>node['@type']==='WebPage')||{};
 assert.equal(schema.name,'Same name');
 assert.equal(schema.url,'https://digivated.com/projects/same-name-project-one');
 assert.ok(graph.some(node=>node['@type']==='Organization')&&graph.some(node=>node['@type']==='WebSite'),'site nodes referenced by the page must exist');
 assert.ok(graph.some(node=>node['@type']==='BreadcrumbList'));
});
test('project details keep the logo separate from the cover and preserve gallery uploads', async () => {
 const listing = {...record('project-one'), slug:'sample', status:'approved', pagePublished:true};
 const logoOnly = launchPublic({...listing, page:{consent:true}});
 const logoOnlyHtml = await renderLaunch(logoOnly,{template});
 assert.match(logoOnlyHtml,/class="launch-identity dg-project-art"[^]*src="\/api\/projects\?image=project-one&amp;v=[a-f0-9]{12}(?:&amp;w=96)?"/);
 assert.match(logoOnlyHtml,/alt="Same name"/);
 assert.doesNotMatch(logoOnlyHtml,/class="launch-cover"/);
 assert.match(logoOnlyHtml,/id="gallery"/);

 const annotated = launchPublic({...listing,page});
 const annotatedHtml = await renderLaunch(annotated,{template});
 assert.match(annotatedHtml,/class="launch-cover"[^>]*><img src="[^"]*asset=primary"/);
 assert.match(annotatedHtml,/asset=0" alt="Settings screen"/);
});
async function call(handler,url){let body;const headers={};const res={statusCode:200,setHeader:(k,v)=>headers[k]=v,end:x=>body=x};await handler({method:'GET',url,headers:{}},res);return {status:res.statusCode,body:Buffer.isBuffer(body)?body:String(body),headers};}
test('Redis: explicit page publication, collision-safe stable URLs, private fields, withdrawal and deletion',{skip:!process.env.DIGIVATED_TEST_REDIS_PORT},async()=>{
 const redis=testRedis(11);await redis(['FLUSHDB']);
 const handler=makeLaunchHandler({redis,template});
 const saved=makeSavedItemHandler({redis});const publicApi=makePublicHandler('projects',{redis});
 for(const id of ['project-one','project-two'])await redis(['SET',`digivated:submission:${id}`,JSON.stringify(record(id))]);
 let first=await saveRecord(redis,'submission',{...record('project-one'),revision:0,status:'approved'});
 assert.equal(launchPublic(first),null,'old approval is not consent for page');
 first=await saveRecord(redis,'submission',{...first,page,pageAction:'draft'});
 const slug=first.slug;
 const draftPage=await call(handler,`/projects/${slug}`);
 assert.equal(draftPage.status,301);
 assert.equal(draftPage.headers.Location, `/projects/${nameSlug('Same name')}`);
 const draftCanonical=await call(handler, draftPage.headers.Location);
 assert.equal(draftCanonical.status,200);
 assert.equal(draftCanonical.headers['Cache-Control'],'private, no-store');
 assert.doesNotMatch(draftCanonical.body,/An approved bio/);
 assert.equal((await call(handler,`/api/project-page?slug=${slug}&asset=0`)).status,404);
 await assert.rejects(saveRecord(redis,'submission',{...first,page:{...page,consent:false},pageAction:'publish'}),e=>e.status===400);
 await assert.rejects(saveRecord(redis,'submission',{...first,page:{...page,ctaUrl:'javascript:alert(1)'},pageAction:'publish'}),e=>e.status===400);
 await assert.rejects(saveRecord(redis,'submission',{...first,status:'rejected',page,pageAction:'publish'}),e=>e.status===400);
 first=await saveRecord(redis,'submission',{...first,name:'Renamed <script>alert(1)</script>',page,pageAction:'publish'});
 assert.equal(first.slug,slug);
 let response=await call(handler,`/projects/${slug}`);assert.equal(response.status,301);assert.equal(response.headers.Location, `/projects/${nameSlug(first.name)}`);response=await call(handler, response.headers.Location);assert.equal(response.status,200);assert.match(response.body,/&lt;script&gt;/);assert.match(response.body,/An approved bio/);assert.match(response.body,/<h1>/);assert.doesNotMatch(response.body,/SECRET_EMAIL|SECRET_NOTES|reviewedAt|consentedAt|pagePublished/);assert.equal(response.headers['Cache-Control'],'private, no-store');
 assert.equal((await call(handler,`/api/project-page?slug=${slug}&asset=0`)).status,200);
 const second=await saveRecord(redis,'submission',{...record('project-two'),revision:0,status:'approved',page,pageAction:'publish'});assert.notEqual(second.slug,slug);
 assert.equal((await call(saved,'/api/saved-item?type=project&id=project-one')).status,200);
 first=await saveRecord(redis,'submission',{...first,page,pageAction:'unpublish'});const withdrawn=await call(handler,`/projects/${slug}`);assert.equal(withdrawn.status,301);assert.equal((await call(handler, withdrawn.headers.Location)).status,200);assert.equal((await call(handler,`/api/project-page?slug=${slug}&asset=primary`)).status,404);
 first=await saveRecord(redis,'submission',{...first,page:{...page,bio:'',gallery:[]},removeImage:true,pageAction:'publish'});response=await call(handler,`/projects/${slug}`);assert.equal(response.status,200);assert.doesNotMatch(response.body,/id="gallery"/);assert.match(response.body,/href="https:\/\/example.com\/app"/);
 first=await saveRecord(redis,'submission',{...first,status:'archived'});assert.equal((await call(saved,'/api/saved-item?type=project&id=project-one')).status,404);assert.equal((await call(handler,`/projects/${slug}`)).status,404);
 await redis(['DEL','digivated:submission:project-two']);assert.equal((await call(handler,`/projects/${second.slug}`)).status,404);assert.equal((await call(publicApi,'/api/projects?id=project-two')).status,404);
 await redis(['FLUSHDB']);
});
test('collections: multi-folder membership, persistence, duplicate import, validation and atomic storage failure',()=>{
 let raw=null;let fail=false;const storage={getItem:()=>raw,setItem:(_,value)=>{if(fail)throw new Error('quota');raw=value;}};
 const store=createCollectionStore(storage);const item={type:'project',id:'project-one'};
 store.update(data=>{data.collections[0].items.push(item);data.collections.push({id:'ideas',name:'Ideas',items:[item,{type:'resource',id:'resource-one'}]});});
 assert.equal(createCollectionStore(storage).get().collections[1].items.length,2);
 store.update(data=>{data.collections[0].items=[];data.collections[1].name='New name';});assert.equal(store.get().collections[1].items.length,2);
 const merged=mergeCollections(store.get(),store.get());assert.equal(merged.collections.length,2);assert.equal(merged.collections[1].items.length,2);
 const before=raw;fail=true;assert.throws(()=>store.update(data=>data.collections=[]),/previous collections are unchanged/);assert.equal(raw,before);assert.equal(store.get().collections.length,2);
 assert.throws(()=>validateCollections({version:2,collections:[]}),/not supported/);
 assert.throws(()=>validateCollections({version:1,collections:[{id:'bad',name:'',items:[]}]}));
 assert.throws(()=>validateCollections({version:1,collections:[{id:'bad',name:'Okay',items:[{type:'script',id:'one'}]}]}));
 assert.throws(()=>createCollectionStore({getItem(){throw new Error('blocked');}}),/unavailable/);
 assert.deepEqual(mergeCollections(initialCollections(),initialCollections()),initialCollections());
});

test('launch rendering preserves literal content and removes scripts from private previews',async()=>{
 const item=launchPublic({...record('literal'),name:'LAUNCH_DESCRIPTION $& <script>',page},true);
 const html=await renderLaunch(item,{draft:true,template:template.replace('</body>','<script src="/analytics.js"></script></body>')});
 assert.ok(html.includes('<h1>LAUNCH_DESCRIPTION $&amp; &lt;script&gt;</h1>'));
 assert.doesNotMatch(html,/<script\b/);assert.match(html,/noindex,nofollow/);assert.doesNotMatch(html,/SECRET_EMAIL|SECRET_NOTES/);
});

test('project meta descriptions are trimmed to a search-friendly length', async () => {
  const { metaDescription } = await import('../server/launch-pages.mjs');
  assert.equal(metaDescription('  short   text\nhere '), 'short text here');
  const trimmed = metaDescription('word '.repeat(200));
  assert.ok(trimmed.length <= 155 && trimmed.endsWith('word') && !trimmed.includes('…'));
});

test('a warm listing server sees an instant publication from another worker immediately', {skip:!process.env.DIGIVATED_TEST_REDIS_PORT},async()=>{
 const redis=testRedis(11);
 await redis(['FLUSHDB']);
 try {
  const reader=makeLaunchHandler({redis:command=>redis(command),template});
  const project={...record('instant-project'),name:'New Arrival',revision:0};
  await redis(['SET','digivated:submission:'+project.id,JSON.stringify(project)]);
  assert.equal((await call(reader,'/projects/new-arrival')).status,404);
  await saveRecord(redis,'submission',{...project,status:'approved'});
  const live=await call(reader,'/projects/new-arrival');
  assert.equal(live.status,200);
  assert.match(live.body,/New Arrival/);
  assert.doesNotMatch(live.body,/SECRET_EMAIL|SECRET_NOTES/);
 } finally { await redis(['FLUSHDB']); }
});
