import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { verifiedAccount } from './project-account.mjs';
import { redisClient } from './submissions.mjs';
import { notificationPreferencesKey } from './notifications.mjs';
import { DEFAULT_REPLY_TO, renderEmail, resendTags } from './email-layout.mjs';
import { optionalEmailsPaused, pauseNearFreePlanLimit } from './email-allowance.mjs';
import { isEmailSuppressed } from './email-suppression.mjs';
import { clearReminder, enableReminder, readReminder, remindersAvailable, unsubscribeReminder, validReminderUnsubscribe } from './return-reminders.mjs';
import { unsubscribeLaunchMail, validLaunchMailUnsubscribe } from './launch-mail.mjs';
import { rows, v2db, v2dbConfig } from './v2-store.mjs';
import { projectDisplayLogo } from './project-display-logo.mjs';
import { weeklyMembers as MEMBERS, weeklyPreference as preference, emailSubscriberId, isEmailSubscriber, weeklyOptOut, stopWeeklyEmail } from './weekly-subscriptions.mjs';

// Small on-theme pages for the unsubscribe link, in the same light look as the emails.
const page=(title,body,form='')=>`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="color-scheme" content="light"><title>${title}</title><style>
body{margin:0;background:#f7f7f9;color:#0a0b0d;font:16px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif}
main{box-sizing:border-box;width:min(440px,calc(100% - 28px));margin:14vh auto 40px;padding:30px 28px 26px;border:1px solid #eaebee;border-radius:14px;background:#fff}
.bar{display:flex;gap:3px;margin:0 0 18px}.bar i{height:4px;border-radius:2px;background:#1d9bf0;width:26px}.bar i+i{background:#e7701b;width:15px}.bar i+i+i{background:#109a62;width:9px}
h1{margin:0 0 10px;font-size:26px;line-height:1.2;letter-spacing:-.4px}p{margin:0 0 20px;color:#363c48}
button{min-height:44px;padding:0 22px;border:0;border-radius:10px;background:#0a0b0d;color:#fff;font-family:inherit;font-size:14px;font-weight:600;cursor:pointer}
button:focus-visible,a:focus-visible{outline:3px solid #79c2f6;outline-offset:2px}form{margin:0 0 22px}a{color:#646b78;font-size:14px}
</style></head><body><main><div class="bar" aria-hidden="true"><i></i><i></i><i></i></div><h1>${title}</h1><p>${body}</p>${form}<a href="https://digivated.com">Back to Digivated</a></main></body></html>`;

const tokenKey=token=>`digivated:weekly:confirm:${token}`;
const sign=(id,secret)=>createHmac('sha256',secret).update(`weekly-unsubscribe:${id}`).digest('hex');
const valid=(a,b)=>typeof a==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const json=(res,status,data)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');res.end(JSON.stringify(data));};
const admin=env=>createClient(env.COMMUNITY_SUPABASE_URL,env.COMMUNITY_SUPABASE_SECRET_KEY,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}});
const pending = { subscribed: false, pending: true };
function weeklyMailer(env) {
 if (env.SIGNUP_RESEND_API_KEY && env.SIGNUP_EMAIL_FROM) {
  return { apiKey: env.SIGNUP_RESEND_API_KEY, from: env.SIGNUP_EMAIL_FROM };
 }
 return { apiKey: env.RESEND_API_KEY, from: env.WEEKLY_EMAIL_FROM || env.ACCOUNT_EMAIL_FROM };
}
const normalizeEmail = value => {
 const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
 return email.length <= 254 && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email) ? email : '';
};
const sameSite = req => req.headers.origin === 'https://digivated.com' && req.headers['sec-fetch-site'] !== 'cross-site' && /^application\/json(?:;|$)/i.test(req.headers['content-type'] || '');
const CONFIRM = `
if redis.call('GET',KEYS[1]) ~= ARGV[1] then return 0 end
redis.call('SET',KEYS[2],ARGV[2])
redis.call('ZADD',KEYS[3],'NX',0,ARGV[3])
redis.call('DEL',KEYS[1],KEYS[4])
return 1`;

