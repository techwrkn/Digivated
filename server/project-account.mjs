import { SIGN_IN_OPTIONS, providerPhoto } from '../src/lib/sign-in-options.mjs';
import { freeLaunchSchedule } from '../src/lib/launch-calendar.mjs';
import { handleSignup } from './signup-code.mjs';
import { badgeSnippet } from './launch-queue.mjs';
import { AdminError } from './admin-auth.mjs';
import { projectPublic } from './admin-store.mjs';
import { allowsListingEdit, canEditScheduledDescription, editOwnedListing, editScheduledDescription } from './listing-edit.mjs';
import { createHmac } from 'node:crypto';
import { claimGuestMaker, guestLinkKey } from './guest-makers.mjs';
import { createClient } from '@supabase/supabase-js';
import { isSample, memberConfig } from './member-community.mjs';
import { redisClient } from './submissions.mjs';
import { moveGuestListings, v2db, v2dbConfig } from './v2-store.mjs';
import { noteReminderActivity, remindersAvailable } from './return-reminders.mjs';

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const accountIndex = (email, secret) => `digivated:account:submissions:${createHmac('sha256', secret).update(email.trim().toLowerCase()).digest('hex')}`;

// Older guest submissions predate the email index. Scan them once for each
// verified mailbox; never overwrite an existing accountId or grant edit rights.
async function indexLegacySubmissions(redis, account, key) {
  if(await redis(['GET',`${key}:legacy-scanned`])==='1')return;
  const entries=await redis(['ZREVRANGE','digivated:submissions',0,9999,'WITHSCORES']);
  if(!Array.isArray(entries)||entries.length===20000)throw new Error('Legacy submission index is too large for an account request.');
  for(let offset=0;offset<entries.length;offset+=40){
    const page=entries.slice(offset,offset+40);
    const ids=page.filter((_,index)=>index%2===0);
    const records=await redis(['MGET',...ids.map(id=>`digivated:submission:${id}`)]);
    if(!Array.isArray(records))throw new Error('Could not load legacy submissions.');
    const matches=[];
    for(let i=0;i<ids.length;i++){
      let row;try{row=JSON.parse(records[i]);}catch{continue;}
      if(row?.email?.trim().toLowerCase()===account.email&&(!row.accountId||row.accountId===account.id))matches.push(page[i*2+1],ids[i]);
    }
    if(matches.length)await redis(['ZADD',key,...matches]);
  }
  await redis(['SET',`${key}:legacy-scanned`,'1']);
}

// Keep notifications and Your Projects on the same ownership rules.
export async function ownedSubmissions(redis, account, secret) {
  const key = accountIndex(account.email, secret);
  if (account.mailboxVerified !== false) await indexLegacySubmissions(redis, account, key);
  const ids = await redis(['ZREVRANGE', key, 0, 99]);
  const rows = ids.length ? await redis(['MGET', ...ids.map(id => `digivated:submission:${id}`)]) : [];
  const owned = rows.flatMap(raw => {
    let row;
    try { row = JSON.parse(raw); } catch { return []; }
    if (row?.email?.trim().toLowerCase() !== account.email) return [];
    return row.accountId === account.id || (account.mailboxVerified !== false && !row.accountId) ? [row] : [];
  });
  // Guest launches from this verified mailbox show this account as their maker (profile card and Follow).
  // This only records who made it; it never sets accountId or changes who can edit the launch.
  if (account.mailboxVerified !== false && UUID.test(account.id || '')) {
    await Promise.all(owned.filter(row => !row.accountId && row.id).map(row =>
      redis(['SET', makerLinkKey(row.id), account.id, 'NX']).catch(() => null)));
    // Take over the automatic profile made for these launches, followers included.
    for (const row of owned.filter(item => item.id)) {
      const guest = await redis(['GET', guestLinkKey(row.id)]).catch(() => null);
      if (!guest) continue;
      await claimGuestMaker(redis, String(guest), account.id).catch(() => false);
      // Their imported Floor listings follow the profile to the account.
      try {
        const profile = JSON.parse(await redis(['GET', `digivated:creator:profile:${guest}`]) || 'null');
        if (profile?.mergedInto === account.id && v2dbConfig()) await moveGuestListings(v2db(), String(guest), account.id);
      } catch { /* The Floor can pick this up on the next visit. */ }
    }
  }
  return owned;
}
export const makerLinkKey = id => `digivated:submission:maker:${id}`;

