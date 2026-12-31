import { readPublicImage } from './project-site.mjs';
import { REASON_IDS } from '../src/lib/reasons.mjs';
import { brandFor } from '../src/lib/social-brands.mjs';
import { needsSetup } from '../src/lib/starter-profile.mjs';
import {MAX_LINKS,profileLink} from '../src/lib/profile-networks.mjs';
import {oneTapNow} from './social-oauth.mjs';
import {connectSocial,readConnected,setSocial,shownConnected,withConnected} from './creator-connect.mjs';
import {isPublicProfile} from './profile-visibility.mjs';
import {loadCreatorSlugMap} from './slug-index.mjs';
import {creatorPath} from '../src/lib/public-slug.mjs';
import { readPublicReputations } from './reputation-store.mjs';
import {redisClient} from './submissions.mjs';
import { TECHWRK_ID } from './techwrk.mjs';
import {verifiedAccount} from './project-account.mjs';
import {projectPublic} from './admin-store.mjs';
import {safeUrl} from '../src/data/community.mjs';
import {imageBytes} from './member-community.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {addNotification} from './notifications.mjs';
import {ROLES,roleKey,readRoles} from './member-role.mjs';
import { earnedMakerBadges } from './maker-badges.mjs';
import { creatorDisplayDetails } from './creator-display-details.mjs';
import { normalizeHandle, handleProblem } from '../src/lib/creator-handle.mjs';
import { claimHandle, handleOwner, mergeSocials } from './creator-handle.mjs';

// Optional maker profile details: headline, location, what they are building, skills,
// what they are open to, and GitHub / LinkedIn links.
export const OPEN_TO=REASON_IDS;
const clip=(value,max)=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
function accountHandleProblem(handle, account) {
  return handleProblem(handle) || (handle === 'techwrk' && (account?.id !== TECHWRK_ID || account.email !== 'techwrk@outlook.com') ? 'That handle is reserved.' : '');
}

export function profileExtras(body){
 const fields={headline:clip(body?.headline,80),location:clip(body?.location,60),building:clip(body?.building,120)};
 const rawSkills=Array.isArray(body?.skills)?body.skills:String(body?.skills||'').split(',');
 const seen=new Set();fields.skills=[];
 for(const item of rawSkills){const skill=clip(item,24);if(!skill||seen.has(skill.toLowerCase()))continue;seen.add(skill.toLowerCase());fields.skills.push(skill);if(fields.skills.length>=8)break;}
 fields.openTo=(Array.isArray(body?.openTo)?body.openTo:[]).filter((v,i,a)=>OPEN_TO.includes(v)&&a.indexOf(v)===i);
 // Optional public contact email, shown on the profile as a mail link.
 const email=String(body?.email??'').trim();
 if(email&&(email.length>120||!/^[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[a-z]{2,}$/i.test(email)))return {error:'Check your contact email.'};
 fields.email=email;
 for(const field of ['github','linkedin']){
  const value=String(body?.[field]||'').trim();
  if(value.length>300)return {error:'Check your links.'};
  const href=value?safeLink(value):'';
  if(value&&!href)return {error:'Check your links.'};
  fields[field]=href;
 }
 if(Object.hasOwn(body||{},'socialLinks')){
  if(!Array.isArray(body.socialLinks)||body.socialLinks.length>MAX_LINKS)return {error:'Your profile has too many links. Remove one first.'};
  fields.socialLinks=body.socialLinks.map(value=>profileLink(value));
  if(fields.socialLinks.includes('')||new Set(fields.socialLinks).size!==fields.socialLinks.length)return {error:'Check your additional links for duplicates or unsupported addresses.'};
 }
 return {fields};
}
function safeLink(value){try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:'';}catch{return '';}}
export function publicExtras(profile){
 return {...(Array.isArray(profile?.socialLinks)?{socialLinks:profile.socialLinks.slice(0,MAX_LINKS).map(value=>profileLink(value)).filter(Boolean)}:{}),headline:String(profile?.headline||''),location:String(profile?.location||''),building:String(profile?.building||''),skills:Array.isArray(profile?.skills)?profile.skills.slice(0,8):[],openTo:Array.isArray(profile?.openTo)?profile.openTo.filter(v=>OPEN_TO.includes(v)):[],github:String(profile?.github||''),linkedin:String(profile?.linkedin||''),email:String(profile?.email||'')};
}

// What Community shows about someone: what they want and which ways to write to them exist.
// The addresses themselves stay on the profile, so the list cannot be used to collect emails.
export function contactSummary(profile){
 const links=[profile?.linkedin,profile?.social,...(Array.isArray(profile?.socialLinks)?profile.socialLinks:[]),profile?.github];
 const reach=[profile?.email?'email':'',...links.map(value=>value&&brandFor(value)?.id||''),profile?.website?'website':''].filter(Boolean);
 return {openTo:(Array.isArray(profile?.openTo)?profile.openTo:[]).filter(item=>OPEN_TO.includes(item)),building:clip(profile?.building,120),skills:Array.isArray(profile?.skills)?profile.skills.slice(0,4):[],reach:[...new Set(reach)]};
}

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const key=id=>`digivated:creator:profile:${id}`;

