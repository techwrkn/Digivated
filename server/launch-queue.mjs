import { resolvePlan } from './plans.mjs';
import { isPaidPlan } from '../src/lib/plans.mjs';
import { notifyLaunchScheduled, notifyProjectApproval } from './notifications.mjs';
import { timingSafeEqual } from 'node:crypto';
import { projectPublic, SAVE_EDIT, validId } from './admin-store.mjs';
import { AdminError } from './admin-auth.mjs';
import { redisClient } from './submissions.mjs';
import { syncAutoFollows } from './auto-follow.mjs';
import { readProjectSite, hasProjectBadge, badgeProblem } from './project-site.mjs';
import { finalizeLastWeek } from './launch-score.mjs';
import { sendProjectUpdate, sendBadgeEmail } from './account-mail.mjs';
import { freeLaunchTime, freeLaunchSchedule, freeLaunchApproved, launchBounds, freeLaunchAtDate, novemberBatchTime, skippedNovemberBatch } from '../src/lib/launch-calendar.mjs';
export const QUEUE='digivated:launch:free';
const LEGACY_BADGE_PAGE_BYTES = 2_000_000;
export { nextFreeLaunch, freeLaunchOptions } from '../src/lib/launch-calendar.mjs';
export { badgeSnippet, badgeSnippets } from './badge-snippets.mjs';
export async function publishQueued(redis,record,now=Date.now(),{quiet=false,env=process.env,onRevoked}={}){
 const scheduled = freeLaunchSchedule(record);
 if(record.status!=='pending'||!freeLaunchApproved(record)||!scheduled.scheduledAt||scheduled.scheduledTimestamp>now)return null;
 if (record.launch.planApprovedAt) {
  const { plan } = await resolvePlan({ account: { id: record.accountId }, redis, env, requireCurrent: true });
  record = { ...record, plan };
  if (!isPaidPlan(plan)) {
   // Preserve the listing and its date. Return it to normal badge verification.
   const launch = { ...record.launch };
   delete launch.planApprovedAt;
   const pending = { ...record, launch, revision: (record.revision || 0) + 1 };
   const saved = await redis(['EVAL', SAVE_EDIT, 4, `digivated:submission:${record.id}`, 'digivated:submissions',
    `digivated:public:submission:${record.id}`, 'digivated:public:submissions', record.revision || 0,
    JSON.stringify(pending), '', Date.parse(record.date), 'submission']);
   if (saved !== 1) throw Error('Launch changed during plan verification.');
   onRevoked?.();
   return null;
  }
 }
 const hold = record.badgeHold;
 const status = hold?.previousStatus === 'featured' ? 'featured' : 'approved';
 const updated={...record,launch:{...record.launch,...scheduled},status,publishedAt:hold?.publishedAt || new Date(now).toISOString(),revision:(record.revision||0)+1};
 delete updated.badgeHold;
 const projection=projectPublic(updated);if(!projection)return null;
 const saved=await redis(['EVAL',SAVE_EDIT,4,`digivated:submission:${record.id}`,'digivated:submissions',`digivated:public:submission:${record.id}`,'digivated:public:submissions',record.revision||0,JSON.stringify(updated),JSON.stringify(projection),Date.parse(record.date),'submission']);
 if(saved!==1)return null;
 if(!quiet){
  try { await notifyProjectApproval(redis, record, updated); } catch { /* Publication already succeeded. */ }
  // Email the owner that their launch is live (same message as an admin approval).
  try { await sendProjectUpdate(record, updated); } catch { /* Publication already succeeded. */ }
 }
 return projection;
}
export async function verifyProjectBadge(redis,account,id,readSite=readProjectSite){
 if(!validId(id))throw Error('Choose one of your saved projects.');
 const record=JSON.parse(await redis(['GET',`digivated:submission:${id}`]));
 const matchingEmail = record?.email?.trim().toLowerCase() === account.email?.trim().toLowerCase();
 const legacyOwner = record?.badgeHold && !record.accountId && account.mailboxVerified !== false && matchingEmail;
 if ((!record || (record.accountId !== account.id && !legacyOwner) || (record.badgeHold && !matchingEmail)) || record?.launch?.kind!=='free')throw Error('This project is not awaiting badge verification.');
 const ready=freeLaunchApproved(record);
 const {scheduledAt,scheduledTimestamp}=freeLaunchSchedule(record);
 if(ready&&['approved','featured'].includes(record.status)){
  return {verified:true,scheduledAt,pageUrl:projectPublic(record)?.pageUrl};
 }
 if(record.status!=='pending')throw Error('This project is not awaiting badge verification.');
 if(!scheduledAt)throw Error('This project has no valid launch date. Contact Digivated for help.');
 if(ready){
  const project=await publishQueued(redis,record,Date.now(),{onRevoked:()=>{
   throw Error('Your plan is no longer active. Refresh and verify your badge to launch.');
  }});
  return {verified:true,scheduledAt,...(project?{pageUrl:project.pageUrl}:{})};
 }
 const {html}=await readSite(record.url, record.badgeHold ? { maxBytes: LEGACY_BADGE_PAGE_BYTES } : undefined);
 if(!hasProjectBadge(html,id,record.name))throw Error(badgeProblem(html,id,record.name));
 const {updated,project}=await saveVerified(redis,record,{accountId:legacyOwner?account.id:undefined});
 return {verified:true,scheduledAt:updated.launch.scheduledAt,...(project?{pageUrl:project.pageUrl}:{})};
}
async function saveVerified(redis,record,{quiet=false,now=Date.now(),accountId}={}){
 const id=record.id;
 const updated={...record,...(accountId?{accountId}:{}),revision:(record.revision||0)+1,launch:{...record.launch,...freeLaunchSchedule(record),badgeVerifiedAt:new Date(now).toISOString()}};
 const saved=await redis(['EVAL',SAVE_EDIT,4,`digivated:submission:${id}`,'digivated:submissions',`digivated:public:submission:${id}`,'digivated:public:submissions',record.revision||0,JSON.stringify(updated),'',Date.parse(record.date),'submission']);
 if(saved!==1)throw Error('The project changed. Refresh Your Projects and try again.');
 const project=await publishQueued(redis,updated,now,{quiet});
 if(!project&&!quiet&&!updated.launch.instant){try{await notifyLaunchScheduled(redis,updated);}catch{/* Verification already succeeded. */}}
 return {updated,project};
}