const SIGN_IN_IDS = new Set(SIGN_IN_OPTIONS.map(option => option.id));

export async function verifiedAccount(req, env, fetcher = fetch) {
  const cfg = memberConfig(env);
  if (!cfg) return null;
  const token = req.headers.authorization;
  if (typeof token !== 'string' || !/^Bearer [\w.-]{20,8192}$/.test(token)) return null;
  // Password accounts can submit their own work immediately. An emailed link
  // is still required before claiming older guest submissions by address.
  let claims;
  try { claims=JSON.parse(Buffer.from(token.slice(7).split('.')[1],'base64url').toString('utf8')); }
  catch { return null; }
  if(!Array.isArray(claims.amr)||!claims.amr.some(entry=>['magiclink','otp','password','oauth'].includes(entry?.method)))return null;
  const response = await fetcher(`${cfg.url}/auth/v1/user`, {headers:{apikey:cfg.key,Authorization:token},redirect:'error',signal:AbortSignal.timeout(8000)});
  if (!response.ok) return null;
  const user = await response.json();
  if (!UUID.test(user.id) || claims.sub!==user.id || !user.email_confirmed_at || user.is_anonymous || typeof user.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email) || claims.email?.toLowerCase()!==user.email.toLowerCase()) return null;
  // Google, GitHub and the others confirm ownership of the address they sign in, like an emailed link.
  // Which one was used is not in the token, so one verified identity with this exact address is enough.
  const providerVerified=claims.amr.some(entry=>entry?.method==='oauth')&&Array.isArray(user.identities)&&user.identities.some(identity=>SIGN_IN_IDS.has(identity?.provider)&&identity?.identity_data?.email_verified===true&&String(identity.identity_data.email||'').toLowerCase()===user.email.toLowerCase());
  if(claims.amr.every(entry=>entry?.method==='oauth')&&!providerVerified)return null;
  const mailboxVerified=providerVerified||claims.amr.some(entry=>['magiclink','otp'].includes(entry?.method));
  // The name the person gave their sign-in provider, used as a
  // starting display name. Never derived from the email address, which stays private.
  const metadata=user.user_metadata&&typeof user.user_metadata==='object'?user.user_metadata:{};
  const photoUrl=providerPhoto(metadata);
  const providerName=String(metadata.full_name||metadata.name||'').replace(/[\u0000-\u001f\u007f]/g,'').replace(/\s+/g,' ').trim().slice(0,40);
  return {id:user.id,...(user.created_at ? {createdAt:user.created_at} : {}),email:user.email.trim().toLowerCase(),...(providerName.length>=2&&!providerName.includes('@')?{displayName:providerName}:{}),...(photoUrl?{photoUrl}:{}),...(mailboxVerified?{}:{mailboxVerified:false}),...(isSample(user)?{sample:true}:{})};
}

const confirmName = value => String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

// Owner deletion takes the project off the site (public copy, public index and free-launch
// queue) and out of the owner's account list. The record itself is kept as archived with
// ownerDeletedAt, so it frees a plan slot, admins can still see it, and nothing is lost by
// mistake. The revision check makes it safe against a concurrent edit or badge check.
export const DELETE_OWNED_PROJECT = `
local raw=redis.call('GET',KEYS[1]); if not raw then redis.call('ZREM',KEYS[5],ARGV[3]); return 0 end
if (cjson.decode(raw).revision or 0)~=tonumber(ARGV[1]) then return -1 end
redis.call('SET',KEYS[1],ARGV[2])
redis.call('DEL',KEYS[2]); redis.call('ZREM',KEYS[3],ARGV[3]); redis.call('ZREM',KEYS[4],ARGV[3]); redis.call('ZREM',KEYS[5],ARGV[3])
return 1`;