const logoKey=id=>`digivated:creator:logo:${id}`;
const PHOTO_NEEDED='Add a profile photo to save your profile.';
// A photo sent with the profile, checked before anything is saved. Profiles that already have one can leave it out.
function photoFrom(body,before){
 if(!body?.image)return {error:before.hasLogo?'':PHOTO_NEEDED};
 const {bytes}=imageBytes(body.image);
 return bytes.length>180000?{error:'Choose a smaller photo.'}:{image:body.image};
}
const publicIndex='digivated:creator:public';
// Accounts kept off the People list at the owner's request (the site's second admin account,
// so the owner shows up once). Their profile pages, posts and follows work as before.
export const UNLISTED_FROM_PEOPLE=new Set(['ee178701-c930-4193-b809-01174a1433aa']);
const postIndex='digivated:creator:posts';
const postKey=id=>`digivated:creator:post:${id}`;
const MEDIA_TYPES={'image/jpeg':{ext:'jpg',max:3145728},'image/png':{ext:'png',max:3145728},'image/webp':{ext:'webp',max:3145728},'video/mp4':{ext:'mp4',max:12582912},'video/webm':{ext:'webm',max:12582912}};
const mediaUrl=(env,path)=>`${new URL(env.COMMUNITY_SUPABASE_URL).origin}/storage/v1/object/public/creator-media/${path}`;
const likeKey=id=>`digivated:creator:likes:${id}`;
const savedKey=id=>`digivated:creator:saved:${id}`;
const REACT=`if redis.call('EXISTS',KEYS[1])==0 then return -1 end
local post=cjson.decode(redis.call('GET',KEYS[1]));if post.hidden then return -1 end
local exists=redis.call('SISMEMBER',KEYS[2],ARGV[1]);if exists==1 then redis.call('SREM',KEYS[2],ARGV[1]) else redis.call('SADD',KEYS[2],ARGV[1]) end
return redis.call('SCARD',KEYS[2])`;
const postRate=`local prior=redis.call('GET',KEYS[1]);if prior then return 1 end
local daily=redis.call('INCR',KEYS[2]);if daily==1 then redis.call('EXPIRE',KEYS[2],86400) end
if daily>30 then return 2 end
if redis.call('EXISTS',KEYS[3])==1 then return 3 end
redis.call('SET',KEYS[1],'1','EX',30);redis.call('SET',KEYS[3],'1','EX',86400);return 0`;
const hasLink=text=>/(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|org|net|io|ai|app|dev|co|xyz|gg|link|site|me|sh|ly|to)\b)/i.test(text);
const FOLLOW=`if redis.call('EXISTS',KEYS[3])==0 then return -1 end
local profile=cjson.decode(redis.call('GET',KEYS[3]));if type(profile.name)~='string' or profile.name=='' then return -1 end
if ARGV[1]=='follow' then redis.call('SADD',KEYS[1],ARGV[2]);redis.call('SADD',KEYS[2],ARGV[3]) else redis.call('SREM',KEYS[1],ARGV[2]);redis.call('SREM',KEYS[2],ARGV[3]) end
return redis.call('SCARD',KEYS[1])`;