// Automatic: makers often add the badge and never come back to press "Check my
// website". Check every waiting free launch for them, and remind the ones whose
// badge is still missing (once a day after saving, once more before launch day).
const DAY=86_400_000;
const awaitingBadge=record=>record&&record.status==='pending'&&record.launch?.kind==='free'&&!freeLaunchApproved(record)&&record.consent===true&&record.accountId&&Number.isFinite(Date.parse(record.launch.scheduledAt));
// One audited record at a time. A revision check makes the hold reversible and
// keeps a concurrent owner edit or verification from being overwritten.
export async function holdLegacyProjectForBadge(redis, { id, revision, readSite = readProjectSite, now = Date.now() }) {
  if (!validId(id) || !Number.isSafeInteger(revision) || revision < 0) throw new AdminError(400, 'Invalid project or revision.');
  const key = `digivated:submission:${id}`;
  const previous = JSON.parse(await redis(['GET', key]));
  if (!previous || !projectPublic(previous)) throw new AdminError(409, 'This project is no longer public.');
  if ((previous.revision || 0) !== revision) throw new AdminError(409, 'This project changed since the badge audit.');
  const publishedAt = Date.parse(previous.publishedAt || previous.date);
  if (!Number.isFinite(publishedAt) || previous.name.toLowerCase().replace(/[^a-z]/g, '') === 'kinetixseo' ||
      ['starter', 'member'].includes(previous.plan) || previous.promotion ||
      publishedAt >= Date.parse('2026-11-23T14:00:00Z')) {
    throw new AdminError(409, 'This project is outside the legacy badge cleanup.');
  }
  let html;
  try { ({ html } = await readSite(previous.url, { maxBytes: LEGACY_BADGE_PAGE_BYTES })); }
  catch { return { status: 'inconclusive' }; }
  if (hasProjectBadge(html, id, previous.name)) return { status: 'badge-found' };

  const monday = new Date(launchBounds('current', now).start).toISOString().slice(0, 10);
  const scheduledAt = freeLaunchAtDate(monday);
  const record = {
    ...previous, status: 'pending', revision: revision + 1,
    badgeHold: { previousStatus: previous.status, publishedAt: previous.publishedAt || previous.date, heldAt: new Date(now).toISOString() },
    launch: { kind: 'free', version: 1, scheduledAt, scheduledTimestamp: Date.parse(scheduledAt) },
  };
  const saved = await redis(['EVAL', SAVE_EDIT, 4, key, 'digivated:submissions',
    `digivated:public:submission:${id}`, 'digivated:public:submissions', revision, JSON.stringify(record), '', Date.parse(record.date), 'submission']);
  if (saved !== 1) throw new AdminError(409, 'This project changed during the badge check.');
  return { status: 'held', previous, record };
}

