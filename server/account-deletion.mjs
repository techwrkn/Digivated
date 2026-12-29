// Self-service account deletion.
//
// Order matters: site data is cleared first and the sign-in account is removed last.
// Every step is safe to repeat, so if anything fails partway the person can simply
// try again while still signed in. Payment records stay, as tax law requires.
import { accountIndex } from './project-account.mjs';
import { accountPlanKey } from './plans.mjs';
import { accountSalesKey } from './stripe-billing.mjs';
import { clearNotifications, launchWatchersKey, launchWatchingKey } from './notifications.mjs';
import { pointsLedgerKey, pointsTotalKey, removeReputation } from './reputation-store.mjs';
import { TECHWRK_DONE } from './auto-follow.mjs';
import { commentKey, commentIndex } from './card-interactions.mjs';
import { emailSubscriberId, stopWeeklyEmail } from './weekly-subscriptions.mjs';
import { clearReminder } from './return-reminders.mjs';
import { badgeRestKey, quietKey } from './launch-mail.mjs';

const ACCOUNT_READ_BATCH = 20;

async function readRecords(redis, keys) {
  if (keys.length === 1) return [await redis(['GET', keys[0]])];
  try {
    const records = await redis(['MGET', ...keys]);
    if (!Array.isArray(records) || records.length !== keys.length) throw new Error('Incomplete account records');
    return records;
  } catch {
    // Launch records can include large images. Shrink a rejected batch and
    // stop on a failed single read so deletion can safely retry.
    const middle = Math.ceil(keys.length / 2);
    return [...await readRecords(redis, keys.slice(0, middle)), ...await readRecords(redis, keys.slice(middle))];
  }
}

async function scan(redis, indexKey, recordKey, visit) {
  const ids = await redis(['ZRANGE', indexKey, 0, -1]);
  if (!Array.isArray(ids)) throw new Error('Missing account index');
  for (let offset = 0; offset < ids.length; offset += ACCOUNT_READ_BATCH) {
    const page = ids.slice(offset, offset + ACCOUNT_READ_BATCH);
    const rows = await readRecords(redis, page.map(recordKey));
    for (let i = 0; i < page.length; i++) {
      const row = rows[i] && JSON.parse(rows[i]);
      if (row) await visit(page[i], row);
    }
  }
}

// Include unlisted and rejected submissions too. Never use a display name for
// ownership. Re-check ownership and revision atomically before removing a row.
const DROP_LAUNCH = `
local raw=redis.call('GET',KEYS[1])
if not raw then return 0 end
local row=cjson.decode(raw)
if (row.revision or 0)~=tonumber(ARGV[1]) or (row.accountId or '')~=ARGV[2] or (row.email or '')~=ARGV[3] then return -1 end
local id=ARGV[4]
if type(row.slug)=='string' and redis.call('GET','digivated:launch-slug:'..row.slug)==id then
  redis.call('DEL','digivated:launch-slug:'..row.slug)
end
redis.call('DEL',KEYS[1],'digivated:public:submission:'..id,'digivated:submission:maker:'..id,
 'digivated:submission:guest-maker:'..id,'digivated:badge-mail:'..id..':verified','digivated:badge-mail:'..id..':finish',
 'digivated:badge-mail:'..id..':nudge','digivated:badge-mail:'..id..':last-call')
redis.call('ZREM','digivated:submissions',id)
redis.call('ZREM','digivated:public:submissions',id)
redis.call('ZREM','digivated:launch:free',id)
redis.call('SET','digivated:public:slug-version','removed:'..id)
return 1`;

async function eraseLaunches(redis, account, secret) {
  let removed = 0;
  const erase = async (id, row) => {
    if (row.accountId !== account.id && (row.accountId || account.mailboxVerified === false ||
        row.email?.trim().toLowerCase() !== account.email)) return;
    const result = await redis(['EVAL', DROP_LAUNCH, 1, `digivated:submission:${id}`,
      row.revision || 0, row.accountId || '', row.email || '', id]);
    if (result === -1) throw new Error('One of your launches changed while deleting. Please try again.');
    removed += Number(result);
  };
  const key = id => `digivated:submission:${id}`;
  await scan(redis, 'digivated:submissions', key, erase);
  await scan(redis, accountIndex(account.email, secret), key, erase);
  return removed;
}