// Public launches with the account that made them: the signed-in submitter, or the member linked to a
// guest launch through their verified email (see ownedSubmissions). Newest first.
async function makersOfLaunches(redis){
 const ids=await redis(['ZREVRANGE','digivated:public:submissions',0,499]);
 if(!ids.length)return[];
 const [records,links,guests]=await Promise.all([redis(['MGET',...ids.map(item=>`digivated:submission:${item}`)]),redis(['MGET',...ids.map(item=>`digivated:submission:maker:${item}`)]).catch(()=>[]),redis(['MGET',...ids.map(item=>`digivated:submission:guest-maker:${item}`)]).catch(()=>[])]);
 return ids.flatMap((item,index)=>{try{const record=JSON.parse(records[index]);if(!record)return[];const maker=record.accountId||(UUID.test(String(links?.[index]||''))?links[index]:'')||(UUID.test(String(guests?.[index]||''))?guests[index]:'');return maker?[{record,maker}]:[];}catch{return[];}});
}
/** A saved profile with some details changed, or what is wrong with them. */
export function changedProfile(before,changes){
 const body={...before,...changes},text=field=>String(body[field]||'').trim();
 const name=text('name'),bio=text('bio'),website=text('website'),social=text('social');
 if(name.length<2||name.length>60||bio.length>240||website.length>300||website&&!safeUrl(website)||social.length>300||social&&!safeUrl(social))return {status:400,error:'Check the name (2 to 60 characters), bio (up to 240) and links.'};
 const extra=profileExtras(body);if(extra.error)return {status:400,error:extra.error};
 if(!Object.hasOwn(before,'socialLinks'))delete extra.fields.socialLinks;
 const profile={...before,name,bio,website:website?safeUrl(website):'',social:social?safeUrl(social):'',...extra.fields,updatedAt:new Date().toISOString()};
 return {profile};
}
/** Changes only the given details of a saved profile, for AI apps. The photo, handle and visibility stay as they are. */
export async function editProfile(redis,id,changes){
 const previous=await redis(['GET',key(id)]);let before=null;try{before=previous?JSON.parse(previous):null;}catch{}
 if(!before?.name)return {status:409,error:'This account has no profile yet.'};
 const next=changedProfile(before,changes);if(next.error)return next;
 const {profile}=next;
 // Never overwrite a profile saved somewhere else in the meantime.
 const saved=await redis(['EVAL',`if (redis.call('GET',KEYS[1]) or '')~=ARGV[1] then return 0 end
redis.call('SET',KEYS[1],ARGV[2]);return 1`,1,key(id),previous,JSON.stringify(profile)]);
 return Number(saved)===1?{profile}:{status:409,error:'The profile changed while it was being saved. Try again.'};
}
// Resolve public launch ownership once per response; no profile records are changed.
async function creatorDisplays(redis, ids, profiles) {
 if(!ids.length)return new Map();
 const launches=await makersOfLaunches(redis).catch(()=>[]);
 const projects=new Map();
 for(const {record,maker} of launches){
  if(!ids.includes(maker))continue;
  const project=projectPublic(record);if(!project)continue;
  if(!projects.has(maker))projects.set(maker,[]);
  projects.get(maker).push(project);
 }
 return new Map(ids.map((id,index)=>[id,creatorDisplayDetails(id,profiles[index]||{},projects.get(id)||[])]));
}
export function makeCreatorProfileHandler(deps={}){
 return async(req,res)=>{
  res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','private, no-store');res.setHeader('Vercel-CDN-Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  const send=(code,body)=>{res.statusCode=code;res.end(JSON.stringify(body));};
  const sendLogo=image=>{const {bytes,type}=imageBytes(image);res.setHeader('Content-Type',type);res.statusCode=200;return res.end(bytes);};
  try{
   const env=deps.env||process.env,url=new URL(req.url,'https://digivated.com');
   if(!deps.redis&&!env.SUBMISSIONS_REDIS_REST_TOKEN)return send(503,{error:'Profiles are temporarily unavailable.'});
   const redis=deps.redis||redisClient(env);
   if(req.method==='GET'&&url.searchParams.get('logo')){
    const id=url.searchParams.get('logo');if(!UUID.test(id))return send(404,{error:'Logo not found.'});
    const raw=await redis(['GET',key(id)]);if(!raw)return send(404,{error:'Logo not found.'});
    const profile=JSON.parse(raw);
    if(!isPublicProfile(profile)){const owner=req.headers.authorization?await(deps.verifyAccount||verifiedAccount)(req,env,deps.fetcher||fetch):null;if(owner?.id!==id)return send(404,{error:'Logo not found.'});}
    const image=await redis(['GET',logoKey(id)]);if(!image)return send(404,{error:'Logo not found.'});
    // Public photos repeat on every page, so a visitor's own browser may keep one for ten minutes.
    // The CDN still never stores them, and a private profile's photo is never kept anywhere.
    if(isPublicProfile(profile))res.setHeader('Cache-Control','private, max-age=600');
    return sendLogo(image);
   }
   if(req.method==='GET'&&url.searchParams.get('action')==='discover'){
    const offset=Number(url.searchParams.get('offset')||0);
    if(!Number.isInteger(offset)||offset<0||offset>50000)return send(400,{error:'Invalid page.'});
    const ids=await redis(['ZREVRANGE',publicIndex,offset,offset+99]);
    const rows=ids.length?await redis(['MGET',...ids.map(key)]):[];
    const roles=ids.length?await readRoles(redis,ids).catch(()=>new Map()):new Map();
    // Each person's real address (/creator/name), so links skip the /creator?id= redirect.
    const slugs=ids.length?await loadCreatorSlugMap(redis).then(index=>index.map).catch(()=>null):null;
    const displays=await creatorDisplays(redis,ids,rows.map(raw=>{try{return JSON.parse(raw);}catch{return null;}}));
    const creators=rows.flatMap((raw,index)=>{try{const p=JSON.parse(raw);return isPublicProfile(p)&&!UNLISTED_FROM_PEOPLE.has(ids[index])?[{id:ids[index],name:p.name,...(slugs?.has(ids[index])?{path:creatorPath({id:ids[index],name:p.name},slugs)}:{}),...(/^[a-z0-9_-]{1,40}$/i.test(p.handle||'')?{handle:p.handle}:{}),bio:displays.get(ids[index]).bio,headline:String(displays.get(ids[index]).headline||'').slice(0,80),role:roles.get(ids[index])||'maker',logoUrl:displays.get(ids[index]).logoUrl,...contactSummary(displays.get(ids[index]))}]:[];}catch{return[];}});
    return send(200,{creators,...(ids.length===100?{next:offset+100}:{})});
   }
   if(req.method==='GET'&&url.searchParams.get('action')==='posts'){
    const parent=url.searchParams.get('parent'),author=url.searchParams.get('author'),single=url.searchParams.get('post'),saved=url.searchParams.get('saved')==='1',followingOnly=url.searchParams.get('following')==='1',offset=Number(url.searchParams.get('offset')||0);
    if(parent&&!UUID.test(parent)||author&&!UUID.test(author)||single&&!UUID.test(single)||!Number.isInteger(offset)||offset<0||offset>1000)return send(400,{error:'Invalid feed request.'});
    const viewer=req.headers.authorization?await(deps.verifyAccount||verifiedAccount)(req,env,deps.fetcher||fetch):null;
    if((saved||followingOnly)&&!viewer)return send(401,{error:'Sign in to see your feed.'});
    if(followingOnly&&(saved||parent||author||single))return send(400,{error:'Choose one feed view.'});
    const index=parent?`digivated:creator:replies:${parent}`:author?`digivated:creator:author:${author}`:postIndex;
    const savedIds=saved?await redis(['SMEMBERS',savedKey(viewer.id)]):null;
    let ids,nextOffset=null;
    if(followingOnly){
     const followed=new Set(await redis(['SMEMBERS',`digivated:creator:following:${viewer.id}`]));followed.add(viewer.id);
     ids=[];let cursor=offset,scanned=0,exhausted=false;
     while(ids.length<20&&scanned<200&&cursor<=1000){
      const batch=await redis(['ZREVRANGE',postIndex,cursor,Math.min(cursor+49,1000)]);
      if(!batch.length){exhausted=true;break;}
      const raws=await redis(['MGET',...batch.map(postKey)]),start=cursor;
      for(let i=0;i<batch.length&&ids.length<20;i++){
       cursor++;scanned++;
       try{const post=JSON.parse(raws[i]);if(!post.hidden&&followed.has(post.authorId))ids.push(batch[i]);}catch{}
      }
      if(batch.length<50&&cursor-start===batch.length)exhausted=true;
      if(exhausted)break;
     }
     nextOffset=exhausted||cursor>1000?null:cursor;
    }else{
     ids=single?[single]:saved?(savedIds||[]).slice(offset,offset+50):await redis(['ZREVRANGE',index,offset,offset+49]);
     nextOffset=ids.length===50?offset+50:null;
    }
    const raws=ids.length?await redis(['MGET',...ids.map(postKey)]):[];
    const posts=raws.filter(Boolean).flatMap(raw=>{try{const post=JSON.parse(raw);return !post.hidden&&(!author||post.authorId===author)?[post]:[];}catch{return[];}});
    const authorIds=[...new Set(posts.map(post=>post.authorId))];
    const profiles=authorIds.length?await redis(['MGET',...authorIds.map(key)]):[];
    const people=new Map(authorIds.map((id,i)=>{try{return[id,JSON.parse(profiles[i])];}catch{return[id,null];}}));
    const displays=await creatorDisplays(redis,authorIds,authorIds.map(id=>people.get(id)));
    const viewerSaved=viewer?new Set(savedIds||await redis(['SMEMBERS',savedKey(viewer.id)])):new Set();
    const publicPosts=posts.filter(post=>isPublicProfile(people.get(post.authorId)));
    const enriched=await Promise.all(publicPosts.map(async post=>({id:post.id,body:post.body,media:post.media&&env.COMMUNITY_SUPABASE_URL?{type:post.media.type,url:mediaUrl(env,post.media.path)}:null,createdAt:post.createdAt,parentId:post.parentId||null,replies:post.replies||0,likes:Number(await redis(['SCARD',likeKey(post.id)]))||0,liked:viewer?Number(await redis(['SISMEMBER',likeKey(post.id),viewer.id]))===1:false,saved:viewerSaved.has(post.id),author:{id:post.authorId,name:people.get(post.authorId).name,logoUrl:displays.get(post.authorId).logoUrl}})));
    return send(200,{posts:saved?enriched.sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)):enriched,next:nextOffset});
   }
   // Which of these authors does the signed-in viewer follow? Lets comments and thread pages show the right button.
   if(req.method==='GET'&&url.searchParams.get('action')==='follow-status'){
    const viewer=req.headers.authorization?await(deps.verifyAccount||verifiedAccount)(req,env,deps.fetcher||fetch).catch(()=>null):null;
    if(!viewer)return send(401,{error:'Sign in to see who you follow.'});
    const ids=[...new Set(String(url.searchParams.get('ids')||'').split(',').filter(item=>UUID.test(item)))].slice(0,60);
    const mine=new Set(await redis(['SMEMBERS',`digivated:creator:following:${viewer.id}`])||[]);
    return send(200,{following:ids.filter(item=>mine.has(item))});
   }
   // Followers / following lists for a public profile, with the viewer's follow state for each person.
   if(req.method==='GET'&&url.searchParams.get('action')==='connections'){
    const id=String(url.searchParams.get('id')||''),type=url.searchParams.get('type');
    if(!UUID.test(id)||!['followers','following'].includes(type))return send(400,{error:'Choose a profile.'});
    const owner=await redis(['GET',key(id)]);let ownerProfile=null;try{ownerProfile=owner?JSON.parse(owner):null;}catch{}
    if(!isPublicProfile(ownerProfile))return send(404,{error:'Profile not found.'});
    const members=(await redis(['SMEMBERS',`digivated:creator:${type}:${id}`])||[]).filter(item=>UUID.test(item)).slice(0,200);
    const raws=members.length?await redis(['MGET',...members.map(key)]):[];
    const viewer=req.headers.authorization?await(deps.verifyAccount||verifiedAccount)(req,env,deps.fetcher||fetch).catch(()=>null):null;
    const mine=viewer?new Set(await redis(['SMEMBERS',`digivated:creator:following:${viewer.id}`])||[]):new Set();
    const roles=await readRoles(redis,members);
    const displays=await creatorDisplays(redis,members,raws.map(raw=>{try{return JSON.parse(raw);}catch{return null;}}));
    const people=members.flatMap((member,index)=>{try{const p=JSON.parse(raws[index]);return isPublicProfile(p)?[{id:member,name:String(p.name||'Member').slice(0,60),headline:String(displays.get(member).headline||'').slice(0,80),logoUrl:displays.get(member).logoUrl,role:roles.get(member)||'maker',following:mine.has(member),self:viewer?.id===member}]:[];}catch{return[];}})
     .sort((a,b)=>a.name.localeCompare(b.name)).slice(0,100);
    return send(200,{people,total:members.length});
   }
   if(req.method==='GET'&&url.searchParams.get('action')==='handle'){
    const handle=normalizeHandle(url.searchParams.get('h'));
    const viewer=req.headers.authorization?await(deps.verifyAccount||verifiedAccount)(req,env,deps.fetcher||fetch).catch(()=>null):null;
    const problem=accountHandleProblem(handle,viewer);
    if(problem)return send(200,{handle,available:false,reason:problem});
    const owner=await handleOwner(redis,handle);
    if(!owner)return send(200,{handle,available:true});
    return viewer?.id===owner?send(200,{handle,available:true,mine:true}):send(200,{handle,available:false,reason:'That handle is taken.'});
   }
   if(req.method==='GET'&&url.searchParams.get('id')){
    const id=url.searchParams.get('id');if(!UUID.test(id))return send(404,{error:'Profile not found.'});
    const raw=await redis(['GET',key(id)]);if(!raw)return send(404,{error:'Profile not found.'});
    const profile=JSON.parse(raw);if(UUID.test(String(profile.mergedInto||'')))return send(200,{movedTo:profile.mergedInto});if(!isPublicProfile(profile))return send(404,{error:'Profile not found.'});
    const projects=(await makersOfLaunches(redis)).flatMap(({record,maker})=>maker===id?[projectPublic(record)].filter(Boolean):[]).slice(0,30);
    const followers=Number(await redis(['SCARD',`digivated:creator:followers:${id}`]))||0;
    const viewer=req.headers.authorization?await(deps.verifyAccount||verifiedAccount)(req,env,deps.fetcher||fetch):null;
    const following=viewer&&viewer.id!==id?Number(await redis(['SISMEMBER',`digivated:creator:followers:${id}`,viewer.id]))===1:false;
    const reputation = env.DIGIVATED_REPUTATION === '1'
      ? (await readPublicReputations(redis, [id]).catch(() => new Map())).get(id) : null;
    const followingCount=Number(await redis(['SCARD',`digivated:creator:following:${id}`]))||0;
    const role=(await readRoles(redis,[id])).get(id)||'maker';
    const display=creatorDisplayDetails(id,profile,projects);
    const badges=await earnedMakerBadges(redis,id,projects);
    const connected=shownConnected(await readConnected(redis,id),{...display,socialLinks:profile.socialLinks});
    return send(200,{profile:{...(reputation ? { reputation } : {}),...(Object.keys(connected).length?{connected}:{}),name:profile.name,handle:String(profile.handle||''),bio:display.bio,website:display.website,social:display.social||'',...publicExtras(display),role,...(profile.guest?{claimable:true}:{}),joinedAt:profile.createdAt||profile.updatedAt||'',logoUrl:display.logoUrl,id},projects,followers,followingCount,following,ownProfile:viewer?.id===id,badges});
   }
   if(!['GET','POST'].includes(req.method))return send(405,{error:'Method not allowed.'});
   const account=await(deps.verifyAccount||verifiedAccount)(req,env,deps.fetcher||fetch);if(!account)return send(401,{error:'Sign in to manage your profile.'});
   if(req.method==='GET'&&url.searchParams.get('action')==='avatar'){
    const image=await redis(['GET',logoKey(account.id)]);
    if(!image){res.statusCode=204;return res.end();}
    return sendLogo(image);
   }
   if(req.method==='GET'&&url.searchParams.get('action')==='provider-photo'){
    // The picture from the account they signed in with, offered on the profile step. Nothing is saved here.
    if(!account.photoUrl)return send(200,{image:''});
    try{const image=await(deps.readImage||readPublicImage)(account.photoUrl);return send(200,{image:`data:${image.type};base64,${image.data}`});}catch{return send(200,{image:''});}
   }
   if(req.method==='GET'&&url.searchParams.get('action')==='feed'){
    const following=await redis(['SMEMBERS',`digivated:creator:following:${account.id}`]);
    if(!following.length)return send(200,{items:[]});
    const followSet=new Set(following);
    const items=(await makersOfLaunches(redis)).flatMap(({record,maker})=>followSet.has(maker)?[projectPublic(record)].filter(Boolean):[]).slice(0,20);
    return send(200,{items});
   }
   if(req.method==='GET'){
    const raw=await redis(['GET',key(account.id)]);
    if(raw){try{const saved=JSON.parse(raw);if(isPublicProfile(saved))await redis(['ZADD',publicIndex,Date.parse(saved.updatedAt)||Date.now(),account.id]);}catch{}}
    let chosenRole=await redis(['GET',roleKey(account.id)]).catch(()=>null);
    if(!ROLES.includes(chosenRole)){
     const launched=(await makersOfLaunches(redis).catch(()=>[])).some(({maker})=>maker===account.id);
     if(launched){await redis(['SET',roleKey(account.id),'maker','NX']).catch(()=>null);chosenRole=await redis(['GET',roleKey(account.id)]).catch(()=>'maker')||'maker';}
    }
    return send(200,{profile:raw?JSON.parse(raw):{name:'',bio:'',website:'',social:'',public:true},id:account.id,role:ROLES.includes(chosenRole)?chosenRole:null,connected:await readConnected(redis,account.id),oneTap:oneTapNow(env),followers:Number(await redis(['SCARD',`digivated:creator:followers:${account.id}`]))||0,following:Number(await redis(['SCARD',`digivated:creator:following:${account.id}`]))||0,followingIds:await redis(['SMEMBERS',`digivated:creator:following:${account.id}`])});
   }
   if(req.headers.origin!=='https://digivated.com'||req.headers['sec-fetch-site']==='cross-site'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(403,{error:'Open your account on Digivated.'});
   const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
   if(url.searchParams.get('action')==='media-ticket'){
    const type=String(body?.type||''),size=Number(body?.size),format=MEDIA_TYPES[type];
    if(!format||!Number.isInteger(size)||size<12||size>format.max)return send(400,{error:'Choose an image under 3 MB or an MP4/WebM video under 12 MB.'});
    const profile=await redis(['GET',key(account.id)]);if(!isPublicProfile(profile&&JSON.parse(profile)))return send(403,{error:'Add a display name to your profile before uploading.'});
    if(!env.COMMUNITY_SUPABASE_URL||!env.COMMUNITY_SUPABASE_SECRET_KEY)return send(503,{error:'Media uploads are temporarily unavailable.'});
    const count=Number(await redis(['EVAL',"local n=redis.call('INCR',KEYS[1]);if n==1 then redis.call('EXPIRE',KEYS[1],3600) end;return n",1,`digivated:creator:uploads:${account.id}`]));
    if(count>12)return send(429,{error:'You reached the hourly upload limit.'});
    const path=`${account.id}/${randomUUID()}.${format.ext}`;
    const client=deps.storageClient||createClient(env.COMMUNITY_SUPABASE_URL,env.COMMUNITY_SUPABASE_SECRET_KEY,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}});
    const {data,error}=await client.storage.from('creator-media').createSignedUploadUrl(path);
    if(error||!data?.token)return send(503,{error:'Could not prepare your upload. Try again.'});
    await redis(['SET',`digivated:creator:pending-media:${path}`,JSON.stringify({type,size}), 'EX',3600]);
    return send(200,{path,token:data.token});
   }
   if(url.searchParams.get('action')==='react'){
    const id=String(body?.id||''),kind=body?.kind;if(!UUID.test(id)||!['like','save'].includes(kind))return send(400,{error:'Choose a post and action.'});
    const raw=await redis(['GET',postKey(id)]),post=raw?JSON.parse(raw):null,profile=post?await redis(['GET',key(post.authorId)]):null;
    if(!post||post.hidden||!profile||!isPublicProfile(JSON.parse(profile)))return send(404,{error:'Post not found.'});
    const count=Number(await redis(['EVAL',REACT,2,postKey(id),kind==='like'?likeKey(id):savedKey(account.id),kind==='like'?account.id:id]));
    if(count<0)return send(404,{error:'Post not found.'});
    const active=Number(await redis(['SISMEMBER',kind==='like'?likeKey(id):savedKey(account.id),kind==='like'?account.id:id]))===1;
    return send(200,{active,...(kind==='like'?{likes:count}:{})});
   }
   if(url.searchParams.get('action')==='post'){
    const profileRaw=await redis(['GET',key(account.id)]),profile=profileRaw?JSON.parse(profileRaw):null;
    if(!isPublicProfile(profile))return send(403,{error:'Add a display name to your profile before posting.'});
    const content=String(body?.body||'').trim(),parentId=body?.parentId||null;
    if(content.length<2||content.length>280||/[\u0000-\u001f\u007f]/.test(content)||hasLink(content))return send(400,{error:'Write 2–280 characters without links. Share project links through your profile.'});
    if(parentId){if(!UUID.test(parentId))return send(400,{error:'This conversation is unavailable.'});const parentRaw=await redis(['GET',postKey(parentId)]),parent=parentRaw?JSON.parse(parentRaw):null,parentProfile=parent?await redis(['GET',key(parent.authorId)]):null;if(!parent||parent.hidden||parent.parentId||!parentProfile||!isPublicProfile(JSON.parse(parentProfile)))return send(400,{error:'This conversation is unavailable.'});}
    let media=null;
    if(body?.mediaPath){const path=String(body.mediaPath);if(!new RegExp(`^${account.id}/[a-f0-9-]{36}\\.(?:jpg|png|webp|mp4|webm)$`,'i').test(path))return send(400,{error:'Choose media from your own upload.'});const pending=await redis(['GET',`digivated:creator:pending-media:${path}`]);if(!pending)return send(400,{error:'This upload expired. Choose your file again.'});const expected=JSON.parse(pending),format=MEDIA_TYPES[expected.type];if(!format||!env.COMMUNITY_SUPABASE_URL||!env.COMMUNITY_SUPABASE_SECRET_KEY)return send(503,{error:'Media is unavailable.'});const client=deps.storageClient||createClient(env.COMMUNITY_SUPABASE_URL,env.COMMUNITY_SUPABASE_SECRET_KEY,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}}),result=await client.storage.from('creator-media').info(path);if(result.error||!result.data||result.data.size>format.max||result.data.size<12||result.data.contentType!==expected.type)return send(400,{error:'Upload could not be verified. Choose the file again.'});media={path,type:expected.type};}
    const hash=createHash('sha256').update(content.toLowerCase()).digest('hex');
    const rate=Number(await redis(['EVAL',postRate,3,`digivated:creator:rate:${account.id}`,`digivated:creator:daily:${account.id}`,`digivated:creator:duplicate:${account.id}:${hash}`]));
    if(rate)return send(429,{error:rate===1?'Wait a moment before posting again.':rate===2?'You reached today’s posting limit.':'You already shared this recently.'});
    const id=randomUUID(),createdAt=new Date().toISOString(),post={id,authorId:account.id,body:content,media,createdAt,parentId,replies:0};
    await redis(['SET',postKey(id),JSON.stringify(post)]);
    if(media)await redis(['DEL',`digivated:creator:pending-media:${media.path}`]);
    await redis(['ZADD',parentId?`digivated:creator:replies:${parentId}`:postIndex,Date.now(),id]);
    if(!parentId)await redis(['ZADD',`digivated:creator:author:${account.id}`,Date.now(),id]);
    if(parentId){const raw=await redis(['GET',postKey(parentId)]);if(raw){const parent=JSON.parse(raw);parent.replies=(parent.replies||0)+1;await redis(['SET',postKey(parentId),JSON.stringify(parent)]);}}
    const display=(await creatorDisplays(redis,[account.id],[profile])).get(account.id);
    return send(201,{post:{...post,media:media?{type:media.type,url:mediaUrl(env,media.path)}:null,author:{id:account.id,name:profile.name,logoUrl:display.logoUrl}}});
   }
   if(url.searchParams.get('action')==='delete-post'){
    const id=String(body?.id||'');if(!UUID.test(id))return send(400,{error:'Choose a post.'});
    const raw=await redis(['GET',postKey(id)]);if(!raw)return send(404,{error:'Post not found.'});
    const post=JSON.parse(raw);if(post.authorId!==account.id)return send(403,{error:'You can only remove your own posts.'});
    post.hidden=true;await redis(['SET',postKey(id),JSON.stringify(post)]);
    if(post.media?.path&&env.COMMUNITY_SUPABASE_URL&&env.COMMUNITY_SUPABASE_SECRET_KEY){try{const client=deps.storageClient||createClient(env.COMMUNITY_SUPABASE_URL,env.COMMUNITY_SUPABASE_SECRET_KEY,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}});await client.storage.from('creator-media').remove([post.media.path]);}catch{}}
    return send(200,{removed:true});
   }
   if(url.searchParams.get('action')==='logo'){
    const {bytes}=imageBytes(body?.image);
    if(bytes.length>180000)return send(400,{error:'Choose a smaller logo image.'});
    const previous=await redis(['GET',key(account.id)]);if(!previous)return send(400,{error:'Save your profile before uploading a logo.'});
    const profile={...JSON.parse(previous),hasLogo:true,updatedAt:new Date().toISOString()};
    await redis(['SET',logoKey(account.id),body.image]);await redis(['SET',key(account.id),JSON.stringify(profile)]);
    return send(200,{logoUrl:`/api/creator-profile?logo=${account.id}`});
   }
   if(url.searchParams.get('action')==='connect'){const done=await connectSocial({redis,account,body,authorization:req.headers.authorization,env,fetcher:deps.fetcher||fetch});return send(done.code,done.body);}
   if(url.searchParams.get('action')==='social'){const done=await setSocial({redis,account,body});return send(done.code,done.body);}
   if(url.searchParams.get('action')==='role'){
    const role=String(body?.role||'');if(!ROLES.includes(role))return send(400,{error:'Choose Maker or Browser.'});
    await redis(['SET',roleKey(account.id),role]);
    return send(200,{role});
   }
   if(url.searchParams.get('action')==='follow'){
    const id=String(body?.id||'');if(!UUID.test(id)||id===account.id||!['follow','unfollow'].includes(body?.operation))return send(400,{error:'Choose a valid creator.'});
    const followers=await redis(['EVAL',FOLLOW,3,`digivated:creator:followers:${id}`,`digivated:creator:following:${account.id}`,key(id),body.operation,account.id,id]);
    if(Number(followers)>=0&&body.operation==='follow'&&!JSON.parse(await redis(['GET',key(id)])||'{}').guest)await addNotification(redis,{recipientId:id,type:'follow',actorId:account.id}).catch(()=>{});
    return followers===-1?send(404,{error:'Creator profile not found.'}):send(200,{following:body.operation==='follow',followers:Number(followers)});
   }
   if(url.searchParams.get('action')==='claim'){
    // The profile step after sign-up and before a first launch: a photo, a name and one @handle.
    // A bio, link and @socials are optional. Anything left out keeps what the profile already has.
    const wanted=normalizeHandle(body?.handle),problem=accountHandleProblem(wanted,account);
    if(problem)return send(400,{error:problem});
    const previous=await redis(['GET',key(account.id)]);let before={};try{before=previous?JSON.parse(previous):{};}catch{}
    if(!before.name)before=withConnected(before,await readConnected(redis,account.id));
    const photo=photoFrom(body,before);if(photo.error)return send(400,{error:photo.error});
    const bio=String(body?.bio||'').trim(),site=String(body?.website||'').trim();
    if(bio.length>240||site.length>300||site&&!safeUrl(site))return send(400,{error:'Check your bio and link.'});
    const tries=Number(await redis(['EVAL',"local n=redis.call('INCR',KEYS[1]);if n==1 then redis.call('EXPIRE',KEYS[1],86400) end;return n",1,`digivated:creator:handle-claims:${account.id}`]));
    if(tries>12)return send(429,{error:'You changed your handle too many times today. Try again tomorrow.'});
    const socials=body?.socials===undefined?{}:mergeSocials(before,body.socials);
    if(socials.error)return send(400,{error:socials.error});
    const name=String(body?.name||'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,60)||String(before.name||'').trim()||wanted;
    if(!await claimHandle(redis,account.id,wanted,String(before.handle||'')))return send(409,{error:'That handle is taken.'});
    const now=new Date().toISOString();
    const profile={...before,name,...(Object.hasOwn(body,'headline')?{headline:clip(body.headline,80)}:{}),bio:bio||String(before.bio||''),website:site?safeUrl(site):String(before.website||''),social:socials.social??String(before.social||''),
      ...(socials.socialLinks?{socialLinks:socials.socialLinks}:{}),...(socials.github!==undefined?{github:socials.github}:{}),handle:wanted,
      public:before.public===false?false:true,hasLogo:true,createdAt:before.createdAt||now,updatedAt:now};
    if(photo.image)await redis(['SET',logoKey(account.id),photo.image]);
    await redis(['SET',key(account.id),JSON.stringify(profile)]);
    if(profile.public)await redis(['ZADD',publicIndex,Date.now(),account.id]);
    return send(200,{profile,id:account.id,handle:wanted});
   }
   const name=String(body?.name||'').trim(),bio=String(body?.bio||'').trim(),website=String(body?.website||'').trim(),social=String(body?.social||'').trim();
   if(name.length<2||name.length>60||bio.length>240||website.length>300||website&&!safeUrl(website)||social.length>300||social&&!safeUrl(social))return send(400,{error:'Check your name, bio and links.'});
   // Optional profile details. Missing fields stay empty, so older profiles keep working.
   const extra=profileExtras(body);if(extra.error)return send(400,{error:extra.error});
   const previous=await redis(['GET',key(account.id)]);
   let before={};try{before=previous?JSON.parse(previous):{};}catch{}
   if(url.searchParams.get('action')==='setup'){
    if(!needsSetup(before))return send(409,{error:'Use your dashboard to edit an existing profile.'});
    const now=new Date().toISOString();
    const profile={name,bio,website:website?safeUrl(website):'',social:String(before.social||''),...(before.socialLinks?{socialLinks:before.socialLinks}:{}),...(before.github?{github:before.github}:{}),...(before.handle?{handle:before.handle}:{}),public:true,hasLogo:false,createdAt:before.createdAt||now,updatedAt:now};
    // Do not overwrite a profile saved in a different tab while setup was open.
    const saved=await redis(['EVAL',`
      if (redis.call('GET',KEYS[1]) or '')~=ARGV[1] then return 0 end
      redis.call('SET',KEYS[1],ARGV[2])
      redis.call('ZADD',KEYS[2],ARGV[3],ARGV[4])
      return 1`,2,key(account.id),publicIndex,previous||'',JSON.stringify(profile),Date.now(),account.id]);
    return Number(saved)===1?send(200,{profile,id:account.id}):send(409,{error:'Your profile changed. Open your dashboard.'});
   }
   const photo=photoFrom(body,before);if(photo.error)return send(400,{error:photo.error});
   if(!Object.hasOwn(extra.fields,'socialLinks')&&Array.isArray(before.socialLinks))extra.fields.socialLinks=before.socialLinks;
   // Forms that predate the contact email (or leave it out) keep the saved one.
   if(!Object.hasOwn(body||{},'email'))extra.fields.email=String(before.email||'');
   let handle=String(before.handle||'');
   if(Object.hasOwn(body||{},'handle')&&normalizeHandle(body.handle)&&normalizeHandle(body.handle)!==handle){
    const wanted=normalizeHandle(body.handle),problem=accountHandleProblem(wanted,account);
    if(problem)return send(400,{error:problem});
    if(!await claimHandle(redis,account.id,wanted,handle))return send(409,{error:'That handle is taken.'});
    handle=wanted;
   }
   const profile={name,bio,website:website?safeUrl(website):'',social:social?safeUrl(social):'',...extra.fields,...(handle?{handle}:{}),public:true,hasLogo:true,createdAt:before.createdAt||before.updatedAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
   if(photo.image)await redis(['SET',logoKey(account.id),photo.image]);
   await redis(['SET',key(account.id),JSON.stringify(profile)]);
   await redis(['ZADD',publicIndex,Date.now(),account.id]);
   return send(200,{profile,id:account.id});
  }catch(error){return send(error?.status||503,{error:error?.status===400?error.message:'Profile could not be loaded or saved. Try again shortly.'});}
 };
}