export async function restoreLegacyBadgeHold(redis, { id, revision }) {
  if (!validId(id) || !Number.isSafeInteger(revision) || revision < 0) throw new AdminError(400, 'Invalid project or revision.');
  const key = `digivated:submission:${id}`;
  const previous = JSON.parse(await redis(['GET', key]));
  const hold = previous?.badgeHold;
  if (previous?.status !== 'pending' || !hold || !['approved', 'featured'].includes(hold.previousStatus) ||
      !Number.isFinite(Date.parse(hold.publishedAt))) throw new AdminError(409, 'This project is not paused for a legacy badge.');
  if ((previous.revision || 0) !== revision) throw new AdminError(409, 'This project changed since the restore audit.');
  const restored = { ...previous, status: hold.previousStatus, publishedAt: hold.publishedAt, revision: revision + 1 };
  delete restored.badgeHold;
  // Keep genuine badge evidence if the maker verified while the listing was paused.
  if (!restored.launch?.badgeVerifiedAt) delete restored.launch;
  const projection = projectPublic(restored);
  if (!projection) throw new AdminError(409, 'This listing is no longer eligible to publish.');
  const saved = await redis(['EVAL', SAVE_EDIT, 4, key, 'digivated:submissions',
    `digivated:public:submission:${id}`, 'digivated:public:submissions', revision, JSON.stringify(restored), JSON.stringify(projection), Date.parse(restored.date), 'submission']);
  if (saved === -2) throw new AdminError(409, 'This maker is already at the limit for their plan.');
  if (saved !== 1) throw new AdminError(409, 'This project changed during restoration.');
  return { status: 'restored', pageUrl: projection.pageUrl };
}

