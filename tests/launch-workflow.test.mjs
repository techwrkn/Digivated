import test from 'node:test';
import assert from 'node:assert/strict';
import { nextFreeLaunch, badgeSnippet, verifyProjectBadge, publishQueued, makeLaunchQueueHandler } from '../server/launch-queue.mjs';
import { publicIPv4, readProjectSite, siteDetails, hasProjectBadge } from '../server/project-site.mjs';
import { validateEdit } from '../server/admin-store.mjs';
import { projectPathFor } from '../src/lib/public-slug.mjs';
const record={id:'fixture-project',accountId:'owner',email:'owner@example.com',name:'Fixture',creator:'Builder',description:'A useful independent project.',category:'Other',url:'https://example.com',image:'data:image/png;base64,fixture',consent:true,status:'pending',date:'2026-11-13T00:00:00Z',launch:{kind:'free',scheduledAt:'2026-11-23T00:00:00Z',scheduledTimestamp:Date.parse('2026-11-23')}};
test('free dates pick the next 9 AM Eastern batch across DST and year changes',()=>{
 assert.equal(nextFreeLaunch(Date.parse('2026-11-22T04:00:00Z')),'2026-11-22T14:00:00.000Z');
 assert.equal(nextFreeLaunch(Date.parse('2026-11-23T13:59:59Z')),'2026-11-23T14:00:00.000Z');
 assert.equal(nextFreeLaunch(Date.parse('2026-11-23T14:00:00Z')),'2026-11-24T14:00:00.000Z');
 assert.equal(nextFreeLaunch(Date.parse('2026-12-31T14:00:00Z')),'2027-01-01T14:00:00.000Z');
 assert.equal(nextFreeLaunch(Date.parse('2027-03-14T12:00:00Z')),'2027-03-14T13:00:00.000Z');
});
test('metadata import decodes text and caps form field lengths',()=>{
 assert.deepEqual(siteDetails('<title>A &amp; B</title><meta name="description" content="Useful &quot;tools&quot;">'),{name:'A & B',description:'Useful "tools"'});
 assert.equal(siteDetails('<meta property="og:site_name" content="'+ 'x'.repeat(200)+'">').name.length,120);
});
test('badge must reference the correct project in a real anchor',()=>{
 const badge=badgeSnippet(record.id);assert.equal(hasProjectBadge(badge,record.id),true);
 for(const html of ['<!--'+badge+'-->','<script>'+badge+'</script>','<textarea>'+badge+'</textarea>',badgeSnippet('other')])assert.equal(hasProjectBadge(html,record.id),false);
});
test('remote reads refuse private addresses, credentials, ports and redirects before request',async()=>{
 for(const address of ['127.0.0.1','10.1.2.3','169.254.169.254','172.16.0.1','192.168.0.1','100.64.1.1','::1'])assert.equal(publicIPv4(address),false);
 assert.equal(publicIPv4('93.184.216.34'),true);
 let called=false;
 for(const url of ['http://example.com','https://127.0.0.1','https://user:pass@example.com','https://example.com:8080'])await assert.rejects(readProjectSite(url,{resolve:async()=>{called=true;return [];}}));
 assert.equal(called,false);
 await assert.rejects(readProjectSite('https://example.com',{resolve:async()=>[{address:'127.0.0.1'}],transport:()=>{throw Error('transport should not run');}}),/cannot be checked/);
});
test('verification isolates accounts, rejects missing badges and detects revision conflicts',async()=>{
 const redis=async command=>command[0]==='GET'?JSON.stringify(record):0;
 await assert.rejects(verifyProjectBadge(redis,{id:'other'},record.id,async()=>{throw Error('must not fetch');}),/not awaiting/);
 await assert.rejects(verifyProjectBadge(redis,{id:'owner'},record.id,async()=>({html:''})),/Badge not found/);
 await assert.rejects(verifyProjectBadge(redis,{id:'owner'},record.id,async()=>({html:badgeSnippet(record.id)})),/changed/);
});
test('a verified badge saves a queue timestamp and retries preserve verification',async()=>{
 const scheduledAt=nextFreeLaunch();
 let stored={...record,launch:{kind:'free',scheduledAt}};
 const redis=async command=>{
  if(command[0]==='GET')return JSON.stringify(stored);
  assert.equal(command[0],'EVAL');
  stored=JSON.parse(command[8]);
  return 1;
 };
 const owner={id:'owner'};
 assert.deepEqual(await verifyProjectBadge(redis,owner,record.id,async()=>({html:badgeSnippet(record.id)})),{verified:true,scheduledAt});
 assert.equal(stored.launch.scheduledTimestamp,Date.parse(scheduledAt));
 const previous=stored;
 const noFurtherRead=async()=>assert.fail('A verified project should not need another website fetch');
 assert.deepEqual(await verifyProjectBadge(redis,owner,record.id,noFurtherRead),{verified:true,scheduledAt});
 assert.equal(stored,previous);
 stored={...previous,status:'approved'};
 assert.equal((await verifyProjectBadge(redis,owner,record.id,noFurtherRead)).pageUrl,projectPathFor(record));
});
test('only verified, due, pending free projects publish; legacy and paid remain untouched',async()=>{
 let calls=0;const redis=async()=>{calls++;return 1;};
 for(const candidate of [record,{...record,launch:undefined},{...record,status:'archived',launch:{...record.launch,badgeVerifiedAt:'2026-11-13'}},{...record,launch:{...record.launch,kind:'instant',badgeVerifiedAt:'2026-11-13'}}])assert.equal(await publishQueued(redis,candidate,Date.parse('2026-11-24')),null);
 assert.equal(await publishQueued(redis,{...record,launch:{...record.launch,badgeVerifiedAt:'2026-11-13'}},Date.parse('2026-11-22')),null);assert.equal(calls,0);
 let saved;const projection=await publishQueued(async c=>{if(c[0]==='EVAL')saved=JSON.parse(c[8]);return 1;},{...record,launch:{...record.launch,badgeVerifiedAt:'2026-11-13'}},Date.parse('2026-11-24'));
 assert.equal(projection.publishedAt,'2026-11-24T00:00:00.000Z');assert.equal(projection.pageUrl,projectPathFor(record));assert.equal(saved.status,'approved');
});
test('cron rejects missing or wrong credentials without database access',async()=>{
 const handler=makeLaunchQueueHandler({env:{CRON_SECRET:'test-secret'},redis:()=>{throw Error('must not access');}});
 for(const headers of [{},{authorization:'Bearer wrong'}]){const res={setHeader(){},end(){}};await handler({method:'GET',headers},res);assert.equal(res.statusCode,401);}
});
test('admin instant purchase moderation fails clearly when unpaid and allows verified purchases',()=>{
 const unpaid={...record,promotion:{requested:true,included:'instant-launch',verified:false}};
 assert.throws(()=>validateEdit('submission',{...unpaid,status:'approved',revision:0},unpaid),/verify their instant launch payment/);
 const paid={...unpaid,promotion:{...unpaid.promotion,verified:true}};
 assert.equal(validateEdit('submission',{...paid,image:undefined,status:'approved',revision:0},paid).status,'approved');
 assert.equal(validateEdit('submission',{...unpaid,image:undefined,status:'pending',revision:0},unpaid).status,'pending');
});

