import { freeLaunchAtDate } from '../src/lib/launch-calendar.mjs';
import { defaultNotificationPreferences, notificationPreferencesKey, notifyProjectApproval, notifyLaunchScheduled } from './notifications.mjs';
import { sendProjectUpdate } from './account-mail.mjs';
import { badgeSnippet, nextFreeLaunch, freeLaunchOptions, publishQueued, verifyProjectBadge } from './launch-queue.mjs';
import { readProjectSite, siteDetails, siteExtras, readPublicImage, hasProjectBadge } from './project-site.mjs';
import { guessCategory } from '../src/lib/project-taxonomy.mjs';
// Isolated from purchase handlers, sessions, rate-limit rules, and environment names.
// founding-access imports redisClient from this module. The membership helpers are
// used only inside request handlers, after both modules have finished loading.
import { randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
// Badge-first launches: the project ID is reserved (and signed for this account)
// before saving, so the real badge can be installed and verified in one step.
const reserveToken=(secret,accountId,id)=>createHmac('sha256',secret).update(`badge-reserve:${accountId}:${id}`).digest('hex');
const sameToken=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
import { projectPricingOptions } from '../src/lib/project-pricing.mjs';
import { acceptedProjectCategories, safeUrl } from '../src/data/community.mjs';
import { resolvePlan, plansUsage } from './plans.mjs';
import { stripeOffers } from './stripe-billing.mjs';
import { planOf, isPaidPlan } from '../src/lib/plans.mjs';
import { accountIndex, verifiedAccount } from './project-account.mjs';
import { projectPublic, SAVE_EDIT, validId } from './admin-store.mjs';

export class SubmissionError extends Error { constructor(status,message) { super(message); this.status=status; } }
export function validateSubmission(body) {
  const fail = message => {throw new SubmissionError(400,message);};
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('Please use the project submission form.');
  if (body.company) fail('Please use the project submission form.');
  const text = (key,max,required=true) => {const value=body[key];if(value===undefined&&!required)return '';if(typeof value!=='string'||value.trim().length>max||(required&&!value.trim()))fail(`Please check ${key}.`);return value.trim();};
  const creator=text('creator',100), email=text('email',254), name=text('name',120), url=text('url',500), description=text('description',600), category=text('category',40), social=text('social',200,false), notes=text('notes',2000,false);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Enter a valid email address.');
  if (!safeUrl(url)) fail('Enter a valid HTTP or HTTPS project URL.');
  if (description.length<20) fail('Describe your project in at least 20 characters.');
  const pricing = text('pricing', 24, false);
  if (pricing && !projectPricingOptions.includes(pricing)) fail('Choose a listed pricing option.');
  if (!acceptedProjectCategories.includes(category)) fail('Choose a listed category.');
  if (body.consent!==true) fail('Please confirm you have permission to submit this project.');
  // "hunter": shared by someone who did not make it, like Product Hunt. Shown as "Submitted by", never as the maker.
  const submitterRole = body.submitterRole === undefined || body.submitterRole === '' ? 'maker' : body.submitterRole;
  if (!['maker','hunter'].includes(submitterRole)) fail('Choose whether you made this product.');
  const submissionType = body.submissionType || 'directory';
  if (!['directory','promotion','founding-feature','instant'].includes(submissionType)) fail('Choose a valid submission type.');
  let promotion;
  if (submissionType === 'promotion') {
    if (body.promotionPurchased !== true) fail('Promotion requests are no longer available. Choose a plan instead.');
    promotion = { requested:true, receiptReference:text('promotionReceipt',120), verified:false };
  } else if (submissionType === 'founding-feature') {
    // The handler replaces this after checking the founding session. Callers cannot mark it paid or verified.
    promotion = { requested:true, included:'founding-membership', verified:false };
  }
  if (submissionType === 'instant') promotion = { requested: true, included: 'instant-launch', verified: false };
  if (!body.image) fail('Add at least one project image.');
  let image='';
  if (body.image) {
    if (typeof body.image!=='string') fail('Invalid image.');
    const match=body.image.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!match) fail('Choose a JPG, PNG, or WebP image.');
    const bytes=Buffer.from(match[2],'base64');
    const valid=match[1]==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):match[1]==='jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
    if (!valid||bytes.length>500*1024||bytes.length<12) fail('Use a valid JPG, PNG, or WebP image up to 500 KB.');
    image=body.image;
  }
  // Never accept caller-supplied status, ID, approval, picks, or timestamps.
  return {...(promotion ? {promotion} : {}),...(pricing ? { pricing } : {}),...(submitterRole === 'hunter' ? { submitterRole } : {}),creator,email,name,url:safeUrl(url),description,category,social:submitterRole === 'hunter' ? '' : social,notes,image,consent:true,consentVersion:1,emailOutreachConsent:body.emailOutreachConsent===true,status:'pending',pick:false};
}
const redisClients = new Map();
export function redisClient(env=process.env,fetcher=fetch) {
  const endpoint=env.SUBMISSIONS_REDIS_REST_URL, token=env.SUBMISSIONS_REDIS_REST_TOKEN;
  let url;try {url=new URL(endpoint);}catch{throw new SubmissionError(503,'Submissions are not open yet. Please check back soon.');}
  if(url.protocol!=='https:'||!token)throw new SubmissionError(503,'Submissions are not open yet. Please check back soon.');
  // The public slug index caches on the client function. Production calls this
  // once per request, so the same endpoint reuses one client and the cache hits.
  const memoKey = fetcher === fetch ? `${endpoint}\n${token}` : '';
  const cached = memoKey ? redisClients.get(memoKey) : null;
  if (cached) return cached;
  const client = async command=>{const response=await fetcher(url,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(8000),redirect:'error'});if(!response.ok)throw new Error('Storage unavailable');const result=await response.json();if(result.error)throw new Error('Storage unavailable');return result.result;};
  if (memoKey) redisClients.set(memoKey, client);
  return client;
}
const ONE_ACTIVE_SUBMISSION = `
local accountKey=KEYS[#KEYS-(ARGV[4] and 1 or 0)]
local incoming=cjson.decode(ARGV[1])
-- Plan limits: free 1, starter 3, member unlimited (0). Counts waiting + live.
local limit=({starter=3,member=0})[incoming.plan or 'free'] or 1
local used=0
for _,id in ipairs(redis.call('ZRANGE',accountKey,0,-1)) do
 local raw=redis.call('GET','digivated:submission:'..id)
 if raw then
  local row=cjson.decode(raw)
  local owned=not row.accountId or row.accountId==incoming.accountId
  if owned and (row.status=='pending' or row.status=='approved' or row.status=='featured') then used=used+1 end
 end
end
if limit>0 and used>=limit then return -2 end
`;
// Commit the explicit in-app choice alongside the submission. Older clients
// omit it. Turning the master switch off preserves individual preferences.
const SAVE_ACTIVITY_CHOICE = `
if ARGV[4] then
 local preferences=cjson.decode(ARGV[4])
 if not preferences.enabled then
  local raw=redis.call('GET',KEYS[#KEYS])
  local ok,stored=pcall(cjson.decode,raw or '')
  if ok and type(stored)=='table' then
   for key,_ in pairs(preferences) do
    if key~='enabled' and type(stored[key])=='boolean' then preferences[key]=stored[key] end
   end
  end
 end
 redis.call('SET',KEYS[#KEYS],cjson.encode(preferences))
end
return 1`;
const SAVE = ONE_ACTIVE_SUBMISSION + `local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],3600) end; if n>5 then return 0 end; redis.call('SET',KEYS[2],ARGV[1]); redis.call('ZADD',KEYS[3],ARGV[2],ARGV[3]); redis.call('ZADD',KEYS[4],ARGV[2],ARGV[3]);
if incoming.launch and (incoming.launch.badgeVerifiedAt or incoming.launch.planApprovedAt) then
 redis.call('ZADD','digivated:launch:free',incoming.launch.scheduledTimestamp,ARGV[3])
end
` + SAVE_ACTIVITY_CHOICE;
const PLAN_CHECK_FAILED = 'We couldn’t confirm your plan right now. Your details are still here; try again in a moment.';
function limitMessage(plan) {
  if (plan === 'starter') return 'Starter includes 3 projects on Digivated at a time. Get Pro ($5) for unlimited projects, or archive one in Your Projects.';
  return 'Free accounts can have 1 project on Digivated at a time. Get Starter ($3) for 3 projects or Pro ($5) for unlimited, or archive your project in Your Projects.';
}
// Paid plans skip review: save, then publish in the same request. If publishing
// fails for any reason, the project stays saved and waits for review instead.
async function publishPlanProject(redis, stored, now) {
  try {
    const updated = { ...stored, status: 'approved', publishedAt: now.toISOString(), revision: 1 };
    const projection = projectPublic(updated);
    if (!projection) return null;
    const saved = await redis(['EVAL', SAVE_EDIT, 4, `digivated:submission:${stored.id}`, 'digivated:submissions',
      `digivated:public:submission:${stored.id}`, 'digivated:public:submissions', 0, JSON.stringify(updated), JSON.stringify(projection), now.getTime(), 'submission']);
    if (saved !== 1) return null;
    try { await notifyProjectApproval(redis, stored, updated); } catch { /* Published already. */ }
    try { await sendProjectUpdate(stored, updated); } catch { /* Published already. */ }
    return projection;
  } catch { return null; }
}
async function planSummary(env, account, redis, fresh) {
  const { plan, checkFailed } = await resolvePlan({ env, account, redis, fresh });
  const used = await plansUsage(redis, accountIndex(account.email, env.SUBMISSIONS_REDIS_REST_TOKEN || 'test-only'), account.id);
  const { limit, name } = planOf(plan);
  const open = stripeOffers(env);
  // Offers say what can be bought now. Checkout itself starts at /api/stripe-checkout.
  return {
    plan, name, limit, used, remaining: limit ? Math.max(0, limit - used) : null, instant: isPaidPlan(plan), checkFailed,
    offers: {
      starter: open.starter && plan === 'free' ? open.starter : null,
      member: open.member && plan !== 'member' ? open.member : null,
    },
  };
}
export function makeSubmissionHandler(deps={}) {
  return async(req,res)=>{
    res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    const send=(status,data)=>{res.statusCode=status;res.end(JSON.stringify(data));};
    try {
      const env=deps.env||process.env;
      if (req.method === 'GET' && new URL(req.url || '/api/submissions', 'https://digivated.invalid').searchParams.get('action') === 'launch-options') {
        // `instant` is the retired per-project checkout and is always null now. Plans are bought through Stripe.
        return send(200, { instant: null, plans: stripeOffers(env), nextFreeLaunch: nextFreeLaunch(), launchOptions: freeLaunchOptions() });
      }
      if(req.method!=='POST'){res.setHeader('Allow','GET, POST');throw new SubmissionError(405,'Use the project submission form.');}
      const origin=env.SUBMISSIONS_ORIGIN||'https://digivated.com';
      if(req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site')throw new SubmissionError(403,'Open the submission form on Digivated and try again.');
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new SubmissionError(415,'Use the project submission form.');
      const max=710000;
      if(Number(req.headers['content-length']||0)>max)throw new SubmissionError(413,'The submission is too large.');
      let body=req.body;
      if(body===undefined){let size=0;const chunks=[];for await(const chunk of req){size+=Buffer.byteLength(chunk);if(size>max)throw new SubmissionError(413,'The submission is too large.');chunks.push(Buffer.from(chunk));}body=Buffer.concat(chunks).toString('utf8');}
      if(Buffer.isBuffer(body))body=body.toString('utf8');
      if(typeof body==='string'){if(Buffer.byteLength(body)>max)throw new SubmissionError(413,'The submission is too large.');try{body=JSON.parse(body);}catch{throw new SubmissionError(400,'Invalid submission.');}}
      if(Buffer.byteLength(JSON.stringify(body)||'')>max)throw new SubmissionError(413,'The submission is too large.');
      const account=req.headers.authorization?await (deps.verifyAccount||verifiedAccount)(req,env,deps.fetcher||fetch):null;
      if(!account)throw new SubmissionError(401,'Create an account or sign in before submitting your project.');
      if (['read-site','verify-badge'].includes(body?.action)) {
        const redis=deps.redis||redisClient(env);
        const key=`digivated:site-check:${account.id}`;
        const attempts=Number(await redis(['INCR',key]));if(attempts===1)await redis(['EXPIRE',key,3600]);
        if(!Number.isFinite(attempts)||attempts>20)throw new SubmissionError(429,'Too many website checks. Try again in an hour.');
        try {
          if(body.action==='verify-badge')return send(200,await verifyProjectBadge(redis,account,body.id,deps.readSite));
          if(typeof body.url!=='string'||body.url.length>500)throw Error('Enter your public HTTPS project URL.');
          const page=await (deps.readSite||readProjectSite)(body.url);
          const base=siteDetails(page.html),extra=siteExtras(page.html,page.url||body.url);
          const name=extra.name||base.name;
          // The site icon becomes the logo when we can fetch one; never fatal.
          const readImage=deps.readImage||(deps.readSite?null:readPublicImage);
          let logo=null;
          const iconDeadline=Date.now()+6000; // stay well inside the function's time limit
          if(readImage)for(const icon of extra.icons.slice(0,3)){if(Date.now()>iconDeadline)break;try{logo=await Promise.race([readImage(icon),new Promise((_,reject)=>setTimeout(()=>reject(Error('slow')),Math.max(1,iconDeadline-Date.now())))]);break;}catch{}}
          return send(200,{...base,name,category:guessCategory(`${name} ${base.description}`),social:extra.social,url:page.url||body.url,logo});
        }catch(error){throw new SubmissionError(400,error.message||'Could not check that website. You can enter details manually.');}
      }
      if (body?.action === 'reserve-badge') {
        const id=randomUUID();
        return send(200,{id,token:reserveToken(env.SUBMISSIONS_REDIS_REST_TOKEN||'test-only',account.id,id)});
      }
      if (body?.action === 'cancel-instant' || body?.action === 'publish-instant') {
        throw new SubmissionError(410, 'Per-project checkout has been replaced by plans. Choose Starter or Pro on the launch form.');
      }
      if (body?.action === 'plan') {
        const redis=deps.redis||redisClient(env);
        const key=`digivated:plan-check:${account.id}`;
        const attempts=Number(await redis(['INCR',key]));if(attempts===1)await redis(['EXPIRE',key,3600]);
        const fresh=body.fresh===true&&Number.isFinite(attempts)&&attempts<=30;
        return send(200,await planSummary(env,account,redis,fresh));
      }
      let record = validateSubmission(body);
      if(account&&record.email.toLowerCase()!==account.email)throw new SubmissionError(403,'Use the same email as your verified account.');
      const redis=deps.redis||redisClient(env);
      const {plan,checkFailed}=await resolvePlan({env,account,redis});
      const paid=isPaidPlan(plan);
      // Paid plans publish instantly; the old per-project paid types now mean "use my plan".
      if (['instant-launch','founding-membership'].includes(record.promotion?.included)) {
        if (!paid) throw new SubmissionError(403, checkFailed ? PLAN_CHECK_FAILED : 'Choose Starter ($3) or Pro ($5) to publish without a badge, or use Free with a verified badge.');
        const { promotion, ...rest } = record; record = rest;
      }
      const ip=req.headers['x-real-ip'];
      if(!deps.redis && (env.VERCEL!=='1'||typeof ip!=='string'||!ip))throw new SubmissionError(503,'Submissions are temporarily unavailable. Please try again later.');
      const hash=createHmac('sha256',env.SUBMISSIONS_REDIS_REST_TOKEN||'test-only').update(String(ip||'fixture')).digest('hex');
      let id=randomUUID();const now=new Date();
      // Keep the ID used in the badge the maker may already have installed.
      let badgeVerifiedAt=null;
      if(body.reservedId!==undefined){
        if(record.promotion||typeof body.reservedId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(body.reservedId)||!sameToken(body.reservedToken,reserveToken(env.SUBMISSIONS_REDIS_REST_TOKEN||'test-only',account.id,body.reservedId)))throw new SubmissionError(400,'Your badge code expired. Refresh the page and copy the badge again.');
        if(Number(await redis(['EXISTS',`digivated:submission:${body.reservedId}`])))throw new SubmissionError(409,'This badge code was already used. Refresh the page to get a new one.');
        id=body.reservedId;
      }
      const hunted = record.submitterRole === 'hunter';
      if (hunted && (body.reservedId !== undefined || body.verifyBadge === true)) throw new SubmissionError(400, 'Badges are for makers. Shared products are reviewed by Digivated instead.');
      if(body.verifyBadge===true&&body.reservedId===undefined){
        throw new SubmissionError(400,'Badge verification is for free launches. Refresh the page and try again.');
      }
      if(body.reservedId!==undefined){
        const key=`digivated:site-check:${account.id}`;
        const attempts=Number(await redis(['INCR',key]));if(attempts===1)await redis(['EXPIRE',key,3600]);
        if(Number.isFinite(attempts)&&attempts<=20){
          try {
            const {html}=await (deps.readSite||readProjectSite)(record.url);
            if(hasProjectBadge(html,id,record.name))badgeVerifiedAt=now.toISOString();
          } catch { /* Save the submission so the maker can retry verification from their dashboard. */ }
        }
      }
      // Old clients include a hidden free date even on instant submissions.
      const schedule = !record.promotion && (!paid || body.scheduleLaunch === true);
      // Free instant launches still need a verified badge. Store them as due now
      // so later verification uses the same atomic publisher as scheduled launches.
      const instantFree = schedule && !paid && body.scheduleLaunch !== true &&
        (body.launchNow === true || body.launchAt === undefined || body.launchAt === '');
      const requested = body.launchAt;
      const scheduledAt = instantFree ? now.toISOString() : typeof requested === 'string' && requested
        ? freeLaunchAtDate(requested.slice(0, 10)) : nextFreeLaunch(now.getTime());
      if (schedule && !instantFree && (!scheduledAt || Date.parse(scheduledAt) <= now.getTime() ||
          (requested !== undefined && requested !== '' && requested !== scheduledAt) ||
          (body.scheduleLaunch === true && !requested))) {
        throw new SubmissionError(400, 'That launch date is no longer available. Pick another date.');
      }
      const approval = paid ? { planApprovedAt: now.toISOString() } : badgeVerifiedAt ? { badgeVerifiedAt } : {};
      const launch = { kind: 'free', version: 1, ...(instantFree ? { instant: true } : {}), scheduledAt, scheduledTimestamp: Date.parse(scheduledAt), ...approval };
      const stored={...record,plan,...(schedule?{launch}:{}),...(account?{accountId:account.id}:{}),id,date:now.toISOString(),consentedAt:now.toISOString(),...(record.emailOutreachConsent?{emailOutreachConsentedAt:now.toISOString(),emailOutreachConsentVersion:2}:{})};
      const accountKey=accountIndex(record.email,env.SUBMISSIONS_REDIS_REST_TOKEN||'test-only');
      const activityNotifications = body.activityNotifications;
      if (activityNotifications !== undefined && typeof activityNotifications !== 'boolean') throw new SubmissionError(400, 'Choose a valid activity notification setting.');
      const keys = [`digivated:limit:${hash}`, `digivated:submission:${id}`, 'digivated:submissions', accountKey];
      const args = [JSON.stringify(stored), now.getTime(), id];
      if (typeof activityNotifications === 'boolean') {
        keys.push(notificationPreferencesKey(account.id));
        args.push(JSON.stringify({...defaultNotificationPreferences,enabled:activityNotifications}));
      }
      const saved = await redis(['EVAL', SAVE, keys.length, ...keys, ...args]);
      if(saved===-2)throw new SubmissionError(409,checkFailed?PLAN_CHECK_FAILED:limitMessage(plan));
      if(saved!==1){res.setHeader('Retry-After','3600');throw new SubmissionError(429,'You’ve reached the submission limit. Please try again in an hour.');}
      if (instantFree && badgeVerifiedAt) {
        // Already saved in the queue. A transient failure can be retried safely.
        const published = await publishQueued(redis, stored, now.getTime()).catch(() => null);
        if (published) return send(201, { ok: true, id, status: 'approved', plan, pageUrl: published.pageUrl,
          ...(typeof activityNotifications === 'boolean' ? { activityNotifications } : {}) });
      }
      if(badgeVerifiedAt&&!paid&&!instantFree){try{await notifyLaunchScheduled(redis,stored);}catch{/* Saved and verified; the notice is a courtesy. */}}
      if(paid && !schedule){
        const published=await publishPlanProject(redis,stored,now);
        if(published)return send(201,{ok:true,id,status:'approved',plan,pageUrl:published.pageUrl,...(typeof activityNotifications === 'boolean' ? {activityNotifications} : {})});
      }
      send(201,{ok:true,id,status:'pending',plan,...(hunted && !paid ? {review:true} : {}),...(typeof activityNotifications === 'boolean' ? {activityNotifications} : {}),...(stored.launch?{launch:{...stored.launch,...(!paid && !hunted ? {badge:badgeSnippet(id)} : {})}}:{})});
    }catch(error){send(error instanceof SubmissionError?error.status:503,{error:error instanceof SubmissionError?error.message:'Submissions are temporarily unavailable. Your details have not been cleared; please try again later.'});}
  };
}