export async function checkOwnerProjectBadge(redis, id, readSite = readProjectSite) {
  if (!validId(id)) throw new AdminError(400, 'Choose a project.');
  const record = JSON.parse(await redis(['GET', `digivated:submission:${id}`]));
  if (!awaitingBadge(record)) throw new AdminError(409, 'This project is no longer waiting for a badge. Reopen it for the latest status.');
  let html;
  try { ({ html } = await readSite(record.url, record.badgeHold ? { maxBytes: LEGACY_BADGE_PAGE_BYTES } : undefined)); }
  catch { throw new AdminError(422, 'The project website could not be checked. Confirm the URL and try again.'); }
  if (!hasProjectBadge(html, id, record.name)) return { verified: false, message: badgeProblem(html, id, record.name) };
  const { updated, project } = await saveVerified(redis, record, { quiet: true });
  return { verified: true, scheduledAt: updated.launch.scheduledAt, published: Boolean(project) };
}
export async function remindOwnerProjectBadge(redis, id, { readSite = readProjectSite, mail = sendBadgeEmail } = {}) {
  if (!validId(id)) throw new AdminError(400, 'Choose a project.');
  const key = `digivated:submission:${id}`;
  const reminderKey = `digivated:badge-mail:${id}:owner-reminder`;
  const record = JSON.parse(await redis(['GET', key]) || 'null');
  if (!awaitingBadge(record) || !record.email) throw new AdminError(409, 'This project is no longer eligible for a badge reminder.');
  if (await redis(['SET', reminderKey, 'pending', 'NX', 'EX', 120]) !== 'OK') {
    throw new AdminError(409, 'A reminder was already sent recently or is being sent now.');
  }
  let sent = false;
  try {
    let html;
    try { ({ html } = await readSite(record.url, record.badgeHold ? { maxBytes: LEGACY_BADGE_PAGE_BYTES } : undefined)); }
    catch { throw new AdminError(422, 'Could not check the website. Try again when it is reachable.'); }
    if (hasProjectBadge(html, id, record.name)) throw new AdminError(409, 'The badge is already on the website. Use Check badge to verify it.');
    const current = JSON.parse(await redis(['GET', key]) || 'null');
    if (!awaitingBadge(current) || current.revision !== record.revision || current.url !== record.url ||
        current.email !== record.email || current.accountId !== record.accountId) {
      throw new AdminError(409, 'This project changed. Refresh the list and try again.');
    }
    if (await mail(current, 'owner-reminder') !== 'sent') {
      throw new AdminError(503, 'The reminder could not be sent. Check the verified mailbox and Resend configuration.');
    }
    sent = true;
    await redis(['SET', reminderKey, String(Date.now()), 'EX', 7 * 86400]);
    return { sent: true };
  } finally {
    if (!sent) await redis(['DEL', reminderKey]);
  }
}
export function reminderStage(record,now){
 const launch=freeLaunchTime(record),saved=Date.parse(record.date);
 if(launch>now&&launch-now<=3*DAY)return 'last-call';
 if(Number.isFinite(saved)&&now-saved>=DAY&&launch>now)return 'nudge';
 return null;
}
// Repair submissions written before verified submissions were indexed atomically.
const repairVerifiedQueue = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local record = cjson.decode(raw)
local launch = record.launch
if record.status ~= 'pending' or type(launch) ~= 'table' or launch.kind ~= 'free'
 or (type(launch.badgeVerifiedAt) ~= 'string' and type(launch.ownerApprovedAt) ~= 'string' and type(launch.planApprovedAt) ~= 'string') or type(launch.scheduledTimestamp) ~= 'number' then return 0 end
