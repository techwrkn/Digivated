import { deleteAccount } from './account-deletion.mjs';
import { rows, v2db, v2dbConfig } from './v2-store.mjs';

const retiredId = 'f93275da-b86c-4bba-8d98-846c2e780f3a';
const projectUrl = 'https://cglkjclolglwizwepvmy.supabase.co';
const completed = 'digivated:retired-creator:completed';

export async function retireDigivatedCreator(env, redis) {
  if (env.VERCEL !== '1' || env.VERCEL_ENV !== 'production') return;
  if (v2dbConfig(env)?.url !== projectUrl) throw new Error('Unexpected production database');
  if (await redis(['EXISTS', completed])) return;
  // Leave time for the current run to finish before a later cron retries.
  if (await redis(['SET', completed + ':retry', '1', 'NX', 'EX', 240]) !== 'OK') return;

  const db = v2db(env);
  const [listings, checkouts, wallet] = await Promise.all([
    rows(db.from('listings').select('id').eq('user_id', retiredId).limit(1)),
    rows(db.from('digivated_v2_checkout').select('id').eq('user_id', retiredId).limit(1)),
    rows(db.from('digivated_v2_users').select('id').eq('id', retiredId).limit(1)),
  ]);
  if (listings.length || checkouts.length || wallet.length) throw new Error('Retired account has Floor records');

  const { data, error } = await db.auth.admin.getUserById(retiredId);
  if (error && error.code !== 'user_not_found') throw new Error('Could not verify retired account');
  const user = data?.user;
  if (user) {
    if (user.id !== retiredId || !user.email || !env.SUBMISSIONS_REDIS_REST_TOKEN) {
      throw new Error('Could not verify retired account');
    }
    let operation = 'storage';
    try {
      await deleteAccount({
        redis: command => {
          operation = command[0];
          return redis(command);
        },
        account: { id: retiredId, email: user.email.trim().toLowerCase(), mailboxVerified: false },
        secret: env.SUBMISSIONS_REDIS_REST_TOKEN,
        deleteUser: id => {
          operation = 'sign-in';
          return db.auth.admin.deleteUser(id);
        },
        storage: db.storage,
      });
    } catch (error) {
      console.error('Digivated creator retirement failed during', operation, error.name);
      throw error;
    }
  }
  const remaining = await redis(['EXISTS', `digivated:creator:profile:${retiredId}`, `digivated:creator:followers:${retiredId}`]);
  if (Number(remaining) !== 0) throw new Error('Retired creator cleanup is incomplete');
  await redis(['DEL', 'digivated:auto-follow:done']);
  await redis(['SET', completed, '1']);
  console.info('Retired Digivated creator account');
}