async function sendConfirmation(redis, { id, email }, mailer, fetcher, logger) {
 const daily = `digivated:weekly:confirmation-day:${new Date().toISOString().slice(0,10)}`;
 const count = Number(await redis(['INCR', daily]));
 if (count === 1) await redis(['EXPIRE', daily, 172800]);
 if (count > 20) return { status: 429, body: { error: 'Email confirmations are busy today. Try again tomorrow.' } };
 const token = randomBytes(24).toString('hex');
 const key = tokenKey(token);
 await redis(['SET', key, JSON.stringify({ id, email }), 'EX', 86400]);
 const message = renderEmail({
  label: 'DIGIVATED / WEEKLY', title: 'Confirm your weekly email',
  paragraphs: ['A short weekly roundup of new indie products on The Floor. Confirm below to get the next one.'],
  cta: { label: 'Confirm subscription', href: `https://digivated.com/emails?token=${token}` },
  after: ['If you didn’t request this, ignore this email. The link expires in 24 hours.'],
 });
 try {
  const response = await fetcher('https://api.resend.com/emails', {
   method: 'POST', headers: { Authorization: `Bearer ${mailer.apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `weekly-confirmation-${token}` },
   body: JSON.stringify({ from: mailer.from, to: [email], subject: 'Confirm your Digivated weekly email', reply_to: DEFAULT_REPLY_TO, tags: resendTags('weekly-confirmation'), ...message }),
   signal: AbortSignal.timeout(8000), redirect: 'error',
  });
  if (response.ok) return { status: 200, body: pending };
  logger.warn('weekly-confirmation provider rejected send', { status: response.status });
 } catch {
  logger.warn('weekly-confirmation provider request failed');
 }
 await redis(['DEL', key]);
 return { status: 503, body: { error: 'Could not send confirmation. Try again later.' } };
}

async function bodyOf(req){let body=req.body;if(body===undefined){let size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>2048)throw Error('Invalid request');chunks.push(chunk);}body=Buffer.concat(chunks).toString('utf8');}if(Buffer.isBuffer(body))body=body.toString('utf8');if(typeof body==='string')body=JSON.parse(body);if(!body||typeof body!=='object'||Array.isArray(body)||JSON.stringify(body).length>2048)throw Error('Invalid request');return body;}

export function makeReturnEmailHandler(deps={}){return async(req,res)=>{
 const env=deps.env||process.env;
 const mailer=weeklyMailer(env),logger=deps.logger||console;
 try{
  if(!env.SUBMISSIONS_REDIS_REST_TOKEN)return json(res,503,{error:'Email preferences are temporarily unavailable.'});
  const redis=deps.redis||redisClient(env),url=new URL(req.url,'https://digivated.com'),action=url.searchParams.get('action');
  if (action === 'reminder-unsubscribe' && ['GET','POST'].includes(req.method)) {
   if (!validReminderUnsubscribe(url.searchParams, env.SUBMISSIONS_REDIS_REST_TOKEN)) return json(res,400,{error:'Invalid unsubscribe link.'});
   if (req.method === 'POST') await unsubscribeReminder(redis, url.searchParams);
   res.statusCode=200;res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');
   return res.end(req.method === 'GET'
    ? page('Stop reminders?','You won’t get emails inviting you back to Digivated.','<form method="post"><button type="submit">Unsubscribe from reminders</button></form>')
    : page('You’re unsubscribed','You won’t get return reminders anymore.'));
  }
  if (action === 'launch-unsubscribe' && ['GET','POST'].includes(req.method)) {
   if (!validLaunchMailUnsubscribe(url.searchParams, env.SUBMISSIONS_REDIS_REST_TOKEN)) return json(res,400,{error:'Invalid unsubscribe link.'});
   if (req.method === 'POST') await unsubscribeLaunchMail(redis, url.searchParams.get('id'));
   res.statusCode=200;res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');
   return res.end(req.method === 'GET'
    ? page('Stop launch tips?','You won’t get badge reminders or milestone emails. Updates about your own listings and payments still arrive.','<form method="post"><button type="submit">Unsubscribe from launch tips</button></form>')
    : page('You’re unsubscribed','Badge reminders and milestone emails are off. You can turn them back on in your notification settings.'));
  }
  if (!mailer.apiKey || !mailer.from) return json(res,503,{error:'Email preferences are temporarily unavailable.'});
  if(req.method==='GET'&&action==='unsubscribe'){
   const id=url.searchParams.get('id'),signature=url.searchParams.get('signature');
   if(!id||!valid(signature,sign(id,env.SUBMISSIONS_REDIS_REST_TOKEN)))return json(res,400,{error:'Invalid unsubscribe link.'});
   // GET only displays a confirmation page. Email scanners cannot unsubscribe someone.
   res.statusCode=200;res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');return res.end(page('Unsubscribe?','You’ll stop getting the weekly roundup of new products. Emails about your own account and listings aren’t affected.','<form method="post"><button type="submit">Unsubscribe</button></form>'));
  }
  if(req.method==='POST'&&action==='unsubscribe'){
   const id=url.searchParams.get('id'),signature=url.searchParams.get('signature');
   if(!id||!valid(signature,sign(id,env.SUBMISSIONS_REDIS_REST_TOKEN)))return json(res,400,{error:'Invalid unsubscribe link.'});
   const record = isEmailSubscriber(id) ? null : JSON.parse(await redis(['GET', preference(id)]) || 'null');
   const emailId = isEmailSubscriber(id) ? id : record?.email ? emailSubscriberId(record.email,env.SUBMISSIONS_REDIS_REST_TOKEN) : null;
   await stopWeeklyEmail(redis,id,emailId);
   res.statusCode=200;res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');return res.end(page('You’re unsubscribed','You won’t get the weekly email anymore.'));
  }
  if(req.method==='POST'&&action==='confirm'){
   if(!sameSite(req))return json(res,403,{error:'Open Digivated to confirm.'});
   const {token}=await bodyOf(req);if(typeof token!=='string'||!/^[a-f0-9]{48}$/.test(token))return json(res,400,{error:'Invalid link.'});
   const key=tokenKey(token),raw=await redis(['GET',key]);if(!raw)return json(res,410,{error:'This link has expired. Request another from the footer.'});
   const {id,email}=JSON.parse(raw),emailId=emailSubscriberId(email,env.SUBMISSIONS_REDIS_REST_TOKEN);
   const fromFooter=isEmailSubscriber(id);
   if(fromFooter){
    if(id!==emailId)return json(res,410,{error:'This link is no longer valid.'});
   } else {
    const {data,error}=await (deps.adminClient||admin(env)).auth.admin.getUserById(id);
    if(error||data?.user?.email?.toLowerCase()!==email)return json(res,410,{error:'This link is no longer valid.'});
   }
   const record=JSON.stringify({email,consentedAt:new Date().toISOString(),source:fromFooter?'footer weekly email confirmation':'account weekly email confirmation'});
   if(!Number(await redis(['EVAL',CONFIRM,4,key,preference(id),MEMBERS,weeklyOptOut(emailId),raw,record,id])))return json(res,410,{error:'This confirmation link has already been used.'});
   return json(res,200,{ok:true});
  }
  if(req.method==='POST'&&action==='subscribe'){
   if(!sameSite(req))return json(res,403,{error:'Open Digivated to subscribe.'});
   if(!env.WEEKLY_EMAIL_POSTAL_ADDRESS)return json(res,503,{error:'Weekly emails are being set up. Check back soon.'});
   const {email:input}=await bodyOf(req),email=normalizeEmail(input);
   if(!email)return json(res,400,{error:'Enter a valid email address.'});
   const ip=req.headers['x-real-ip'];
   if(typeof ip!=='string'||!isIP(ip))return json(res,503,{error:'Email signup is temporarily unavailable.'});
   const secret=env.SUBMISSIONS_REDIS_REST_TOKEN,id=emailSubscriberId(email,secret);
   const day=new Date().toISOString().slice(0,10);
   const network=createHmac('sha256',secret).update(`weekly-signup:${day}:${ip}`).digest('hex');
   const limit=`digivated:weekly:signup:${network}`;
   const attempts=Number(await redis(['INCR',limit]));
   if(attempts===1)await redis(['EXPIRE',limit,86400]);
   if(attempts>8)return json(res,429,{error:'Too many signup attempts. Try again tomorrow.'});
   if(await redis(['GET',preference(id)]) || await isEmailSuppressed(redis,email,secret))return json(res,200,pending);
   const cooldown=`digivated:weekly:signup-cooldown:${id}`;
   if(await redis(['SET',cooldown,'1','NX','EX',900])!=='OK')return json(res,200,pending);
   const result=await sendConfirmation(redis,{id,email},mailer,deps.fetcher||fetch,logger);
   if(result.status!==200)await redis(['DEL',cooldown]);
   return json(res,result.status,result.body);
  }
  if(!['GET','POST'].includes(req.method))return json(res,405,{error:'Method not allowed.'});
  if(req.method==='POST'&&!sameSite(req))return json(res,403,{error:'Open Digivated to change preferences.'});
  const account=await (deps.verifyAccount||verifiedAccount)(req,env,deps.fetcher||fetch);if(!account)return json(res,401,{error:'Sign in to manage email preferences.'});
  if ((req.method === 'GET' && action === 'reminder-status') || (req.method === 'POST' && ['reminder-on','reminder-off'].includes(action))) {
   const available = remindersAvailable(env);
   if (action === 'reminder-on') {
    if (!available) return json(res,503,{error:'Return reminders are temporarily unavailable.'});
    await enableReminder(redis, account, (deps.now || Date.now)());
   } else if (action === 'reminder-off') {
    await clearReminder(redis, account.id);
   }
   return json(res,200,{available,subscribed:Boolean(await readReminder(redis, account.id))});
  }
  const emailId=emailSubscriberId(account.email,env.SUBMISSIONS_REDIS_REST_TOKEN);
  if((req.method==='GET'&&action==='status')||(req.method==='POST'&&action==='on')){
   const own=JSON.parse(await redis(['GET',preference(account.id)])||'null');
   const guest=account.mailboxVerified===false?null:await redis(['GET',preference(emailId)]);
   const subscribed=!!(guest||own?.email===account.email)&&!await redis(['GET',weeklyOptOut(emailId)]);
   if(action==='status')return json(res,200,{subscribed,available:!!env.WEEKLY_EMAIL_POSTAL_ADDRESS});
   if(subscribed)return json(res,200,{subscribed:true});
  }
  if(req.method==='POST'&&action==='off'){
   const own=JSON.parse(await redis(['GET',preference(account.id)])||'null');
   await stopWeeklyEmail(redis,account.id,account.mailboxVerified!==false||own?.email===account.email?emailId:null);
   return json(res,200,{subscribed:false});
  }
  if(req.method==='POST'&&action==='on'){
   if(!env.WEEKLY_EMAIL_POSTAL_ADDRESS)return json(res,503,{error:'Weekly emails are being set up. Please check back soon.'});
   const limit=`digivated:weekly:request:${account.id}`;
   if(Number(await redis(['INCR',limit]))>3)return json(res,429,{error:'Please try again tomorrow.'});
   await redis(['EXPIRE',limit,86400]);
   const result=await sendConfirmation(redis,{id:account.id,email:account.email},mailer,deps.fetcher||fetch,logger);
   return json(res,result.status,result.body);
  }
  return json(res,404,{error:'Not found.'});
 }catch{return json(res,503,{error:'Email preferences are temporarily unavailable.'});}
};}

const floorUrl = 'https://digivated.com/';

const notificationsUrl = 'https://digivated.com/notifications';
const announcementIssue = '2026-11-15';
const announcementTitle = 'What’s new on Digivated';
const announcementCopy = 'When your project goes live, you’ll now see its approval in Notifications, with a link straight to your listing. You can also choose which replies, follows, messages, and project feedback you want to hear about. Thanks for sharing what you’re building.';
const FIRST_MONDAY_DIGEST = Date.UTC(2026, 10, 23, 15);
const LAST_SUNDAY_DIGEST = Date.UTC(2026, 10, 22, 15);
const projectSentences = new Intl.Segmenter('en', { granularity: 'sentence' });
const projectDescriptionLimit = 150;

function digestDescription(description) {
 const text = typeof description === 'string' ? description.replace(/\s+/g, ' ').trim() : '';
 if (text.length <= projectDescriptionLimit) return text;
 const first = projectSentences.segment(text)[Symbol.iterator]().next().value.segment.trim();
 if (first.length >= 30 && first.length <= projectDescriptionLimit) return first;
 const characters = Array.from(text);
 const excerpt = characters.slice(0, projectDescriptionLimit - 1).join('');
 const space = excerpt.lastIndexOf(' ');
 return `${(space > 90 ? excerpt.slice(0,space) : excerpt).trimEnd()}…`;
}

function digestProject({ id, project }) {
 const name = typeof project.name === 'string' && project.name.trim() ? project.name.trim() : 'View project';
 const image = typeof project.image === 'string' && /^data:image\/(?:png|jpeg|webp);base64,/.test(project.image)
  ? projectDisplayLogo({ id, image: project.image }) : '';
 const initials = name.split(/\s+/,2).map(word => Array.from(word)[0]).join('').toUpperCase();
 return {
  label: name,
  href: `https://digivated.com/projects/listing/${encodeURIComponent(id)}`,
  note: digestDescription(project.description),
  art: { src: image && !/\.(?:svg|ico)$/i.test(image) ? `https://digivated.com${image}` : '', initials },
 };
}

function digestContent(projects, unsubscribe, address, announce = false) {
 const projectIntro = 'A few indie products that just went live.';
 return renderEmail({
  label: 'DIGIVATED / WEEKLY',
  title: announce ? announcementTitle : 'New this week',
  preheader: announce ? 'Project approvals and activity settings now have a home in Notifications.' : projectIntro,
  paragraphs: [announce ? announcementCopy : projectIntro],
  links: announce ? [{ label: 'Open Notifications', href: notificationsUrl }] : [],
  listTitle: announce ? 'New this week' : undefined,
  list: projects,
  cta: { label: 'See The Floor', href: floorUrl },
  footer: [address, { label: 'Unsubscribe', href: unsubscribe }],
 });
}

// Keep the same issue window and subscriber ledger when a deployment uses The Floor.
// Only active, public launch fields may appear in an email.
async function weeklyProjects(redis, since, issue, floorDb, env) {
 if (floorDb || v2dbConfig(env)) {
  const db = floorDb || v2db(env);
  const listings = await rows(db.from('listings')
   .select('slug,name,tagline,launched_at').eq('status', 'active')
   .gt('launched_at', new Date(since).toISOString()).lte('launched_at', issue.toISOString())
   .order('launched_at', { ascending: false }).order('slug').limit(3));
  return listings.map(({ slug, name, tagline }) => ({
   label: name, note: digestDescription(tagline),
   href: new URL('/p/' + encodeURIComponent(slug), floorUrl).href,
   art: { initials: name.trim().split(/\s+/, 2).map(word => Array.from(word)[0]).join('').toUpperCase() },
  }));
 }
 return legacyWeeklyProjects(redis, since, issue);
}

async function legacyWeeklyProjects(redis, since, issue) {
  const ids = await redis(['ZREVRANGE','digivated:public:submissions',0,199]);
  const rows = ids.length ? await redis(['MGET',...ids.map(id => `digivated:submission:${id}`)]) : [];
  return rows.flatMap((raw, index) => {
   if (!raw) return [];
   const project = JSON.parse(raw);
   const published = Date.parse(project.publishedAt || project.reviewedAt);
   return ['approved', 'featured'].includes(project.status) && published > since && published <= +issue
    ? [{ id: ids[index], project, published }] : [];
  }).sort((a,b) => b.published - a.published).slice(0,3).map(digestProject);
}

export function makeWeeklyDigestHandler(deps={}){return async(req,res)=>{
 const env=deps.env||process.env;
 if(req.method!=='GET'||!env.CRON_SECRET||!valid(req.headers.authorization,`Bearer ${env.CRON_SECRET}`))return json(res,401,{error:'Unauthorized.'});
 const mailer=weeklyMailer(env);
 if(!env.WEEKLY_EMAIL_POSTAL_ADDRESS||!mailer.apiKey||!mailer.from||!env.COMMUNITY_SUPABASE_SECRET_KEY)return json(res,503,{error:'Weekly emails are not configured.'});
 const logger = deps.logger || console;
 try {
  const redis = deps.redis || redisClient(env);
  const now = (deps.now || Date.now)(), week = 7 * 86400000;
  const issue = new Date(now);
  const issueWeekday = now >= FIRST_MONDAY_DIGEST ? 1 : 0;
  issue.setUTCDate(issue.getUTCDate() - ((issue.getUTCDay() - issueWeekday + 7) % 7));
  issue.setUTCHours(15, 0, 0, 0);
  if (+issue > now) issue.setUTCDate(issue.getUTCDate() - 7);
  // The first Monday follows the last Sunday send by one day. Use the
  // previous issue's actual cutoff so the two issues cannot share launches.
  const since = +issue === FIRST_MONDAY_DIGEST ? LAST_SUNDAY_DIGEST : +issue - week;
  const issueDate = issue.toISOString().slice(0, 10), tuesday = Date.parse(issueDate) + 86400000;
  const finish = (status, summary) => {
   logger.info('weekly-digest result', { issue: issueDate, ...summary });
   return json(res, status, summary);
  };
  // Monday's issue goes out up to 10 an hour. Whoever is left when the day's emails run low gets it on the next days.
  if (await optionalEmailsPaused(redis, now)) return finish(200, { sent: 0, reason: 'enough for today' });
  const projects = await weeklyProjects(redis, since, issue, deps.floorDb, env);
  const announcementWeek = issueDate === announcementIssue;
  if (!projects.length && !announcementWeek) return finish(200, { sent: 0, reason: 'no new projects' });
  const candidates = await redis(['ZRANGEBYSCORE', MEMBERS, 0, +issue - 1, 'LIMIT', 0, projects.length ? 10 : 100]);
  const members = [];
  for (const id of candidates) {
   // Email announcements need an explicit, saved opt-in; the in-app default does not count.
   const saved = announcementWeek ? await redis(['GET', notificationPreferencesKey(id)]).then(raw => JSON.parse(raw || 'null')).catch(() => null) : null;
   const announce = announcementWeek && saved?.enabled === true;
   if (projects.length || announce) members.push({id, announce});
   if (members.length === 10) break;
  }
  if (!members.length) return finish(200, { sent: 0, reason: 'no eligible subscribers' });
  const accounts = (deps.adminClient || admin(env)).auth.admin;
  let sent = 0, failed = 0, skipped = 0, enough = false;
  for (const {id, announce} of members) {
   if (enough) break;
   try {
    const stored = await redis(['GET',preference(id)]);
    if (!stored) { await redis(['ZREM', MEMBERS, id]); skipped++; continue; }
    const { email: address, consentedAt } = JSON.parse(stored), email = normalizeEmail(address);
    // The later days only finish Monday's list. Someone who joined after it starts with the next issue.
    if (now >= tuesday && Date.parse(consentedAt) >= tuesday) { await redis(['ZADD',MEMBERS,'XX',now,id]); skipped++; continue; }
    if (!email) { await stopWeeklyEmail(redis,id); skipped++; continue; }
    const emailId = emailSubscriberId(email,env.SUBMISSIONS_REDIS_REST_TOKEN);
    if (await redis(['GET',weeklyOptOut(emailId)]) || await isEmailSuppressed(redis,email,env.SUBMISSIONS_REDIS_REST_TOKEN)) {
     await stopWeeklyEmail(redis,id); skipped++; continue;
    }
    if (isEmailSubscriber(id)) {
     if (id !== emailId) { await stopWeeklyEmail(redis,id); skipped++; continue; }
    } else {
     const { data, error } = await accounts.getUserById(id);
     if (error && error.status !== 404) throw error;
     if (error || data?.user?.email?.toLowerCase() !== email) {
      await stopWeeklyEmail(redis,id); skipped++; continue;
     }
    }
    const delivery = `digivated:weekly:sent:${issueDate}:${emailId}`;
    if (await redis(['GET',delivery])) {
     await redis(['ZADD',MEMBERS,'XX',now,id]); skipped++; continue;
    }
    const unsubscribe = `https://digivated.com/api/return-emails?action=unsubscribe&id=${emailId}&signature=${sign(emailId,env.SUBMISSIONS_REDIS_REST_TOKEN)}`;
    const response = await (deps.fetcher || fetch)('https://api.resend.com/emails', {
     method: 'POST',
     headers: { Authorization: `Bearer ${mailer.apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `weekly-${emailId}-${issueDate}` },
     body: JSON.stringify({
      from: mailer.from, to: [email], subject: announce ? announcementTitle : 'New projects on Digivated',
      reply_to: DEFAULT_REPLY_TO, tags: resendTags('weekly'),
      ...digestContent(projects, unsubscribe, env.WEEKLY_EMAIL_POSTAL_ADDRESS, announce),
      headers: { 'List-Unsubscribe': `<${unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
     }),
     signal: AbortSignal.timeout(8000), redirect: 'error'
    });
    enough = await pauseNearFreePlanLimit(redis, response, now);
    if (!response.ok) { logger.warn('weekly-digest provider rejected send', { status: response.status }); failed++; continue; }
    await redis(['SET',delivery,'1','EX',14*86400]);
    await redis(['ZADD',MEMBERS,'XX',now,id]);
    sent++;
   } catch {
    logger.warn('weekly-digest recipient processing failed');
    failed++;
   }
  }
  return finish(failed ? 503 : 200, { sent, failed, skipped });
 } catch {
  logger.error('weekly-digest run failed');
  return json(res,503,{error:'Weekly email run failed.'});
 }
};}