return redis.call('ZADD', KEYS[2], 'NX', launch.scheduledTimestamp, record.id)
`;
export async function checkPendingBadges(redis,{now=Date.now(),readSite=readProjectSite,mail=sendBadgeEmail,maxChecks=40,budgetMs=75_000,silent=false}={}){
 const ids=await redis(['ZRANGEBYSCORE','digivated:submissions',now-60*DAY,'+inf']);
 const result={waiting:0,verified:0,reminded:0,errors:0,queued:[],missing:[]};
 const seen=silent?new Set(await redis(['SMEMBERS','digivated:badge-scan:silent'])||[]):null;
 const waiting=[];
 for(const id of ids||[]){
  if(!validId(id))continue;
  let record;try{record=JSON.parse(await redis(['GET',`digivated:submission:${id}`]));}catch{continue;}
  if(record?.status==='pending'&&freeLaunchApproved(record)&&Number.isFinite(record.launch.scheduledTimestamp)){
   await redis(['EVAL',repairVerifiedQueue,2,`digivated:submission:${id}`,QUEUE]);
   continue;
  }
  if(!awaitingBadge(record)||seen?.has(record.id))continue;
  waiting.push(record);
 }
 result.waiting=waiting.length;
 // Upcoming launches first (soonest first), then any whose date already passed.
 waiting.sort((a,b)=>{const x=freeLaunchTime(a),y=freeLaunchTime(b);return (x<now)-(y<now)||x-y;});
 // People who have not received the finish note go first, so a full queue
 // still reaches everyone instead of rechecking the same launches.
 const unsent=[],already=[];
 for(const record of waiting){
  if(await redis(['EXISTS',`digivated:badge-mail:${record.id}:finish`])===1)already.push(record);
  else unsent.push(record);
 }
 // Give new submissions a turn ahead of older unreachable sites.
 const due = record => !record.badgeHold && now-Date.parse(record.date) >= 3*60_000 && now-Date.parse(record.date) < 3600_000;
 unsent.sort((a,b)=>Number(due(b))-Number(due(a)));
 // Sites are checked eight at a time, within the route's time limit.
 const started=Date.now(),queue=[...unsent,...already].slice(0,maxChecks);
 const one=async record=>{
  try{
   let found=false;
   try{const {html}=await readSite(record.url, record.badgeHold ? { maxBytes: LEGACY_BADGE_PAGE_BYTES } : undefined);found=hasProjectBadge(html,record.id,record.name); }catch{
    // An unavailable site is not evidence of a missing badge.
    if (!silent) return;
   }
   if(found){
    const {updated,project}=await saveVerified(redis,record,{quiet:silent,now});
    result.verified++;
    if(silent){result.queued.push(updated.name||record.id);await redis(['SADD','digivated:badge-scan:silent',record.id]);await redis(['EXPIRE','digivated:badge-scan:silent',6*3600]);return;}
    if(project || updated.launch.instant)return; // Never send a scheduled date for instant launches.
    if(await redis(['SET',`digivated:badge-mail:${record.id}:verified`,'1','NX','EX',90*86400])==='OK'){
     const sent=await mail(updated,'verified');if(sent!=='sent')await redis(['DEL',`digivated:badge-mail:${record.id}:verified`]);
    }
    return;
   }
   if(silent){result.missing.push(record.name||record.id);await redis(['SADD','digivated:badge-scan:silent',record.id]);await redis(['EXPIRE','digivated:badge-scan:silent',6*3600]);return;}
   if (record.badgeHold) return; // A paused legacy listing gets the one hold email.
   const ownerReminder = await redis(['GET', `digivated:badge-mail:${record.id}:owner-reminder`]);
   if (ownerReminder === 'pending' || (ownerReminder && now - Number(ownerReminder) < DAY)) return;
   const age = now - Date.parse(record.date);
   if (!Number.isFinite(age) || age < 3*60_000) return;
   // The site check can take seconds. Do not email a changed or deleted listing.
   const current = JSON.parse(await redis(['GET', 'digivated:submission:'+record.id]) || 'null');
   if (!awaitingBadge(current) || current.badgeHold || current.revision !== record.revision ||
       current.accountId !== record.accountId || current.email !== record.email || current.url !== record.url) return;
   // One finish note per project. The day-after and last-call notes wait until
   // the next day, so an early run does not send two emails the same morning.
   const finishKey=`digivated:badge-mail:${record.id}:finish`;
   // An address the provider refuses is left alone until its project is edited.
   const refused=`refused:${current.revision||0}`;
   const rest=()=>redis(['SET',finishKey,refused,'EX',90*86400]);
   // A short lease permits retry after a worker crash. Resend also deduplicates
   // by project and stage if it accepted a request before the worker timed out.
   if(await redis(['SET',finishKey,String(now),'NX','EX',240])==='OK'){
    try {
     const sent=await mail(current,'finish');
     if(sent==='sent'){
      await redis(['SET',finishKey,String(now),'EX',90*86400]);
      result.reminded++;
     } else if(sent==='refused')await rest();
     else {
      result.errors++;
      await redis(['DEL',finishKey]);
     }
    } catch(error) {
     await redis(['DEL',finishKey]);
     throw error;
    }
    return;
   }
   const finished=await redis(['GET',finishKey]);
   if(String(finished).startsWith('refused:')){if(finished!==refused)await redis(['DEL',finishKey]);return;}
   const finishAt=Number(finished);
   if(finishAt>1e11&&now-finishAt<20*60*60*1000)return;
   const stage=reminderStage(record,now);
   if(!stage)return;
   // A last call also covers the first nudge, so nobody gets both in a row.
   const key=`digivated:badge-mail:${record.id}:${stage}`;
   if(await redis(['SET',key,'1','NX','EX',90*86400])!=='OK')return;
   if(stage==='nudge'&&await redis(['EXISTS',`digivated:badge-mail:${record.id}:last-call`])===1)return;
   const sent=await mail(record,stage);
   if(sent==='sent'){result.reminded++;if(stage==='last-call')await redis(['SET',`digivated:badge-mail:${record.id}:nudge`,'1','EX',90*86400]);}
   else{await redis(['DEL',key]);if(sent==='refused')await rest();}
  }catch{result.errors++;}
 };
 for(let i=0;i<queue.length&&Date.now()-started<budgetMs;i+=8)await Promise.all(queue.slice(i,i+8).map(one));
 return result;
}
const bearerMatches=(authorization,secret)=>{
 if(!secret)return false;
 const expected=Buffer.from(`Bearer ${secret}`),actual=Buffer.from(authorization||'');
 return actual.length===expected.length&&timingSafeEqual(actual,expected);
};
export function makeBadgeCheckHandler(deps={}){
 return async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
  const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value));};
  const env=deps.env||process.env;
  const silent=new URL(req.url||'/api/badge-check','https://digivated.invalid').searchParams.get('silent')==='1';
  const cronOk=bearerMatches(req.headers.authorization,env.CRON_SECRET);
  if(req.method!=='GET'||!cronOk)return send(401,{error:'Unauthorized.'});
  try{
   const result=await checkPendingBadges(deps.redis||redisClient(env),{now:(deps.now||Date.now)(),...(deps.readSite?{readSite:deps.readSite}:{}),...(deps.mail?{mail:deps.mail}:{}),...(silent?{silent:true,maxChecks:80,budgetMs:100_000,mail:async()=>'skipped'}:{})});
   console.info('Badge check run',{waiting:result.waiting,verified:result.verified,reminded:result.reminded,errors:result.errors,silent});
   // Reconcile the Techwrk follow after the badge work.
   if(!deps.redis)await syncAutoFollows(env,redisClient(env)).then(r=>r.followed&&console.info('Auto-follow',r)).catch(()=>{});
   return send(200,result);
  }catch{return send(503,{error:'Badge check could not finish. Nothing was changed.'});}
 };
}
export function makeLaunchQueueHandler(deps={}){
 return async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
  const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value));};
  const env=deps.env||process.env,expected=Buffer.from(`Bearer ${env.CRON_SECRET||''}`),actual=Buffer.from(req.headers.authorization||'');
  if(req.method!=='GET'||!env.CRON_SECRET||actual.length!==expected.length||!timingSafeEqual(actual,expected))return send(401,{error:'Unauthorized.'});
  try{
   const redis=deps.redis||redisClient(env),now=(deps.now||Date.now)();
   const due = await redis(['ZRANGEBYSCORE', QUEUE, '-inf', now, 'LIMIT', 0, 200]);
   // Until the old score becomes due, also pick up the rescheduled November batch.
   const moved = now >= novemberBatchTime && now < skippedNovemberBatch
     ? await redis(['ZRANGEBYSCORE', QUEUE, skippedNovemberBatch, skippedNovemberBatch])
     : [];
   const ids = [...new Set([...due, ...moved])];
   let published = 0;
   let failed = 0;
   for (const id of ids) {
    try {
     const record = JSON.parse(await redis(['GET', `digivated:submission:${id}`]));
     if (!record || record.status !== 'pending' || record.launch?.kind !== 'free') {
      await redis(['ZREM', QUEUE, id]);
      continue;
     }
     if (freeLaunchTime(record) > now) continue;
     let revoked = false;
     if (await publishQueued(redis, record, now, { env, onRevoked: () => { revoked = true; } })) published++;
     else if (!revoked) failed++;
    } catch {
     failed++;
    }
   }
   // Monday is also when last week's podium is frozen (also done lazily on first read).
   // Keep the previous podium checks. Extra runs only retry due publications.
   const tick = new Date(now);
   if (tick.getUTCMinutes() === 0 && [13, 14, 15].includes(tick.getUTCHours())) {
    try { await finalizeLastWeek(redis, now); } catch { /* Retried on the next read. */ }
   }
   const result = {checked: ids.length, published, failed};
   console.info('Launch queue run', result);
   return send(failed ? 503 : 200, result);
  }catch{return send(503,{error:'Launch queue could not finish. Pending projects are preserved.'});}
 };
}