test('a damaged queue entry does not block other due launches', async () => {
 const due = {...record,launch:{...record.launch,scheduledAt:'2020-01-01T00:00:00Z',badgeVerifiedAt:'2020-01-01'}};
 const redis = async ([command,key]) => {
  if (command === 'ZRANGEBYSCORE') return ['damaged',record.id];
  if (command === 'GET') return key.endsWith('damaged') ? '{' : JSON.stringify(due);
  if (command === 'EVAL') return 1;
  assert.fail('Unexpected command: '+command);
 };
 const handler = makeLaunchQueueHandler({env:{CRON_SECRET:'test-secret'},redis});
 const res = {setHeader(){},end(body){this.body=JSON.parse(body);}};
 await handler({method:'GET',headers:{authorization:'Bearer test-secret'}},res);
 assert.equal(res.statusCode,503);
 assert.deepEqual(res.body,{checked:2,published:1,failed:1});
});

test('hidden and inert anchors do not count as a displayed badge',()=>{
 const badge=badgeSnippet(record.id);
 for(const extra of ['hidden','hidden="false"','inert','style="display:none"','style="visibility: hidden !important"']) {
  assert.equal(hasProjectBadge(badge.replace('<a ',`<a ${extra} `),record.id),false,extra);
 }
 assert.equal(hasProjectBadge(badge.replace('<a ','<a title="hidden badge example" data-hidden="false" aria-hidden="false" '),record.id),true);
});

