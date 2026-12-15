import { TECHWRK_ID } from './techwrk.mjs';
import { createClient } from '@supabase/supabase-js';
import { memberConfig } from './member-community.mjs';

// Every account follows the Digivated profile, once. The "done" set remembers who has been
// handled, so anyone who later unfollows stays unfollowed. No follow notifications are sent,
// so the Digivated inbox isn't flooded. Uses the same keys as the regular Follow button.
export const DIGIVATED_ACCOUNT_ID = 'f93275da-b86c-4bba-8d98-846c2e780f3a';
export const AUTO_FOLLOW_DONE = 'digivated:auto-follow:done';
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

// Adds the follow only the first time this account is seen. Returns true when it followed.
const ONCE = `if redis.call('SADD',KEYS[1],ARGV[1])==0 then return 0 end
if redis.call('EXISTS',KEYS[4])==0 then redis.call('SREM',KEYS[1],ARGV[1]);return 0 end
redis.call('SADD',KEYS[2],ARGV[1]);redis.call('SADD',KEYS[3],ARGV[2]);return 1`;

export const TECHWRK_DONE = 'digivated:auto-follow:techwrk:done';
// Do not enroll older accounts when the reconciliation job scans existing users.
const rollout = Date.parse('2026-12-15T01:30:00Z');
export function autoFollowDigivated(redis, accountId) {
  return followOnce(redis, accountId, DIGIVATED_ACCOUNT_ID, AUTO_FOLLOW_DONE);
}
export async function followTechwrk(redis, accountId, createdAt) {
  if (!(Date.parse(createdAt) >= rollout)) return false;
  return followOnce(redis, accountId, TECHWRK_ID, TECHWRK_DONE);
}
async function followOnce(redis, accountId, target, done) {
  const id = String(accountId || '');
  if (!UUID.test(id) || id === target) return false;
  const result = await redis(['EVAL', ONCE, 4,
    done,
    `digivated:creator:followers:${target}`,
    `digivated:creator:following:${id}`,
    `digivated:creator:profile:${target}`,
    id, target]);
  return Number(result) === 1;
}

// Never lets a problem here affect the request that called it.
export async function quietAutoFollow(redis, accountId, createdAt) {
  await followTechwrk(redis, accountId, createdAt).catch(() => false);
  try { return await autoFollowDigivated(redis, accountId); } catch { return false; }
}

// Catches up every existing account (and anyone the request hook missed). Cheap after the
// first run: only ids missing from the done set are touched.
export async function syncAutoFollows(env, redis, injected) {
  let client = injected;
  if (!client) {
    const cfg = memberConfig(env);
    if (!cfg || !env.COMMUNITY_SUPABASE_SECRET_KEY) return { followed: 0, skipped: true };
    client = createClient(cfg.url, env.COMMUNITY_SUPABASE_SECRET_KEY, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  }
  let followed = 0;
  for (let page = 1; page <= 200; page++) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: 500 });
    if (error || !Array.isArray(data?.users)) break;
    const users = data.users.filter(user => user && !user.is_anonymous && !user.deleted_at && UUID.test(user.id || ''));
    const ids = users.map(user => user.id);
    const recent = users.filter(user => user.email_confirmed_at && Date.parse(user.created_at) >= rollout);
    if (recent.length) {
      const seen = await redis(['SMISMEMBER', TECHWRK_DONE, ...recent.map(user => user.id)]);
      for (const [i, user] of recent.entries()) {
        if (!Number(seen?.[i]) && await followTechwrk(redis, user.id, user.created_at)) followed++;
      }
    }
    if (ids.length) {
      const seen = await redis(['SMISMEMBER', AUTO_FOLLOW_DONE, ...ids]);
      for (let i = 0; i < ids.length; i++) if (Number(seen?.[i]) !== 1 && await autoFollowDigivated(redis, ids[i])) followed++;
    }
    if (data.users.length < 500) break;
  }
  return { followed };
}
