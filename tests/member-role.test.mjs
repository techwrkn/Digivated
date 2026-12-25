import test from 'node:test';
import assert from 'node:assert/strict';
import {makeCreatorProfileHandler} from '../server/creator-profile.mjs';
import {readRoles} from '../server/member-role.mjs';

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
  if(command==='ZCARD')return(sets.get(args[0])||[]).length;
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
test('Members pick Maker or Browser, and only those two values are kept',async()=>{
 const {call,values}=fixture();
 values.set('digivated:creator:profile:'+alice,JSON.stringify({name:'Alice',public:true}));
 assert.equal((await call('POST','/?action=role',{role:'browser'})).status,401);
 assert.equal((await call('POST','/?action=role',{role:'admin'},'Alice')).status,400);
 assert.equal((await call('GET','/',null,'Alice')).role,null);
 const saved=await call('POST','/?action=role',{role:'browser'},'Alice');
 assert.equal(saved.status,200);assert.equal(saved.role,'browser');
 assert.equal(values.get('digivated:creator:role:'+alice),'browser');
 assert.equal((await call('GET','/',null,'Alice')).role,'browser');
 assert.equal((await call('GET','/?id='+alice)).profile.role,'browser');
 await call('POST','/?action=role',{role:'maker'},'Alice');
 assert.equal((await call('GET','/?id='+alice)).profile.role,'maker');
});

test('Accounts that never chose are shown as Makers',async()=>{
 const values=new Map([['digivated:creator:role:'+bob,'browser']]);
 const roles=await readRoles(async([command,...keys])=>{assert.equal(command,'MGET');return keys.map(key=>values.get(key)??null);},[alice,bob,'not-an-id']);
 assert.deepEqual([...roles],[[alice,'maker'],[bob,'browser']]);
 assert.equal((await readRoles(async()=>{throw Error('down');},[alice])).get(alice),'maker');
});

test('Connections list public followers with roles and the viewer follow state',async()=>{
 const {call,values,members}=fixture();
 const carol='123e4567-e89b-42d3-a456-426614174002',hidden='123e4567-e89b-42d3-a456-426614174003';
 values.set('digivated:creator:profile:'+alice,JSON.stringify({name:'Alice',public:true}));
 values.set('digivated:creator:profile:'+bob,JSON.stringify({name:'Bob',headline:'Maker of things',public:true}));
 values.set('digivated:creator:profile:'+carol,JSON.stringify({name:'Carol',public:true}));
 values.set('digivated:creator:profile:'+hidden,JSON.stringify({name:'',public:true}));
 values.set('digivated:creator:role:'+carol,'browser');
 members.set('digivated:creator:followers:'+alice,new Set([carol,bob,hidden]));
 members.set('digivated:creator:following:'+bob,new Set([carol]));
 assert.equal((await call('GET','/?action=connections&id='+alice+'&type=friends')).status,400);
 const list=await call('GET','/?action=connections&id='+alice+'&type=followers',null,'Bob');
 assert.equal(list.status,200);assert.equal(list.total,3);
 assert.deepEqual(list.people.map(p=>[p.name,p.role,p.following,p.self]),[['Bob','maker',false,true],['Carol','browser',true,false]]);
 assert.equal((await call('GET','/?action=connections&id='+hidden+'&type=followers')).status,404);
});

test('Follow status tells a signed-in viewer which of these authors they follow',async()=>{
 const {call,members}=fixture();
 const carol='123e4567-e89b-42d3-a456-426614174002';
 members.set('digivated:creator:following:'+alice,new Set([bob]));
 assert.equal((await call('GET','/?action=follow-status&ids='+bob)).status,401);
 const result=await call('GET',`/?action=follow-status&ids=${bob},${carol},not-an-id,${bob}`,null,'Alice');
 assert.equal(result.status,200);assert.deepEqual(result.following,[bob]);
 assert.deepEqual((await call('GET','/?action=follow-status',null,'Alice')).following,[]);
});

test('A verified maker is linked to their guest launches without taking ownership',async()=>{
 const {ownedSubmissions,makerLinkKey}=await import('../server/project-account.mjs');
 const store=new Map(),zsets=new Map();
 const guest={id:'guest-1',email:'maker@example.com',name:'Guest launch'},owned={id:'owned-1',email:'maker@example.com',accountId:alice},other={id:'other-1',email:'else@example.com'};
 for(const row of [guest,owned,other])store.set('digivated:submission:'+row.id,JSON.stringify(row));
 const redis=async([command,...args])=>{
  if(command==='GET')return store.get(args[0])??null;
  if(command==='SET'){if(args.includes('NX')&&store.has(args[0]))return null;store.set(args[0],args[1]);return 'OK';}
  if(command==='MGET')return args.map(key=>store.get(key)??null);
  if(command==='ZREVRANGE')return args[0]==='digivated:submissions'?(args[3]==='WITHSCORES'?['guest-1','1','owned-1','2','other-1','3']:[]):(zsets.get(args[0])||[]);
  if(command==='ZADD'){const list=zsets.get(args[0])||[];for(let i=2;i<args.length;i+=2)list.push(args[i]);zsets.set(args[0],list);return 1;}
  throw Error(command);
 };
 const rows=await ownedSubmissions(redis,{id:alice,email:'maker@example.com'},'secret');
 assert.deepEqual(rows.map(row=>row.id).sort(),['guest-1','owned-1']);
 assert.equal(store.get(makerLinkKey('guest-1')),alice);
 assert.equal(store.has(makerLinkKey('owned-1')),false);
 assert.equal(store.has(makerLinkKey('other-1')),false);
 assert.equal(JSON.parse(store.get('digivated:submission:guest-1')).accountId,undefined);
 store.set(makerLinkKey('guest-1'),bob);await ownedSubmissions(redis,{id:alice,email:'maker@example.com'},'secret');
 assert.equal(store.get(makerLinkKey('guest-1')),bob,'an existing link is never overwritten');
});