test('real Redis: badge verification queues a project and the cycle publishes it once', {skip:!process.env.DIGIVATED_TEST_REDIS_PORT},async()=>{
 const {testRedis}=await import('./helpers/redis.mjs');
 const redis=testRedis(12);await redis(['FLUSHDB']);
 try{
  const scheduledAt=nextFreeLaunch(),scheduled=Date.parse(scheduledAt);
  const fixture={...record,launch:{kind:'free',scheduledAt,scheduledTimestamp:scheduled}};
  await redis(['SET',`digivated:submission:${fixture.id}`,JSON.stringify(fixture)]);
  const {makeSubmissionHandler}=await import('../server/submissions.mjs');
  const submit=makeSubmissionHandler({redis,env:{SUBMISSIONS_ORIGIN:'https://digivated.test'},verifyAccount:async()=>({id:'owner',email:'owner@example.com'}),readSite:async()=>({html:badgeSnippet(fixture.id)})});
  const verificationResponse={setHeader(){},end(body){this.body=JSON.parse(body);}};
  await submit({method:'POST',url:'/api/submissions',headers:{origin:'https://digivated.test','content-type':'application/json',authorization:'Bearer fixture-session'},body:{action:'verify-badge',id:fixture.id}},verificationResponse);
  assert.equal(verificationResponse.statusCode,200);
  const verified=verificationResponse.body;
  assert.equal(verified.verified,true);
  assert.equal(verified.pageUrl,undefined);
  assert.equal(Number(await redis(['ZSCORE','digivated:launch:free',fixture.id])),scheduled);
  assert.equal(await redis(['GET',`digivated:public:submission:${fixture.id}`]),null);
  let now=scheduled-1;
  const handler=makeLaunchQueueHandler({redis,now:()=>now,env:{CRON_SECRET:'fixture-secret'}});
  async function cycle(){const res={setHeader(){},end(body){this.body=JSON.parse(body);}};await handler({method:'GET',headers:{authorization:'Bearer fixture-secret'}},res);return res;}
  assert.deepEqual((await cycle()).body,{checked:0,published:0,failed:0});
  now=scheduled;
  const published=await cycle();assert.equal(published.statusCode,200);assert.equal(published.body.published,1);
  const saved=JSON.parse(await redis(['GET',`digivated:submission:${fixture.id}`]));
  assert.equal(saved.status,'approved');assert.equal(saved.publishedAt,scheduledAt);
  assert.equal(JSON.parse(await redis(['GET',`digivated:public:submission:${fixture.id}`])).pageUrl,projectPathFor(fixture));
  assert.deepEqual(await redis(['ZRANGE','digivated:public:submissions',0,-1]),[fixture.id]);
  assert.equal(await redis(['ZSCORE','digivated:launch:free',fixture.id]),null);
  assert.deepEqual((await cycle()).body,{checked:0,published:0,failed:0});
  assert.equal((await verifyProjectBadge(redis,{id:'owner'},fixture.id,()=>assert.fail('Already verified'))).pageUrl,projectPathFor(fixture));
  // Two workers holding the same revision cannot publish twice.
  await redis(['SET',`digivated:submission:${fixture.id}`,JSON.stringify({...fixture,launch:{...fixture.launch,badgeVerifiedAt:new Date().toISOString()}})]);
  const concurrent=await Promise.all([1,2].map(()=>publishQueued(redis,{...fixture,launch:{...fixture.launch,badgeVerifiedAt:new Date().toISOString()}},now)));
  assert.equal(concurrent.filter(Boolean).length,1);
 }finally{await redis(['FLUSHDB']);}
});

