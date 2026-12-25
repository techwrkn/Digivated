import test from 'node:test';
import assert from 'node:assert/strict';
import {makeCreatorProfileHandler} from '../server/creator-profile.mjs';

const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFJkAAAAASUVORK5CYII=';
const alice='123e4567-e89b-42d3-a456-426614174000',bob='123e4567-e89b-42d3-a456-426614174001';
function fixture(options={}){
 const values=new Map(),sets=new Map(),members=new Map();
 const redis=async([command,...args])=>{
  if(command==='GET')return values.get(args[0])??null;
  if(command==='SET'){values.set(args[0],args[1]);return 'OK';}
  if(command==='DEL'){values.delete(args[0]);return 1;}
  if(command==='INCR'){const n=Number(values.get(args[0])||0)+1;values.set(args[0],n);return n;}
  if(command==='ZADD'){const items=sets.get(args[0])||[];items.unshift(args[2]);sets.set(args[0],items);return 1;}
  if(command==='ZREM')return 1;
  if(command==='ZREVRANGE')return(sets.get(args[0])||[]).slice(Number(args[1]),Number(args[2])+1);
  if(command==='MGET')return args.map(key=>values.get(key)||null);
  if(command==='SCARD')return (members.get(args[0])||new Set()).size;
  if(command==='SMEMBERS')return [...(members.get(args[0])||new Set())];
  if(command==='SISMEMBER')return (members.get(args[0])||new Set()).has(args[1])?1:0;
  if(command==='EVAL'&&args[1]===1){const key=args[2];const n=Number(values.get(key)||0)+1;values.set(key,n);return n;}
  if(command==='EVAL'&&args[1]===2){const [,count,postKey,setKey,member]=args;if(!values.has(postKey))return -1;const group=members.get(setKey)||new Set();if(group.has(member))group.delete(member);else group.add(member);members.set(setKey,group);return group.size;}
  if(command==='EVAL'){const [,count,wait,daily,duplicate]=args;assert.equal(count,3);if(values.has(wait))return 1;const n=Number(values.get(daily)||0)+1;values.set(daily,n);if(n>30)return 2;if(values.has(duplicate))return 3;values.set(wait,'1');values.set(duplicate,'1');return 0;}
  throw Error(command);
 };
 const handler=makeCreatorProfileHandler({redis,env:options.env||{},storageClient:options.storageClient,verifyAccount:async req=>req.headers.authorization?{id:req.headers.authorization==='Alice'?alice:bob}:null});
 const call=async(method,url,body,actor)=>{let raw;const res={setHeader(){},end(value){raw=value;}};await handler({method,url,body,headers:{origin:'https://digivated.com','content-type':'application/json',...(actor?{authorization:actor}:{})}},res);return{status:res.statusCode,...JSON.parse(raw)};};
 return{call,values,sets,members};
}
test('Following is authenticated and pages the actual followed authors',async()=>{
 const {call,values,sets,members}=fixture();
 assert.equal((await call('GET','/?action=posts&following=1')).status,401);
 values.set('digivated:creator:profile:'+alice,JSON.stringify({name:'Alice',public:true,image:PHOTO}));
 values.set('digivated:creator:profile:'+bob,JSON.stringify({name:'Bob',public:true,image:PHOTO}));
 const outsider='123e4567-e89b-42d3-a456-426614174002';
 values.set('digivated:creator:profile:'+outsider,JSON.stringify({name:'Outsider',public:true}));
 members.set('digivated:creator:following:'+alice,new Set([bob]));
 const ids=Array.from({length:82},(_,index)=>`123e4567-e89b-42d3-a456-${String(index).padStart(12,'0')}`);
 sets.set('digivated:creator:posts',ids);
 ids.forEach((id,index)=>values.set('digivated:creator:post:'+id,JSON.stringify({id,authorId:index===8?alice:index===63?bob:outsider,body:'A real update',createdAt:'2026-11-10T12:00:00.000Z'})));
 const feed=await call('GET','/?action=posts&following=1',null,'Alice');
 assert.equal(feed.status,200);assert.deepEqual(feed.posts.map(post=>post.author.name),['Alice','Bob']);assert.equal(feed.next,null);
 assert.equal((await call('GET','/?action=posts',null,'Alice')).posts.length,50);
});