test('Signed-in members post as their profile, starting from their sign-in name when they have none',async()=>{
 const {accountIdentity,ensureIdentity}=await import('../server/discussions.mjs');
 const store=new Map(),index=[];
 const redis=async([command,...args])=>{
  if(command==='GET')return store.get(args[0])??null;
  if(command==='SET'){if(args.includes('NX')&&store.has(args[0]))return null;store.set(args[0],args[1]);return 'OK';}
  if(command==='ZADD'){index.push(args[2]);return 1;}
  throw Error(command);
 };
 store.set('digivated:creator:profile:'+alice,JSON.stringify({name:'Alice Maker',hasLogo:true}));
 assert.deepEqual(await accountIdentity(redis,{id:alice,displayName:'Ignored Name'}),{name:'Alice Maker',avatar:`/api/creator-profile?logo=${alice}`,profileUrl:`/creator?id=${alice}`});
 assert.equal(await accountIdentity(redis,{id:bob}),null,'no profile and no sign-in name still asks');
 const auto=await accountIdentity(redis,{id:bob,displayName:'Bob Builder'});
 assert.equal(auto.name,'Bob Builder');assert.equal(auto.profileUrl,`/creator?id=${bob}`);assert.ok(index.includes(bob));
 assert.equal((await ensureIdentity(redis,{id:bob,displayName:'Other'},'Typed Name')).name,'Bob Builder');
});

test('Makers get their launches, Maker role and blank details filled from their launches',async()=>{
 const {call,values,sets}=fixture();
 const launch=(id,extra)=>JSON.stringify({id,name:id==='ship'?'ShipPress':'Older Tool',description:'Ship press releases fast.',url:'https://shippress.example',image:'/logo.png',status:'approved',consent:true,date:'2026-11-01',...extra});
 values.set('digivated:creator:profile:'+alice,JSON.stringify({name:'Alice',public:true}));
 values.set('digivated:submission:ship',launch('ship',{accountId:alice}));
 values.set('digivated:submission:older',launch('older',{email:'alice@example.com'}));
 values.set('digivated:submission:maker:older',alice);
 values.set('digivated:submission:other',launch('other',{accountId:bob}));
 sets.set('digivated:public:submissions',['ship','older','other']);
 const shown=await call('GET','/?id='+alice);
 assert.deepEqual(shown.projects.map(p=>p.name),['ShipPress','Older Tool']);
 assert.equal(shown.profile.role,'maker');
 assert.equal(shown.profile.headline,'Maker of ShipPress and 1 more');
 assert.match(shown.profile.building,/^ShipPress — Ship press releases fast\./);
 assert.equal(shown.profile.website,'https://shippress.example/');
 assert.deepEqual(shown.profile.openTo,['feedback']);
 assert.equal(JSON.parse(values.get('digivated:creator:profile:'+alice)).headline,undefined,'nothing is written to the saved profile');
 values.set('digivated:creator:profile:'+alice,JSON.stringify({name:'Alice',public:true,headline:'Designer',building:'Something new',website:'https://alice.example',openTo:['work']}));
 const typed=(await call('GET','/?id='+alice)).profile;
 assert.deepEqual([typed.headline,typed.building,typed.website,typed.openTo],['Designer','Something new','https://alice.example',['work']]);
 assert.equal((await call('GET','/',null,'Alice')).role,'maker');
 assert.equal(values.get('digivated:creator:role:'+alice),'maker');
 values.set('digivated:creator:role:'+bob,'browser');
 assert.equal((await call('GET','/',null,'Bob')).role,'browser','a chosen role is never changed');
});