test('verification runtime fits the website-check deadline and cycle has its own budget',async()=>{
 const {readFile}=await import('node:fs/promises');
 const config=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
 assert.ok(config.functions['api/submissions.js'].maxDuration>=30);
 assert.ok(config.functions['api/[route].js'].maxDuration>=60);
 assert.ok(config.crons.some(c=>c.path==='/api/launch-queue'&&c.schedule==='*/5 * * * *'));
});

test('website verification follows apex/www redirects but refuses unrelated domains',async()=>{
 const {EventEmitter}=await import('node:events');let requests=0;
 function transport(url,_options,onResponse){
  const req=new EventEmitter();req.end=()=>queueMicrotask(()=>{
   requests++;const res=new EventEmitter();res.statusCode=requests===1?301:200;
   res.headers=requests===1?{location:'https://www.example.com/project'}:{'content-type':'text/html'};res.resume=()=>{};
   onResponse(res);if(requests>1){res.emit('data',Buffer.from(badgeSnippet(record.id)));res.emit('end');}req.emit('close');
  });req.destroy=error=>{if(error)req.emit('error',error);req.emit('close');};return req;
 }
 const options={resolve:async()=>[{address:'93.184.216.34'}],transport};
 assert.equal((await readProjectSite('https://example.com',options)).url,'https://www.example.com/project');
 requests=0;
 const hostile=(url,options,callback)=>transport(url,options,res=>{res.headers.location='https://other.example.net/';callback(res);});
 await assert.rejects(readProjectSite('https://example.com',{...options,transport:hostile}),/another site/);
});


test('November catch-up reads, publishes and preserves unrelated scheduled launches', async () => {
 const old = Date.parse('2026-11-30T00:00:00Z');
 const launch = {kind:'free',scheduledAt:new Date(old).toISOString(),scheduledTimestamp:old,badgeVerifiedAt:'2026-11-21T20:00:00Z'};
 const moved = {...record, date:'2026-11-20T16:00:00Z', launch};
 const preserved = {...moved, id:'different-booking', date:'2026-11-14T10:00:00Z'};
 const items = new Map([[moved.id,moved],[preserved.id,preserved]]);
 let now = Date.parse('2026-11-23T13:00:00Z');
 const redis = async ([command,key,...args]) => {
  if (command==='ZRANGEBYSCORE' && key==='digivated:launch:free') {
   const [min,max] = args;
   return min === '-inf' && max < old ? [] : [...items.values()].filter(item=>item.status==='pending').map(item=>item.id);
  }
  if (command==='GET') return JSON.stringify(items.get(key.split(':').at(-1)) || null);
  if (command==='SCARD') return 1;
  if (command==='EVAL' && args[1]==='digivated:submission:'+moved.id) {
   const saved=JSON.parse(args[6]);
   items.set(saved.id,saved);
   return 1;
  }
  return null;
 };
 const {makeLaunchesHandler}=await import('../server/launches.mjs');
 const upcoming=makeLaunchesHandler({redis,now:()=>now,env:{}});
 const handler=makeLaunchQueueHandler({redis,now:()=>now,env:{CRON_SECRET:'fixture-secret'}});
 async function run(fn,url){
  const res={setHeader(){},end(body){this.body=JSON.parse(body);}};
  await fn({method:'GET',url,headers:url.startsWith('/api/launches')?{}:{authorization:'Bearer fixture-secret'}},res);
  assert.equal(res.statusCode,200);
  return res.body;
 }
 const before=await run(upcoming,'/api/launches?view=upcoming');
 assert.deepEqual(before.items.map(item=>[item.id,item.launchAt,item.watchers]),[
  [moved.id,'2026-11-23T14:00:00.000Z',1],[preserved.id,'2026-11-30T14:00:00.000Z',1],
 ]);
 assert.equal((await run(handler,'/api/launch-queue')).published,0);
 now=Date.parse('2026-11-23T14:00:00Z');
 assert.equal((await run(handler,'/api/launch-queue')).published,1);
 assert.equal(items.get(moved.id).launch.scheduledAt,'2026-11-23T14:00:00.000Z');
 assert.equal(items.get(preserved.id).status,'pending');
 assert.equal((await run(handler,'/api/launch-queue')).published,0);
});