// Remove references while the authored records are still available. Never
// attribute a notification or a reply using a display name shared by others.
const CLEAR_REFERENCES = `
local function record(key)
  local raw=redis.call('GET',key)
  if not raw then return nil end
  local ok,row=pcall(cjson.decode,raw)
  if ok and type(row)=='table' then return row end
  return nil
end
for _,key in ipairs(KEYS) do
  local kind=redis.call('TYPE',key).ok
  if kind=='set' then
    redis.call('SREM',key,ARGV[1])
  elseif kind=='string' then
    local row=record(key)
    if row and string.find(key,'^digivated:notifications:item:') then
      local href=type(row.href)=='string' and row.href or ''
      local comment=string.match(href,'#comment%-([%w%-]+)$')
      local source=comment and record('digivated:card:comment:'..comment)
      if row.actorId==ARGV[1] or href=='/creator?id='..ARGV[1] or (source and source.accountId==ARGV[1]) then
        if type(row.recipientId)=='string' and type(row.id)=='string' then
          local index='digivated:notifications:index:'..row.recipientId
          local unread='digivated:notifications:unread:'..row.recipientId
          if redis.call('TYPE',index).ok=='zset' then redis.call('ZREM',index,row.id) end
          if redis.call('TYPE',unread).ok=='set' then redis.call('SREM',unread,row.id) end
        end
        redis.call('DEL',key)
      end
    elseif row and type(row.replyToId)=='string' and row.replyTo then
      local parent=record('digivated:card:comment:'..row.replyToId)
      if parent and parent.accountId==ARGV[1] then
        row.replyTo=nil
        row.replyToId=nil
        redis.call('SET',key,cjson.encode(row),'KEEPTTL')
      end
    end
  end
end
return 1`;

async function clearReferences(redis, id) {
  let cursor = '0';
  do {
    const [next, batch] = await redis(['SCAN',cursor,'MATCH','digivated:*','COUNT',500]);
    cursor = String(next);
    const keys = batch.filter(key => /^digivated:(?:notifications:item|card:comment|creator:likes|creator:blocked|thread:voters|thread:react):/.test(key));
    for (let i=0;i<keys.length;i+=100) {
      const chunk = keys.slice(i,i+100);
      await redis(['EVAL',CLEAR_REFERENCES,chunk.length,...chunk,id]);
    }
  } while (cursor !== '0');
}

async function eraseConversations(redis, accountId) {
  let removed = 0;
  await scan(redis, 'digivated:card:comments:all', commentKey, async (id, comment) => {
    if (comment.accountId !== accountId) return;
    if (comment.type && comment.itemId) await redis(['ZREM', commentIndex(comment.type,comment.itemId), id]);
    await redis(['DEL', commentKey(id), `digivated:discussion:likes:${id}`]);
    await redis(['ZREM', 'digivated:card:comments:all', id]);
    removed++;
  });
  const eraseThread = async (id, thread) => {
    if (thread.authorId !== accountId) return;
    if (thread.forum) await redis(['ZREM', `digivated:threads:forum:${thread.forum}`, id]);
    for (const key of [thread.slug && `digivated:thread:slug:${thread.slug}`, thread.newsId && `digivated:thread:news:${thread.newsId}`]) {
      if (key) await redis(['EVAL',"if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0",1,key,id]);
    }
    await redis(['DEL', `digivated:thread:${id}`, `digivated:thread:voters:${id}`,
      ...['useful','learned','shipped'].map(kind => `digivated:thread:react:${kind}:${id}`)]);
    await redis(['ZREM', 'digivated:threads:all', id]);
    await redis(['ZREM', 'digivated:threads:log', id]);
    removed++;
  };
  for (const index of ['digivated:threads:all','digivated:threads:log']) {
    await scan(redis, index, id => `digivated:thread:${id}`, eraseThread);
  }
  return removed;
}

// Replies have no author index. Scan their namespace in batches, including
// replies whose parent has already been removed. Never use blocking KEYS.
async function eraseCreatorContent(redis, id) {
  const prefix = 'digivated:creator:';
  let cursor = '0';
  do {
    const [next, keys] = await redis(['SCAN',cursor,'MATCH',prefix+'post:*','COUNT',ACCOUNT_READ_BATCH]);
    cursor = String(next);
    if (!keys.length) continue;
    const rows = await readRecords(redis, keys);
    for (const [i, raw] of rows.entries()) {
      if (!raw) continue;
      const post = JSON.parse(raw);
      if (post.authorId !== id || keys[i] !== prefix+'post:'+post.id) continue;
      const index = post.parentId ? prefix+'replies:'+post.parentId : prefix+'posts';
      if (post.parentId) {
        await redis(['EVAL',`
          if redis.call('ZREM',KEYS[1],ARGV[1])==0 then return 0 end
          local raw=redis.call('GET',KEYS[2])
          if raw then
            local parent=cjson.decode(raw)
            parent.replies=math.max(0,(parent.replies or 0)-1)
            redis.call('SET',KEYS[2],cjson.encode(parent))
          end
          return 1`,2,index,prefix+'post:'+post.parentId,post.id]);
      } else await redis(['ZREM',index,post.id]);
      await redis(['DEL',keys[i],prefix+'likes:'+post.id]);
    }
  } while (cursor !== '0');
  const inbox = prefix+'inbox:'+id;
  for (const pair of await redis(['ZRANGE',inbox,0,-1])) {
    const members = pair.split(':');
    if (members.length !== 2 || !members.includes(id)) continue;
    const other = members.find(member => member !== id);
    if (!other) continue;
    const dm = prefix+'dm:'+pair;
    await scan(redis, dm, key => prefix+'message:'+key, async (key,msg) => {
      if (msg.from !== id) return;
      await redis(['DEL',prefix+'message:'+key]);
      await redis(['ZREM',dm,key]);
    });
    await redis(['ZREM',prefix+'inbox:'+other,pair]);
    await redis(['DEL',prefix+'unread:'+id+':'+pair,prefix+'unread:'+other+':'+pair]);
  }
  await redis(['DEL',inbox,prefix+'author:'+id,prefix+'saved:'+id,prefix+'blocked:'+id]);
  await redis(['SREM', TECHWRK_DONE, id]);
}