test('Makers without an account get one followable automatic profile, which they take over on sign-in',async()=>{
 const {guestMakerFor,claimGuestMaker,guestLinkKey}=await import('../server/guest-makers.mjs');
 const {isPublicProfile}=await import('../server/profile-visibility.mjs');
 const {call,values,members,sets}=fixture();
 const redis=async([command,...args])=>{
  if(command==='GET')return values.get(args[0])??null;
  if(command==='SET'){if(args.includes('NX')&&values.has(args[0]))return null;values.set(args[0],args[1]);return 'OK';}
  if(command==='SMEMBERS')return [...(members.get(args[0])||new Set())];
  if(command==='SADD'){const set=members.get(args[0])||new Set();set.add(args[1]);members.set(args[0],set);return 1;}
  if(command==='SREM'){members.get(args[0])?.delete(args[1]);return 1;}
  if(command==='DEL'){members.delete(args[0]);values.delete(args[0]);return 1;}
  if(command==='ZADD'){const nx=args[1]==='NX',[score,member]=nx?args.slice(2):args.slice(1);if(nx&&index.has(member))return 0;index.set(member,score);return 1;}
  if(command==='ZREM'){return index.delete(args[1])?1:0;}
  throw Error(command);
 };
 const index=new Map();
 const sheng={id:'sheng',creator:'Chuanyi Su',email:'Chuanyi@Example.com',name:'Sheng',description:'Learn Cantonese.',url:'https://sheng.example',image:'/l.png',status:'approved',consent:true,date:'2026-11-20'};
 const second={...sheng,id:'second',name:'Second',email:'chuanyi@example.com'};
 const guest=await guestMakerFor(redis,sheng,'secret');
 assert.match(guest,/^[a-f0-9-]{36}$/);
 assert.equal(await guestMakerFor(redis,second,'secret'),guest,'one profile per maker email');
 assert.equal(await guestMakerFor(redis,{...sheng,id:'x',email:'',creator:'No Email'},'secret'),'');
 assert.equal(await guestMakerFor(redis,{...sheng,accountId:alice},'secret'),'');
 const saved=JSON.parse(values.get('digivated:creator:profile:'+guest));
 assert.equal(saved.name,'Chuanyi Su');assert.equal(saved.guest,true);assert.equal(JSON.stringify(saved).includes('example.com'),false,'email never stored on the profile');
 values.set('digivated:submission:sheng',JSON.stringify(sheng));sets.set('digivated:public:submissions',['sheng']);
 const shown=await call('GET','/?id='+guest);
 assert.equal(shown.profile.claimable,true);assert.deepEqual(shown.projects.map(p=>p.name),['Sheng']);assert.equal(shown.profile.headline,'Maker of Sheng');
 members.set('digivated:creator:followers:'+guest,new Set([bob]));members.set('digivated:creator:following:'+bob,new Set([guest]));
 assert.equal(await claimGuestMaker(redis,guest,alice),true);
 assert.deepEqual([...members.get('digivated:creator:followers:'+alice)],[bob]);
 assert.deepEqual([...members.get('digivated:creator:following:'+bob)],[alice]);
 assert.equal(isPublicProfile(JSON.parse(values.get('digivated:creator:profile:'+guest))),false);
 assert.equal(JSON.parse(values.get('digivated:creator:profile:'+alice)).name,'Chuanyi Su');
 assert.deepEqual([...index.keys()],[alice],'the member shows on People as soon as they take over the profile');
 assert.equal((await call('GET','/?id='+guest)).movedTo,alice);
 assert.equal(await claimGuestMaker(redis,guest,alice),false,'claiming twice does nothing');
 assert.equal(values.get(guestLinkKey('sheng')),guest);
});

test('Members can list a contact email on their profile; older forms keep it, bad addresses are refused',async()=>{
 const {call,values}=fixture();
 const base={name:'Alice Maker',bio:'',website:'',social:'',image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFJkAAAAASUVORK5CYII='};
 assert.equal((await call('POST','/',{...base,email:'not an email'},'Alice')).status,400);
 assert.equal((await call('POST','/',{...base,email:'a@b.c<script>'},'Alice')).status,400);
 const saved=await call('POST','/',{...base,email:' hello@alice.dev '},'Alice');
 assert.equal(saved.status,200);assert.equal(saved.profile.email,'hello@alice.dev');
 assert.equal((await call('GET','/?id='+alice)).profile.email,'hello@alice.dev');
 // The dashboard form without an email field leaves the saved address alone.
 assert.equal((await call('POST','/',{...base,bio:'New bio'},'Alice')).profile.email,'hello@alice.dev');
 // Clearing the field removes it.
 assert.equal((await call('POST','/',{...base,email:''},'Alice')).profile.email,'');
 assert.equal(JSON.parse(values.get('digivated:creator:profile:'+alice)).email,'');
});

test('People lists every public profile except accounts kept off it, which still have working profiles',async()=>{
 const {call,values,sets}=fixture();
 const hidden='ee178701-c930-4193-b809-01174a1433aa';
 values.set('digivated:creator:profile:'+alice,JSON.stringify({name:'Digivated',bio:'Generate consistent traffic!',headline:'Founder of Digivated',public:true}));
 values.set('digivated:creator:profile:'+hidden,JSON.stringify({name:'Digivated',bio:'',headline:'Founder of Digivated',public:true}));
 sets.set('digivated:creator:public',[hidden,alice]);
 const listed=await call('GET','/?action=discover');
 assert.deepEqual(listed.creators.map(c=>c.id),[alice]);
 assert.equal(listed.creators[0].path,'/creator/digivated','links go straight to the profile address, not the ?id= redirect');
 assert.equal((await call('GET','/?id='+hidden)).profile.name,'Digivated','the profile page still works');
});