test('free launch options are upcoming days at 9 AM Eastern across daylight saving', async () => {
  const { freeLaunchOptions, nextFreeLaunch } = await import('../src/lib/launch-calendar.mjs');
  const hour = iso => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(Date.parse(iso)));
  for (const now of [Date.parse('2026-02-26T15:00:00Z'), Date.parse('2026-10-27T15:00:00Z'), Date.parse('2026-11-26T18:45:00Z')]) {
    const options = freeLaunchOptions(now);
    assert.equal(options.length, 8);
    assert.equal(options[0], nextFreeLaunch(now));
    for (const [index, iso] of options.entries()) {
      assert.equal(new Date(iso).getUTCDay(), (new Date(options[0]).getUTCDay() + index) % 7);
      assert.equal(hour(iso), 9);
      assert.ok(Date.parse(iso) > now);
    }
    assert.deepEqual(options, [...new Set(options)].sort());
  }
});

test('admin launch date accepts all days at 9 AM Eastern', async () => {
  const { freeLaunchAtDate } = await import('../src/lib/launch-calendar.mjs');
  assert.equal(freeLaunchAtDate('2027-01-18'), '2027-01-18T14:00:00.000Z');
  assert.equal(freeLaunchAtDate('2027-03-15'), '2027-03-15T13:00:00.000Z');
  assert.equal(freeLaunchAtDate('2027-01-19'), '2027-01-19T14:00:00.000Z');
  assert.equal(freeLaunchAtDate('2027-02-30'), null);
  assert.equal(freeLaunchAtDate(''), null);
});

test('December early release only publishes the requested verified bookings once', {skip:!process.env.DIGIVATED_TEST_REDIS_PORT},async()=>{
 const {testRedis}=await import('./helpers/redis.mjs');
 const redis=testRedis(12);await redis(['FLUSHDB']);
 const scheduledAt='2026-12-14T14:00:00.000Z',now=Date.parse('2026-12-14T04:10:00Z');
 const entries=[['6999857a-b57a-4a6d-bd43-346103c0c0be','BuildMyShopAI'],['941fbe04-e9b2-4404-be5c-3a410045e283','IndiePvP'],['other','Other']];
 const handler=makeLaunchQueueHandler({redis,now:()=>now,env:{VERCEL_ENV:'production',CRON_SECRET:'fixture-secret'}});
 async function run(){
  const res={setHeader(){},end(body){this.body=JSON.parse(body);}};
  await handler({method:'GET',headers:{authorization:'Bearer fixture-secret'}},res);
  return res.body.published;
 }
 for(const verified of [false,true]){
  for(const [id,name] of entries){
   const launch={kind:'free',scheduledAt,scheduledTimestamp:Date.parse(scheduledAt),badgeVerifiedAt:verified?new Date(now).toISOString():null};
   await redis(['SET','digivated:submission:'+id,JSON.stringify({...record,id,name,accountId:id,launch})]);
   await redis(['ZADD','digivated:launch:free',launch.scheduledTimestamp,id]);
  }
  assert.equal(await run(),verified?2:0);
 }
 assert.equal(await run(),0);
 assert.deepEqual(await redis(['ZRANGE','digivated:launch:free',0,-1]),['other']);
 await redis(['FLUSHDB']);
});