test('Following pagination resumes after the last matched post',async()=>{
 const {call,values,sets,members}=fixture();
 values.set('digivated:creator:profile:'+alice,JSON.stringify({name:'Alice',public:true,image:PHOTO}));
 values.set('digivated:creator:profile:'+bob,JSON.stringify({name:'Bob',public:true,image:PHOTO}));
 members.set('digivated:creator:following:'+alice,new Set([bob]));
 const ids=Array.from({length:30},(_,index)=>`123e4567-e89b-42d3-a456-${String(index).padStart(12,'0')}`);
 sets.set('digivated:creator:posts',ids);
 ids.forEach(id=>values.set('digivated:creator:post:'+id,JSON.stringify({id,authorId:bob,body:'A real update',createdAt:'2026-11-10T12:00:00.000Z'})));
 const first=await call('GET','/?action=posts&following=1',null,'Alice');
 assert.equal(first.posts.length,20);assert.equal(first.next,20);
 const second=await call('GET','/?action=posts&following=1&offset='+first.next,null,'Alice');
 assert.equal(second.posts.length,10);assert.equal(second.next,null);
 assert.equal(new Set([...first.posts,...second.posts].map(post=>post.id)).size,30);
});
test('creator conversation requires a public profile and blocks links and fast repeated posts',async()=>{
 const {call,values}=fixture();
 assert.equal((await call('POST','/?action=post',{body:'Hello builders'},'Alice')).status,403);
 await call('POST','/',{name:'Alice',public:true,image:PHOTO},'Alice');
 assert.equal((await call('POST','/?action=post',{body:'Visit https://spam.example'},'Alice')).status,400);
 const first=await call('POST','/?action=post',{body:'What are you building today?'},'Alice');assert.equal(first.status,201);
 assert.equal((await call('POST','/?action=post',{body:'Another message'},'Alice')).status,429);
 const publicFeed=await call('GET','/?action=posts');assert.equal(publicFeed.posts.length,1);assert.equal(publicFeed.posts[0].author.name,'Alice');
 values.delete('digivated:creator:rate:'+alice);
 const reply=await call('POST','/?action=post',{body:'Here is an update',parentId:first.post.id},'Alice');assert.equal(reply.status,201);
 assert.equal((await call('GET','/?action=posts&parent='+first.post.id)).posts.length,1);
 assert.equal((await call('POST','/?action=delete-post',{id:first.post.id},'Bob')).status,403);
 assert.equal((await call('POST','/?action=delete-post',{id:first.post.id},'Alice')).status,200);
 assert.equal((await call('GET','/?action=posts')).posts.length,0);
});

test('likes and bookmarks are private to the signed-in viewer and can be undone',async()=>{
 const {call,values}=fixture();await call('POST','/',{name:'Alice',public:true,image:PHOTO},'Alice');
 const created=await call('POST','/?action=post',{body:'Building a better project page'},'Alice');const id=created.post.id;
 assert.equal((await call('POST','/?action=react',{id,kind:'like'},'Bob')).likes,1);
 assert.equal((await call('POST','/?action=react',{id,kind:'save'},'Bob')).active,true);
 const publicPost=(await call('GET','/?action=posts&post='+id)).posts[0];assert.equal(publicPost.likes,1);assert.equal(publicPost.liked,false);assert.equal(publicPost.saved,false);
 const bobPost=(await call('GET','/?action=posts&post='+id,null,'Bob')).posts[0];assert.equal(bobPost.liked,true);assert.equal(bobPost.saved,true);
 assert.equal((await call('GET','/?action=posts&saved=1',null,'Bob')).posts.length,1);
 assert.equal((await call('POST','/?action=react',{id,kind:'save'},'Bob')).active,false);
 assert.equal((await call('GET','/?action=posts&saved=1',null,'Bob')).posts.length,0);
 values.set('digivated:creator:profile:'+alice,JSON.stringify({name:'',public:false}));
 assert.equal((await call('POST','/?action=react',{id,kind:'like'},'Bob')).status,404);
});