// Uploads use flat UUID folders. Removing the first page repeatedly also
// covers abandoned uploads and avoids skipping files as the list shrinks.
export async function eraseMedia(storage, id) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error('Invalid media owner');
  for (const bucket of ['creator-media','community-media']) {
    const files = storage.from(bucket);
    for (;;) {
      const {data,error} = await files.list(id,{limit:100});
      if (error || !Array.isArray(data)) throw new Error('Could not list account uploads');
      if (!data.length) break;
      if (data.some(file => !file.name || /[/\\]/.test(file.name) || /^\.{1,2}$/.test(file.name))) throw new Error('Invalid upload path');
      const result = await files.remove(data.map(file => id+'/'+file.name));
      if (result.error || !result.data?.length) throw new Error('Could not remove account uploads');
    }
  }
}

async function clearPersonalData(redis, account, secret) {
  const id = account.id;
  // Connected AI apps and personal keys stop working first.
  await (await import('./mcp/oauth.mjs')).removeConnections(redis, id);
  // Maker profile and photo.
  await redis(['DEL', `digivated:creator:profile:${id}`, `digivated:creator:logo:${id}`, `digivated:creator:role:${id}`, `digivated:creator:connected:${id}`]);
  await redis(['ZREM', 'digivated:creator:public', id]);
  // Follows, both directions.
  const following = await redis(['SMEMBERS', `digivated:creator:following:${id}`]);
  for (const other of Array.isArray(following) ? following : []) await redis(['SREM', `digivated:creator:followers:${other}`, id]);
  const followers = await redis(['SMEMBERS', `digivated:creator:followers:${id}`]);
  for (const other of Array.isArray(followers) ? followers : []) await redis(['SREM', `digivated:creator:following:${other}`, id]);
  await redis(['DEL', `digivated:creator:following:${id}`, `digivated:creator:followers:${id}`]);
  // "Notify me" sign-ups for upcoming launches.
  const watching = await redis(['SMEMBERS', launchWatchingKey(id)]);
  for (const launch of Array.isArray(watching) ? watching : []) await redis(['SREM', launchWatchersKey(launch), id]);
  await redis(['DEL', launchWatchingKey(id)]);
  // Notifications, alert settings, the weekly email and feedback points.
  await clearNotifications(redis, id);
  await redis(['DEL', quietKey(id), badgeRestKey(id), `digivated:notifications:preferences:${id}`, `digivated:weekly:request:${id}`, pointsTotalKey(id), pointsLedgerKey(id)]);
  await removeReputation(redis, id);
  await stopWeeklyEmail(redis,id,account.mailboxVerified===false?null:emailSubscriberId(account.email,secret));
  await clearReminder(redis, id);
  // Plan purchases: drop the account's link to its sales. The sale records themselves hold no
  // email or name (only an opaque account id, plan and amount) and stay for refunds and tax records.
  await redis(['DEL', accountSalesKey(id), accountPlanKey(id), `digivated:plan-seen:${id}`, `digivated:plan-check:${id}`, `digivated:stripe:checkout:${id}`]);
  // The private list that links this email address to its submissions.
  await redis(['DEL', accountIndex(account.email, secret), `${accountIndex(account.email, secret)}:legacy-scanned`]);
}

export async function deleteAccount({ redis, account, secret, deleteUser, storage, endPlans }) {
  // First of all: while a plan runs, its owner must be able to sign in and stop it.
  if (endPlans) await endPlans(account);
  if (storage) await eraseMedia(storage, account.id);
  await clearReferences(redis, account.id);
  const removedLaunches = await eraseLaunches(redis, account, secret);
  const removedDiscussions = await eraseConversations(redis, account.id);
  await eraseCreatorContent(redis, account.id);
  await clearPersonalData(redis, account, secret);
  // Last: remove the sign-in itself. Google links and sessions go with it.
  const { error } = await deleteUser(account.id);
  if (error && !/not.?found/i.test(error.message || '')) throw new Error('Your account could not be deleted. Please try again.');
  return { removedLaunches, removedDiscussions };
}