export async function deleteOwnedProject(redis, account, row, secret) {
  const revision = Number.isInteger(row.revision) ? row.revision : 0;
  const now = new Date().toISOString();
  // Built here, not in Lua, so the record's JSON shape is kept exactly.
  const record = { ...row, status: 'archived', pagePublished: false, revision: revision + 1, reviewedAt: now, ownerDeletedAt: now };
  return Number(await redis(['EVAL', DELETE_OWNED_PROJECT, 5,
    `digivated:submission:${row.id}`, `digivated:public:submission:${row.id}`, 'digivated:public:submissions', 'digivated:launch:free', accountIndex(account.email, secret),
    revision, JSON.stringify(record), row.id]));
}

export function makeProjectAccountHandler(deps={}) {
  return async (req,res) => {
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Vercel-CDN-Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Vary','Authorization');
    const send=(status,body)=>{res.statusCode=status;res.end(JSON.stringify(body));};
    try {
      const env=deps.env||process.env;
      const url=new URL(req.url,'https://digivated.invalid');
      if(url.pathname!=='/api/project-account')return send(404,{error:'Not found.'});
      const cfg=memberConfig(env);
      if(req.method==='POST'&&url.searchParams.get('action')==='signup'){
        if(!cfg||!env.COMMUNITY_SUPABASE_SECRET_KEY||!env.SUBMISSIONS_REDIS_REST_TOKEN)return send(503,{error:'Accounts are temporarily unavailable.'});
        if(req.headers.origin!=='https://digivated.com'||req.headers['sec-fetch-site']==='cross-site'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(403,{error:'Open the signup page on Digivated.'});
        let body;
        try { body=typeof req.body==='string'?JSON.parse(req.body):req.body; }
        catch { return send(400,{error:'Invalid signup request.'}); }
        const ip=req.headers['x-real-ip'];
        if(!ip || (env.VERCEL!=='1'&&!deps.redis))return send(503,{error:'Signup is temporarily unavailable.'});
        const redis=deps.redis||redisClient(env);
        const createUser = input => {
          const client=deps.adminClient||createClient(cfg.url,env.COMMUNITY_SUPABASE_SECRET_KEY,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}});
          return client.auth.admin.createUser(input);
        };
        return await handleSignup({body,ip,env,redis,createUser,fetcher:deps.fetcher||fetch,send});
      }
      if(req.method==='POST'&&url.searchParams.get('action')==='delete-account'){
        // Self-service deletion: same-site only, a verified session, and the word DELETE typed to confirm.
        if(!cfg||!env.COMMUNITY_SUPABASE_SECRET_KEY||!env.SUBMISSIONS_REDIS_REST_TOKEN)return send(503,{error:'Account deletion is temporarily unavailable. Please try again later.'});
        if(req.headers.origin!=='https://digivated.com'||req.headers['sec-fetch-site']==='cross-site'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(403,{error:'Open your account settings on Digivated to delete your account.'});
        let body;
        try { body=typeof req.body==='string'?JSON.parse(req.body):req.body; }
        catch { return send(400,{error:'Invalid request.'}); }
        if(body?.confirm!=='DELETE')return send(400,{error:'Type DELETE to confirm.'});
        const account=await (deps.verifyAccount||verifiedAccount)(req,env,deps.fetcher||fetch);
        if(!account)return send(401,{error:'Sign in again, then delete your account.'});
        const redis=deps.redis||redisClient(env);
        const admin=deps.adminClient||createClient(cfg.url,env.COMMUNITY_SUPABASE_SECRET_KEY,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}});
        const { deleteAccount }=deps.deleteAccount?{deleteAccount:deps.deleteAccount}:await import('./account-deletion.mjs');
        const { endPlans }=deps.endPlans?{endPlans:deps.endPlans}:await import('./v2-plans.mjs');
        try {
          const result=await deleteAccount({redis,account,storage:admin.storage,secret:env.SUBMISSIONS_REDIS_REST_TOKEN,deleteUser:id=>admin.auth.admin.deleteUser(id),endPlans:user=>endPlans(user,{env})});
          return send(200,{deleted:true,...result});
        } catch(error) {
          return send(503,{error:error?.message?.startsWith('One of your launches')||error?.message?.startsWith('Your account could not')?error.message:'Your account could not be deleted. Please try again.'});
        }
      }
      if(req.method==='POST'&&url.searchParams.get('action')==='delete-project'){
        // Owner removes one project: same-site only, a verified session, and the project's name typed to confirm.
        if(!cfg||!env.SUBMISSIONS_REDIS_REST_TOKEN)return send(503,{error:'Deleting projects is temporarily unavailable. Please try again later.'});
        if(req.headers.origin!=='https://digivated.com'||req.headers['sec-fetch-site']==='cross-site'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(403,{error:'Open Your projects on Digivated to delete a project.'});
        let body;
        try { body=typeof req.body==='string'?JSON.parse(req.body):req.body; }
        catch { return send(400,{error:'Invalid request.'}); }
        const id=typeof body?.id==='string'?body.id:'';
        if(!/^[a-z0-9_-]{1,100}$/i.test(id))return send(400,{error:'Choose a project to delete.'});
        const account=await (deps.verifyAccount||verifiedAccount)(req,env,deps.fetcher||fetch);
        if(!account)return send(401,{error:'Sign in again, then delete your project.'});
        const redis=deps.redis||redisClient(env);
        const row=(await ownedSubmissions(redis,account,env.SUBMISSIONS_REDIS_REST_TOKEN)).find(item=>item.id===id);
        if(!row)return send(404,{error:'That project is not in your account.'});
        if(confirmName(body.confirm)!==confirmName(row.name))return send(400,{error:'Type the project name exactly to confirm.'});
        const result=await deleteOwnedProject(redis,account,row,env.SUBMISSIONS_REDIS_REST_TOKEN);
        if(result===-1)return send(409,{error:'This project changed while deleting. Reload the page and try again.'});
        return send(200,{deleted:true,id});
      }
      if(req.method==='POST'&&['edit-listing','edit-scheduled-description'].includes(url.searchParams.get('action'))){
        if(!env.SUBMISSIONS_REDIS_REST_TOKEN)return send(503,{error:'Editing is temporarily unavailable. Please try again later.'});
        if(!allowsListingEdit(req,env))return send(403,{error:'Open your launch on Digivated to edit it.'});
        let body;
        try {
          if(typeof req.body==='string'&&req.body.length>2_500_000)return send(413,{error:'That upload is too large.'});
          body=typeof req.body==='string'?JSON.parse(req.body):req.body;
        } catch { return send(400,{error:'Invalid request.'}); }
        const id=typeof body?.id==='string'?body.id:'';
        if(!/^[a-z0-9][a-z0-9-]{0,99}$/.test(id))return send(400,{error:'Choose a project to edit.'});
        const account=await (deps.verifyAccount||verifiedAccount)(req,env,deps.fetcher||fetch);
        if(!account)return send(401,{error:'Sign in again, then edit your launch.'});
        const redis=deps.redis||redisClient(env);
        const row=(await ownedSubmissions(redis,account,env.SUBMISSIONS_REDIS_REST_TOKEN)).find(item=>item.id===id);
        if(!row)return send(404,{error:'That project is not in your account.'});
        if(url.searchParams.get('action')==='edit-scheduled-description'){
          try {return send(200,{ok:true,description:await editScheduledDescription(redis,row,account.id,body.description)});}
          catch(error){return send(error instanceof AdminError?error.status:503,{error:error instanceof AdminError?error.message:'Could not save the description. Try again.'});}
        }
        const patch={};
        if(typeof body.description==='string')patch.description=body.description;
        if(Array.isArray(body.gallery))patch.gallery=body.gallery;
        if(typeof body.category==='string')patch.category=body.category;
        if(typeof body.pricing==='string')patch.pricing=body.pricing;
        if(typeof body.socialUrl==='string')patch.socialUrl=body.socialUrl;
        if(typeof body.logo==='string')patch.logo=body.logo;
        if(!Object.keys(patch).length)return send(400,{error:'Nothing to update.'});
        try {
          const saved=await editOwnedListing(redis,row,patch);
          return send(200,{ok:true,description:saved.description,category:saved.category,pricing:saved.pricing||'',socialUrl:saved.socialUrl||'',revision:saved.revision});
        } catch(error) {
          if(error instanceof AdminError)return send(error.status,{error:error.message});
          return send(503,{error:'Could not save those changes. Try again.'});
        }
      }
      if(req.method!=='GET'){res.setHeader('Allow','GET, POST');return send(405,{error:'Method not allowed.'});}
      if(url.searchParams.get('action')==='config')return send(200,{ready:!!cfg,...(cfg?{url:cfg.url,key:cfg.key,...(env.COMMUNITY_GOOGLE_ENABLED==='true'?{google:true}:{}),...(env.SIGN_IN_X_ENABLED==='true'?{x:true}:{})}:{})});
      const accountStatus=url.searchParams.get('action')==='me';
      if([...url.searchParams.keys()].some(key=>key!=='route'&&!(accountStatus&&key==='action')))return send(400,{error:'Invalid request.'});
      if(!cfg)return send(503,{error:'Accounts are temporarily unavailable.'});
      const account=await (deps.verifyAccount||verifiedAccount)(req,env,deps.fetcher||fetch);
      if(!account)return send(401,{error:'Sign in to see your submissions.'});
      if(accountStatus) {
        if (remindersAvailable(env)) {
          try {
            const redis = deps.redis || redisClient(env, (input, init) => (deps.fetcher || fetch)(input, {
              ...init, signal: AbortSignal.timeout(450),
            }));
            await noteReminderActivity(redis, account);
          } catch { /* A reminder update never blocks signing in. */ }
        }
        return send(200,{email:account.email});
      }
      if(!env.SUBMISSIONS_REDIS_REST_TOKEN)return send(503,{error:'Your submissions could not be loaded. Try again shortly.'});
      const redis=deps.redis||redisClient(env);
      const rows = await ownedSubmissions(redis, account, env.SUBMISSIONS_REDIS_REST_TOKEN);
      const submissions = rows.map(row=>({id:row.id,name:row.name,url:row.url,date:row.date,status:row.status,...(row.submitterRole==='hunter'?{shared:true}:{}),...(canEditScheduledDescription(row,account.id)?{scheduledDescription:row.description||''}:{}),...(projectPublic(row)?{pageUrl:projectPublic(row).pageUrl,image:projectPublic(row).image,listing:{description:row.description||'',category:row.category||'',pricing:row.pricing||'',socialUrl:row.socialUrl||''}}:{}),...(row.launch?.kind==='free'&&(row.accountId===account.id||row.badgeHold&&!row.accountId&&account.mailboxVerified!==false)?{launch:{...row.launch,...freeLaunchSchedule(row),badge:badgeSnippet(row.id)}}:{}),...(row.badgeHold&&row.status==='pending'?{awaitingBadgeRestore:true}:{}),feedback:row.reviewFeedback||'',reviewedAt:row.reviewedAt||null,...(row.accountId===account.id && row.status==='pending' && row.promotion?.included==='instant-launch' && !row.promotion.verified ? { awaitingInstantPayment:true } : {})}));
      return send(200,{email:account.email,submissions,mailboxVerified:account.mailboxVerified!==false});
    } catch {return send(503,{error:'Your submissions could not be loaded. Try again shortly.'});}
  };
}