test('post media uses signed upload ticket and verifies file before publishing',async()=>{
 const env={COMMUNITY_SUPABASE_URL:'https://example.supabase.co',COMMUNITY_SUPABASE_SECRET_KEY:'test-secret'};let uploaded=false;
 const storageClient={storage:{from:bucket=>{assert.equal(bucket,'creator-media');return{createSignedUploadUrl:async()=>({data:{token:'signed-token'},error:null}),info:async()=>({data:uploaded?{size:1000,contentType:'image/png'}:null,error:uploaded?null:new Error('missing')})};}}};
 const {call}=fixture({env,storageClient});await call('POST','/',{name:'Alice',public:true,image:PHOTO},'Alice');
 assert.equal((await call('POST','/?action=media-ticket',{type:'video/mp4',size:12582913},'Alice')).status,400);
 assert.equal((await call('POST','/?action=media-ticket',{type:'image/png',size:3145729},'Alice')).status,400);
 const ticket=await call('POST','/?action=media-ticket',{type:'image/png',size:1000},'Alice');assert.equal(ticket.status,200);assert.equal(ticket.token,'signed-token');
 assert.equal((await call('POST','/?action=post',{body:'My latest work',mediaPath:ticket.path},'Alice')).status,400);
 uploaded=true;const created=await call('POST','/?action=post',{body:'My latest work',mediaPath:ticket.path},'Alice');assert.equal(created.status,201);assert.match(created.post.media.url,/creator-media/);
 assert.equal((await call('POST','/?action=post',{body:'Another work',mediaPath:ticket.path},'Bob')).status,403);
});

test('the header avatar serves only the signed-in member’s uploaded logo', async () => {
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3foAAAAASUVORK5CYII=','base64');
 const handler=makeCreatorProfileHandler({
  redis:async ([command, key])=>{
   assert.equal(command,'GET');
   return key===`digivated:creator:logo:${alice}`?`data:image/png;base64,${png.toString('base64')}`:null;
  },
  verifyAccount:async req=>req.headers.authorization?{id:req.headers.authorization==='Alice'?alice:bob}:null,
 });
 const avatar=async authorization=>{
  const headers=new Map();
  const res={setHeader:(key,value)=>headers.set(key,value),end(body){this.body=body;}};
  await handler({method:'GET',url:'/?action=avatar',headers:{authorization}},res);
  return {status:res.statusCode,body:res.body,headers};
 };
 assert.equal((await avatar()).status,401);
 assert.equal((await avatar('Bob')).status,204);
 const owner=await avatar('Alice');
 assert.equal(owner.status,200);
 assert.deepEqual(owner.body,png);
 assert.equal(owner.headers.get('Cache-Control'),'private, no-store');
});

