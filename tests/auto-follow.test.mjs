import test from 'node:test';import assert from 'node:assert';
import { followTechwrk, quietAutoFollow, syncAutoFollows } from '../server/auto-follow.mjs';
import { TECHWRK_ID } from '../server/techwrk.mjs';
import { testRedis } from './helpers/redis.mjs';

const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
test('request and reconciliation only auto-follow Techwrk', async () => {
 const commands = [];
 const redis = async command => {
  commands.push(command);
  return command[0] === 'SMISMEMBER' ? [0] : 1;
 };
 const created_at = '2027-01-01T00:00:00Z';
 assert.equal(await quietAutoFollow(redis, A, created_at), true);
 const users = [{ id: B, created_at, email_confirmed_at: created_at }, { id: A }];
 const client = { auth: { admin: { listUsers: async () => ({ data: { users } }) } } };
 assert.deepEqual(await syncAutoFollows({}, redis, client), { followed: 1 });
 assert.equal(commands.length, 3);
 assert.ok(commands.filter(command => command[0] === 'EVAL')
  .every(command => command.at(-1) === TECHWRK_ID));
});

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
