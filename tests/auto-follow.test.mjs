import test from 'node:test';import assert from 'node:assert';
import {autoFollowDigivated,syncAutoFollows,DIGIVATED_ACCOUNT_ID} from '../server/auto-follow.mjs';
// tiny fake redis running the Lua logic by hand
function fake(){const sets=new Map(),kv=new Map([[`digivated:creator:profile:${DIGIVATED_ACCOUNT_ID}`,'{}']]);const S=k=>{if(!sets.has(k))sets.set(k,new Set());return sets.get(k)};
 return {sets,redis:async c=>{if(c[0]==='SMISMEMBER')return c.slice(2).map(i=>S(c[1]).has(i)?1:0);
  if(c[0]==='EVAL'){const [,, ,done,fol,fing,prof,id,dg]=c;if(S(done).has(id))return 0;S(done).add(id);if(!kv.has(prof)){S(done).delete(id);return 0}S(fol).add(id);S(fing).add(dg);return 1}}}}
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
test('follows once, respects unfollow, skips self',async()=>{const f=fake();
 assert.equal(await autoFollowDigivated(f.redis,A),true);assert.equal(await autoFollowDigivated(f.redis,A),false);
 assert.equal(await autoFollowDigivated(f.redis,DIGIVATED_ACCOUNT_ID),false);
 f.sets.get(`digivated:creator:followers:${DIGIVATED_ACCOUNT_ID}`).delete(A);
 assert.equal(await autoFollowDigivated(f.redis,A),false);
 const client={auth:{admin:{listUsers:async()=>({data:{users:[{id:A},{id:B},{id:DIGIVATED_ACCOUNT_ID}]}})}}};
 assert.deepEqual(await syncAutoFollows({},f.redis,client),{followed:1});
 assert.ok(f.sets.get(`digivated:creator:followers:${DIGIVATED_ACCOUNT_ID}`).has(B));});

import {followTechwrk} from '../server/auto-follow.mjs';
import {TECHWRK_ID} from '../server/techwrk.mjs';
import {testRedis} from './helpers/redis.mjs';
test('Techwrk auto-follow only enrolls new accounts once, including through reconciliation', {skip:!process.env.DIGIVATED_TEST_REDIS_PORT},async()=>{
 const redis=testRedis(11);
 await redis(['FLUSHDB']);
 const created='2027-01-01T00:00:00Z';
 await redis(['SET','digivated:creator:profile:'+TECHWRK_ID,'{}']);
 assert.equal(await followTechwrk(redis,A,'2026-11-01T00:00:00Z'),false);
 assert.equal(await followTechwrk(redis,TECHWRK_ID,created),false);
 assert.equal(await followTechwrk(redis,A,created),true);
 const followers='digivated:creator:followers:'+TECHWRK_ID;
 assert.equal(await redis(['SISMEMBER',followers,A]),1);
 await redis(['SREM',followers,A]);
 await redis(['SREM','digivated:creator:following:'+A,TECHWRK_ID]);
 const users=[A,B].map(id=>({id,created_at:created,email_confirmed_at:created}));
 await syncAutoFollows({},redis,{auth:{admin:{listUsers:async()=>({data:{users}})}}});
 assert.deepEqual(await redis(['SMEMBERS',followers]),[B]);
 await redis(['FLUSHDB']);
});