test('public creator surfaces share owned product defaults without changing saved profiles', async () => {
 const {call,values,sets,members}=fixture();
 const profile={name:'Alice',bio:'',website:'',social:'',hasLogo:false};
 const saved=JSON.stringify(profile);
 values.set('digivated:creator:profile:'+alice,saved);
 values.set('digivated:creator:profile:'+bob,JSON.stringify({name:'Alice'}));
 sets.set('digivated:creator:public',[alice,bob]);
 const project={id:'launch',name:'Orbit',description:'Organize your project notes.',url:'https://orbit.example',socialUrl:'https://x.com/orbit',image:'data:image/png;base64,fixture',status:'approved',consent:true,accountId:alice};
 values.set('digivated:submission:launch',JSON.stringify(project));
 sets.set('digivated:public:submissions',['launch']);
 const postId='123e4567-e89b-42d3-a456-426614174010';
 values.set('digivated:creator:post:'+postId,JSON.stringify({id:postId,authorId:alice,body:'Building Orbit',createdAt:'2026-12-13T00:00:00Z'}));
 sets.set('digivated:creator:posts',[postId]);
 members.set('digivated:creator:followers:'+bob,new Set([alice]));
 const shown=(await call('GET','/?id='+alice)).profile;
 assert.match(shown.logoUrl,/^\/api\/projects\?image=launch&v=/);
 assert.equal(shown.bio,'Maker of Orbit.');
 assert.equal(shown.website,'https://orbit.example/');
 assert.equal(shown.social,'https://x.com/orbit');
 const people=(await call('GET','/?action=discover')).creators;
 assert.equal(people[0].logoUrl,shown.logoUrl);
 assert.equal(people[0].bio,shown.bio);
 assert.equal(people[0].headline,shown.headline);
 assert.equal(people[1].logoUrl,'/community-avatar.svg','a same-name creator receives a neutral avatar, never another maker’s product');
 assert.equal(people[1].headline,'Community member');
 assert.equal(people[1].bio,'Part of the Digivated community.');
 assert.equal((await call('GET','/?action=posts')).posts[0].author.logoUrl,shown.logoUrl);
 assert.equal((await call('GET','/?action=connections&type=followers&id='+bob)).people[0].logoUrl,shown.logoUrl);
 assert.equal(values.get('digivated:creator:profile:'+alice),saved,'display enrichment never writes profile fields');
 values.set('digivated:creator:profile:'+alice,JSON.stringify({...profile,hasLogo:true,bio:'My own words',website:'https://alice.example',social:'https://x.com/alice'}));
 const custom=(await call('GET','/?id='+alice)).profile;
 assert.equal(custom.logoUrl,'/api/creator-profile?logo='+alice);
 assert.equal(custom.bio,'My own words');
 assert.equal(custom.website,'https://alice.example');
 assert.equal(custom.social,'https://x.com/alice');
 values.set('digivated:creator:profile:'+alice,saved);
 for(const extra of [{status:'pending'},{status:'archived'},{consent:false},{accountId:bob}]){
  values.set('digivated:submission:launch',JSON.stringify({...project,...extra}));
  const excluded=(await call('GET','/?id='+alice)).profile;
  assert.equal(excluded.logoUrl,'/community-avatar.svg');
  assert.equal(excluded.bio,'Part of the Digivated community.');
  assert.equal((await call('GET','/?action=discover')).creators[0].logoUrl,'/community-avatar.svg');
 }
});

test('real Redis: launch setup creates one public profile without replacing existing details', {skip:!process.env.DIGIVATED_TEST_REDIS_PORT}, async()=>{
 const {testRedis}=await import('./helpers/redis.mjs');
 const redis=testRedis(13);
 await redis(['FLUSHDB']);
 const handler=makeCreatorProfileHandler({redis,env:{},verifyAccount:async()=>({id:alice})});
 const setup=async name=>{
   const res={setHeader(){},end(){}};
   await handler({method:'POST',url:'/?action=setup',headers:{origin:'https://digivated.com','content-type':'application/json'},body:{name,bio:'Building Orbit',website:'https://example.com',email:'private@example.com'}},res);
   return res.statusCode;
 };
 assert.equal(await setup('Alice'),200);
 assert.equal(await setup('Replacement'),409);
 const saved=JSON.parse(await redis(['GET','digivated:creator:profile:'+alice]));
 assert.equal(saved.name,'Alice');
 assert.equal(saved.email,undefined);
 assert.deepEqual(await redis(['ZRANGE','digivated:creator:public',0,-1]),[alice]);
});
