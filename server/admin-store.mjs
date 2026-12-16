import { withCardProfiles } from './card-profiles.mjs';
import { projectCategory, isAiListing } from '../src/lib/project-taxonomy.mjs';
import { projectPathFor } from '../src/lib/public-slug.mjs';
import { forgetProjectSlugs, loadProjectSlugMap } from './slug-index.mjs';
import { projectPricingOptions } from '../src/lib/project-pricing.mjs';
import { projectDisplayLogo } from './project-display-logo.mjs';
import { launchFields, pageSlug } from './launch-pages.mjs';
import { freeLaunchAtDate, freeLaunchTime, freeLaunchSchedule } from '../src/lib/launch-calendar.mjs';
import { AdminError } from './admin-auth.mjs';
import { acceptedProjectCategories, resourceCategories, normalizeResourceCategory, safeUrl, statuses } from '../src/data/community.mjs';
import { validateSubmission } from './submissions.mjs';
// The owner's original picks, verified against live records on 2026-10-15.
// Only existing approved records can be displayed. No records or view totals are seeded.
const originalPicks = new Set(['03e617c5-4841-43d1-8096-5fe4a556d053','141a4936-ebfa-4051-bdc8-31f0ad8dc74f']);
export const isDigivatedPick = record => ['approved','featured'].includes(record.status) && (typeof record.pickOverride === 'boolean' ? record.pickOverride : record.pick === true || originalPicks.has(record.id));
export const packetId = 'ui-ux-prompt-packet';
export const validId = id => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,99}$/.test(id);
export const storageKey = (kind, id) => kind === 'submission' ? `digivated:submission:${id}` : `digivated:${kind}:${id}`;
export const indexKey = kind => kind === 'submission' ? 'digivated:submissions' : `digivated:${kind}s`;
export function text(value, name, max, required = true) {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) throw new AdminError(400, `Check ${name}.`);
  return value.trim();
}
function imageValue(value) {
  if (!value) return '';
  try { return validateSubmission({ creator: 'Owner', email: 'owner@example.com', name: 'Image validation', url: 'https://example.com', description: 'Only used to validate an uploaded image.', category: 'Other', consent: true, image: value }).image; }
  catch { throw new AdminError(400, 'Use a JPG, PNG, or WebP image up to 500 KB.'); }
}
export function validateEdit(kind, input, previous) {
  if (!['submission', 'resource', 'product'].includes(kind)) throw new AdminError(400, 'Invalid content type.');
  if (!validId(input.id) || (kind === 'product' && input.id === packetId)) throw new AdminError(400, 'This product is protected or the identifier is invalid.');
  const revision = previous?.revision || 0;
  if (!Number.isInteger(input.revision) || input.revision !== revision) throw new AdminError(409, 'This item changed elsewhere. Reload it before saving.');
  const now = new Date().toISOString();
  let record;
  if (kind === 'submission') {
    if (!previous || previous.consent !== true) throw new AdminError(400, 'A submission with permission is required.');
    if (!statuses.includes(input.status) || !acceptedProjectCategories.includes(input.category)) throw new AdminError(400, 'Choose a valid status and category.');
    if (input.status === 'featured' && !['approved', 'featured'].includes(previous.status)) throw new AdminError(400, 'Approve this project before featuring it.');
    const socialUrl = text(input.socialUrl, 'creator profile URL', 500, false);
    record = { ...previous, name: text(input.name, 'project name', 120), creator: text(input.creator, 'creator', 100), description: text(input.description, 'description', 600), category: input.category, status: input.status, reviewFeedback: text(input.reviewFeedback ?? previous.reviewFeedback ?? '', 'private review feedback', 1500, false), pickOverride: input.pick === true, pick: input.pick === true && ['approved', 'featured'].includes(input.status), socialUrl: socialUrl ? safeUrl(socialUrl) : '', url: safeUrl(text(input.url, 'project URL', 500)) };
    if (input.launchAt !== undefined && input.launchAt !== '' && record.launch?.kind === 'free' && previous.status === 'pending' && record.status === 'pending') {
      const scheduledAt = freeLaunchAtDate(input.launchAt);
      if (!scheduledAt) throw new AdminError(400, 'Choose a date for the launch date.');
      if (Date.parse(scheduledAt) !== freeLaunchTime(previous)) {
        if (Date.parse(scheduledAt) <= Date.now()) throw new AdminError(400, 'Choose a launch date in the future.');
        record.launch = { ...record.launch, scheduledAt, scheduledTimestamp: Date.parse(scheduledAt) };
      }
    }
    if(record.launch?.kind==='free'&&record.status==='pending'&&record.url!==previous.url){record.launch={...record.launch};delete record.launch.badgeVerifiedAt;delete record.launch.ownerApprovedAt;}
    if (input.approveFreeLaunch === true) {
      if (previous.status !== 'pending' || record.status !== 'pending' || record.launch?.kind !== 'free' || record.promotion || !(freeLaunchTime(record) > Date.now())) throw new AdminError(400, 'Only a pending free launch with a future launch date can be queued.');
      record.launch = { ...record.launch, ...freeLaunchSchedule(record), ownerApprovedAt: now };
    }
    if (previous.promotion?.requested) {
      const approving = ['approved', 'featured'].includes(input.status);
      if (previous.promotion.included === 'instant-launch' && approving && !previous.promotion.verified) {
        throw new AdminError(400, 'The creator must verify their instant launch payment before publishing.');
      }
      const memberIncluded = previous.promotion.included === 'founding-membership' && typeof previous.promotion.memberSaleId === 'string';
      const verified = (memberIncluded && approving) || (previous.promotion.included === 'instant-launch' || input.promotionVerified === undefined ? previous.promotion.verified === true : input.promotionVerified === true);
      record.promotion = {...previous.promotion, verified};
      if (verified && !previous.promotion.verified) record.promotion.verifiedAt = now;
      if (!verified) delete record.promotion.verifiedAt;
      if (['approved','featured'].includes(record.status) && !verified) throw new AdminError(400,'Verify this Digivated promo purchase in Stripe before publishing. Match the checkout email and order reference; confirm the payment is valid and not refunded.');
    }
    if (!record.url || (socialUrl && !record.socialUrl) || record.description.length < 20) throw new AdminError(400, 'Check the project description and links.');
    // Pricing changes only when the editor sends it (owner listing edits). Admin saves keep the stored value.
    if (Object.prototype.hasOwnProperty.call(input, 'pricing')) {
      if (input.pricing && !projectPricingOptions.includes(input.pricing)) throw new AdminError(400, 'Choose a listed pricing option.');
      if (input.pricing) record.pricing = input.pricing; else delete record.pricing;
    }
    if (input.image) record.image = imageValue(input.image);
    if (input.removeImage === true) record.image = '';
    Object.assign(record, launchFields(input, previous));
    if (record.page) record.slug = previous.slug || pageSlug(record);
    if (!['approved','featured'].includes(record.status)) record.pagePublished = false;
    if (!record.publishedAt && !projectPublic(previous) && projectPublic(record)) record.publishedAt = now;
  } else {
    if (!['draft', 'published', 'archived'].includes(input.status)) throw new AdminError(400, 'Choose a valid publishing status.');
    record = { id: input.id, status: input.status, description: text(input.description, 'description', 600), date: previous?.date || now, image: input.removeImage === true ? '' : input.image ? imageValue(input.image) : previous?.image || '' };
    if (kind === 'resource') {
      const category = normalizeResourceCategory(input.category);
      if (!resourceCategories.includes(category)) throw new AdminError(400, 'Choose an article topic.');
      const date = text(input.publishedDate, 'publication date', 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) throw new AdminError(400, 'Use a valid publication date.');
      const readingTime = Number(input.readingTime);
      if (!Number.isInteger(readingTime) || readingTime < 1 || readingTime > 180) throw new AdminError(400, 'Reading time must be 1–180 minutes.');
      const related = text(input.related || '', 'related articles', 1200, false).split(',').map(s => s.trim()).filter(Boolean);
      if (related.length > 10 || related.some(s => !validId(s))) throw new AdminError(400, 'Use up to 10 related article slugs, separated by commas.');
      record = { ...record, title: text(input.title, 'title', 160), category, publishedDate: date, readingTime, content: text(input.content, 'article content', 50000), related };
    } else {
      const url = text(input.url, 'product URL', 500);
      const destination = safeUrl(url) ? new URL(url) : null;
      const protectedPacket = destination && ((['mccovery.gumroad.com', 'digivated.gumroad.com'].includes(destination.hostname) && destination.pathname.replace(/\/$/, '') === '/l/ui-prompt-package') || (['digivated.com', 'digitalpromptpackage.vercel.app', 'digivated.vercel.app'].includes(destination.hostname) && destination.pathname.replace(/\/$/, '') === '/ui-ux-prompt-packet'));
      if (!destination || protectedPacket) throw new AdminError(400, 'Use the existing page for a different product. The UI/UX Prompt Packet is managed separately.');
      record = { ...record, name: text(input.name, 'product name', 120), url: safeUrl(url), label: text(input.label || '', 'product label', 160, false) };
    }
  }
  return { ...record, revision: revision + 1, reviewedAt: now };
}
export function projectPublic(record, slugs) {
  if (!['approved', 'featured'].includes(record.status) || record.consent !== true || (record.promotion?.requested && !record.promotion.verified)) return null;
  // Keep incomplete legacy submissions in their owners' accounts, but off every public surface.
  const destination = safeUrl(record.url);
  if (!record.image || !destination) return null;
  // Readable path from the name. A directory map keeps one bare name; without it the id suffix stays unique.
  return { ...(record.promotion?.verified ? {sponsored:true} : {}), ...(record.plan === 'member' ? {member:true} : record.plan === 'starter' ? {starter:true} : {}), ...(record.submitterRole === 'hunter' ? {hunted:true} : {}), pageUrl: projectPathFor(record, slugs), id: record.id, name: record.name, creator: record.creator, description: record.description, category: projectCategory(record), ...(isAiListing(record) ? { ai: true } : {}), url: destination, socialUrl: safeUrl(record.socialUrl), date: record.date, ...(record.publishedAt ? { publishedAt: record.publishedAt } : {}), ...(projectPricingOptions.includes(record.pricing) ? { pricing: record.pricing } : {}), status: record.status, pick: isDigivatedPick(record), image: projectDisplayLogo(record) };
}
export function contentPublic(kind, record) {
  if (record.status !== 'published') return null;
  const image = record.image ? `/api/content?type=${kind}&image=${record.id}` : '';
  if (kind === 'resource') return { id: record.id, slug: record.id, title: record.title, description: record.description, category: normalizeResourceCategory(record.category), date: record.publishedDate, readingTime: record.readingTime, content: record.content, related: record.related, coverImage: image, url: `/resources/read?slug=${record.id}` };
  return { id: record.id, name: record.name, description: record.description, label: record.label, url: record.url, image };
}
// Compare-and-save and public index update happen in one Redis script.
// Featured status belongs to each submission, so several projects can be featured.
export const SAVE_EDIT = `
local old=redis.call('GET',KEYS[1]); local revision=0
if old then revision=cjson.decode(old).revision or 0 end
if revision~=tonumber(ARGV[1]) then return 0 end
local record=cjson.decode(ARGV[2]); local id=record.id
if ARGV[5]=='submission' and ARGV[3]~='' then
 -- Live projects per owner follow the upload plan: free 1, starter 3, member unlimited.
 local limits={starter=3,member=0}
 local limit=limits[record.plan or 'free'] or 1
 if record.accountId and record.accountId~='' then
  local ok,current=pcall(cjson.decode,redis.call('GET','digivated:account-plan:'..record.accountId) or '')
  if ok and type(current)=='table' and current.plan then
   local other=limits[current.plan] or 1
   if other==0 or (limit~=0 and other>limit) then limit=other end
  end
 end
 local live=0
 for _,otherId in ipairs(redis.call('ZRANGE',KEYS[4],0,-1)) do
  if otherId~=id then
   local raw=redis.call('GET','digivated:submission:'..otherId)
   if raw then
    local other=cjson.decode(raw)
    if other.status=='approved' or other.status=='featured' then
     local sameAccount=record.accountId and record.accountId~='' and record.accountId==other.accountId
     local legacyEmail=(not record.accountId or not other.accountId) and record.email and record.email~='' and other.email and string.lower(record.email)==string.lower(other.email)
     if sameAccount or legacyEmail then live=live+1 end
    end
   end
  end
 end
 if limit>0 and live>=limit then return -2 end
end
if ARGV[5]=='submission' and record.slug then
 local key='digivated:launch-slug:'..record.slug; local owner=redis.call('GET',key)
 if owner and owner~=id then return -1 end
 redis.call('SET',key,id)
end
if KEYS[5] and not redis.call('SET',KEYS[5],id,'NX') then return -3 end
redis.call('SET',KEYS[1],ARGV[2]); redis.call('ZADD',KEYS[2],ARGV[4],id)
if ARGV[3]~='' then redis.call('SET',KEYS[3],ARGV[3]); redis.call('ZADD',KEYS[4],ARGV[4],id)
else redis.call('DEL',KEYS[3]); redis.call('ZREM',KEYS[4],id) end
-- Invalidate warm URL maps on every worker in the same write as publication.
if ARGV[5]=='submission' and ARGV[3]~='' then
 redis.call('SET','digivated:public:slug-version',id..':'..(record.revision or 0))
end
if ARGV[5]=='submission' and record.launch and record.launch.kind=='free' then
 if record.status=='pending' and (record.launch.badgeVerifiedAt or record.launch.ownerApprovedAt or record.launch.planApprovedAt) and record.launch.scheduledTimestamp then redis.call('ZADD','digivated:launch:free',record.launch.scheduledTimestamp,id)
 else redis.call('ZREM','digivated:launch:free',id) end
end
return 1`;
export async function saveRecord(redis, kind, input) {
  if (!validId(input.id)) throw new AdminError(400, 'Invalid identifier.');
  const raw = await redis(['GET', storageKey(kind, input.id)]);
  const record = validateEdit(kind, input, raw ? JSON.parse(raw) : null);
  const projection = kind === 'submission' ? projectPublic(record) : contentPublic(kind, record);
  const result = await redis(['EVAL', SAVE_EDIT, 4, storageKey(kind, input.id), indexKey(kind), `digivated:public:${kind}:${input.id}`, `digivated:public:${kind}s`, input.revision, JSON.stringify(record), projection ? JSON.stringify(projection) : '', Date.parse(record.date), kind]);
  if (result === -2) throw new AdminError(409, 'This owner is at their plan’s live project limit (Free 1, Starter 3). Archive one before publishing another.');
  if (result !== 1) throw new AdminError(409, 'This item changed elsewhere. Reload it before saving.');
  if (kind === 'submission') forgetProjectSlugs(redis);
  return record;
}
const ADMIN_LIST_ROW = `
local function listRow(record)
  record.hasImage = type(record.image) == 'string' and record.image ~= ''
  record.image = nil
  record.content = nil
  record.notes = nil
  record.email = nil
  record.followUpOpen = type(record.ownerFollowUp) == 'table' and record.ownerFollowUp.open == true
  record.ownerFollowUp = nil
  if type(record.promotion) == 'table' then record.promotion.receiptReference = nil end
  record.consentedAt = nil
  record.consentVersion = nil
  record.emailOutreachConsentedAt = nil
  record.emailOutreachConsentVersion = nil
  return cjson.encode(record)
end
`;

export const LIST = `${ADMIN_LIST_ROW}
local ids = redis.call('ZREVRANGE', KEYS[1], ARGV[1], ARGV[2])
local rows = {}
for _, id in ipairs(ids) do
  local raw = redis.call('GET', ARGV[3]..id)
  if raw then table.insert(rows, listRow(cjson.decode(raw))) end
end
return rows`;
export const launchStages = ['review', 'badge', 'scheduled', 'payment', 'spotlight'];

// Used by the queue filter and overview so counts match the records they open.
export const LAUNCH_STAGE_LUA = `
local function launchStage(r)
  if r.status ~= 'pending' then return '' end
  local promotion = type(r.promotion) == 'table' and r.promotion or {}
  if promotion.included == 'instant-launch' and promotion.verified ~= true then return 'payment' end
  if promotion.included == 'founding-membership' then return 'spotlight' end
  local launch = type(r.launch) == 'table' and r.launch or {}
  if launch.kind == 'free' then
    if (type(launch.badgeVerifiedAt) == 'string' and launch.badgeVerifiedAt ~= '') or (type(launch.ownerApprovedAt) == 'string' and launch.ownerApprovedAt ~= '') or type(launch.planApprovedAt) == 'string' then return 'scheduled' end
    return 'badge'
  end
  return 'review'
end
`;

export const OLD_ARCHIVE_LUA = `
local function oldArchive(record)
  return record.status == 'archived' or (record.status == 'pending' and type(record.badgeHold) == 'table')
end
`;

export const badgeFilters = ['verified', 'waiting', 'exception', 'unrecorded'];

export const LIST_FILTERED = `${LAUNCH_STAGE_LUA}${OLD_ARCHIVE_LUA}${ADMIN_LIST_ROW}
local function matches(record, indexedAt)
  local status, stage, query, followUp, scope = ARGV[3], ARGV[4], ARGV[5], ARGV[6], ARGV[7]
  if (scope == 'active' and oldArchive(record)) or (scope == 'archives' and not oldArchive(record)) then return false end
  local age, cutoff = ARGV[10], tonumber(ARGV[11])
  if age and age ~= '' and cutoff then
    local older = indexedAt and indexedAt > 0 and indexedAt < cutoff and launchStage(record) == 'badge'
    if (age == 'older' and not older) or (age == 'current' and older) then return false end
  end
  local live = record.status == 'approved' or record.status == 'featured'
  if status ~= '' and status ~= record.status and not (status == 'live' and live) then return false end
  if stage and stage ~= '' and launchStage(record) ~= stage then return false end
  local badge = ARGV[8]
  if badge and badge ~= '' then
    local launch = type(record.launch) == 'table' and record.launch or {}
    local function recorded(value) return type(value) == 'string' and value ~= '' end
    local status = 'unrecorded'
    if recorded(launch.badgeVerifiedAt) then status = 'verified'
    elseif launch.kind == 'free' then
      if recorded(launch.ownerApprovedAt) or recorded(launch.planApprovedAt) then status = 'exception'
      elseif record.status == 'pending' then status = 'waiting' end
    end
    if status ~= badge then return false end
  end
  if followUp == '1' and (type(record.ownerFollowUp) ~= 'table' or record.ownerFollowUp.open ~= true) then return false end
  if query and query ~= '' then
    for _, field in ipairs({'id', 'name', 'title', 'creator', 'url'}) do
      local value = record[field]
      if type(value) == 'string' and string.find(string.lower(value), string.lower(query), 1, true) then return true end
    end
    return false
  end
  return true
end

local ids = redis.call('ZREVRANGE', KEYS[1], ARGV[1], ARGV[1]+249, 'WITHSCORES')
local rows = {}
local scanned = 0
for i = 1, #ids, 2 do
  local id = ids[i]
  scanned = scanned + 1
  local raw = redis.call('GET', ARGV[2]..id)
  if raw then
    local ok, record = pcall(cjson.decode, raw)
    if ok and type(record) == 'table' and matches(record, tonumber(ids[i+1])) then
      table.insert(rows, listRow(record))
      if #rows == tonumber(ARGV[9] or 25) then break end
    end
  end
end
if #rows == 0 then return '{"rows":[],"scanned":'..scanned..'}' end
return cjson.encode({rows=rows, scanned=scanned})`;
export async function listRecords(redis, kind, offset = 0, status = '', stage = '', query = '', followUp = false, scope = '', badge = '', badgeAge = '') {
  const prefix = kind === 'submission' ? 'digivated:submission:' : `digivated:${kind}:`;
  if (status || stage || query || followUp || scope || badge || badgeAge) {
    const total=Number(await redis(['ZCARD',indexKey(kind)]));
    const items=[];let cursor=offset;
    const cutoff = Date.now() - 14 * 86400_000;
    while(cursor<total&&items.length<25){
      const data=JSON.parse(await redis(['EVAL',LIST_FILTERED,1,indexKey(kind),cursor,prefix,status,stage,query,followUp ? "1" : "0",scope,badge,25-items.length,badgeAge,cutoff]));
      if(!data.scanned)break;
      cursor+=data.scanned;items.push(...data.rows.map(JSON.parse));
    }
    return {items:items.map(r=>kind==='submission'?{...r,pick:isDigivatedPick(r)}:r),next:cursor<total?cursor:null};
  }
  const rows = await redis(['EVAL', LIST, 1, indexKey(kind), offset, offset + 24, prefix]);
  return { items: rows.map(JSON.parse).map(r => kind === 'submission' ? {...r,pick:isDigivatedPick(r)} : r), next: rows.length === 25 ? offset + 25 : null };
}
export async function publicRecords(redis, kind, offset = 0, limit = 100) {
  const ids = await redis(['ZREVRANGE', `digivated:public:${kind}s`, offset, offset + limit - 1]);
  if (!ids.length) return [];
  const [projections, records] = await Promise.all([
    redis(['MGET', ...ids.map(id => `digivated:public:${kind}:${id}`)]),
    redis(['MGET', ...ids.map(id => storageKey(kind, id))]),
  ]);
  let slugs = null;
  if (kind === 'submission') {
    try { slugs = (await loadProjectSlugMap(redis)).map; }
    catch { slugs = null; }
  }
  const source = records.filter((raw, index) => raw && projections[index]).map(JSON.parse);
  const items = source
    .map(record => kind === 'submission' ? projectPublic(record, slugs) : contentPublic(kind, record)).filter(Boolean);
  return kind === 'submission' ? withCardProfiles(redis, source, items) : items;
}


const ARCHIVE_DUPLICATE_PROJECTS = `
local ids=redis.call('ZRANGE',KEYS[1],0,-1)
local winners={}
local duplicates={}
for _,id in ipairs(ids) do
 local raw=redis.call('GET','digivated:submission:'..id)
 if raw then
  local row=cjson.decode(raw)
  if row.accountId and row.accountId~='' and (row.status=='approved' or row.status=='featured') then
   local rank=0
   if row.status=='featured' then rank=1 end
   if row.promotion and row.promotion.verified then rank=rank+2 end
   local winner=winners[row.accountId]
   if not winner or rank>winner.rank then
    if winner then table.insert(duplicates,winner.id) end
    winners[row.accountId]={id=id,rank=rank}
   else
    table.insert(duplicates,id)
   end
  end
 end
end
if ARGV[1]=='apply' then
 for _,id in ipairs(duplicates) do
  local key='digivated:submission:'..id
  local row=cjson.decode(redis.call('GET',key))
  row.status='archived'
  row.pagePublished=false
  row.revision=(row.revision or 0)+1
  redis.call('SET',key,cjson.encode(row))
  redis.call('DEL','digivated:public:submission:'..id)
  redis.call('ZREM',KEYS[1],id)
 end
end
return #duplicates`;

export async function archiveDuplicateProjects(redis, apply = false) {
  return Number(await redis(['EVAL', ARCHIVE_DUPLICATE_PROJECTS, 1, 'digivated:public:submissions', apply ? 'apply' : 'preview']));
}

// Permanently deletes stuck submissions: pending manual launches with no purchase attached
// ("review" stage, no promotion) and instant checkouts that were never paid ("payment" stage).
// Paid or claimed promotions stay. Free launches
// waiting on or past their badge, member spotlights and anything live, rejected or
// archived are never touched. Preview returns the exact rows; apply deletes only the ids
// the owner confirmed, rechecking each one so a record that moved on in the meantime stays.
export const stuckStages = ['review', 'payment'];
const STUCK_SUBMISSIONS = `${LAUNCH_STAGE_LUA}
local function stuck(r) local s=launchStage(r); if s=='payment' then return true end; return s=='review' and (type(r.promotion)~='table' or (not r.promotion.requested and not r.promotion.verified and not r.promotion.included)) end
if ARGV[1]=='preview' then
 local ids=redis.call('ZRANGE',KEYS[1],0,-1); local rows={}
 for _,id in ipairs(ids) do
  local raw=redis.call('GET','digivated:submission:'..id)
  if raw then local ok,r=pcall(cjson.decode,raw); if ok and type(r)=='table' and stuck(r) then
   table.insert(rows,cjson.encode({id=id,name=r.name or '',creator=r.creator or '',date=r.date or '',stage=launchStage(r)}))
  end end
 end
 return rows
end
local deleted=0
for i=2,#ARGV do
 local id=ARGV[i]; local key='digivated:submission:'..id; local raw=redis.call('GET',key)
 if raw then local ok,r=pcall(cjson.decode,raw); if ok and type(r)=='table' and stuck(r) then
  redis.call('DEL',key,'digivated:public:submission:'..id,'digivated:badge-mail:'..id..':verified','digivated:badge-mail:'..id..':finish')
  redis.call('ZREM',KEYS[1],id); redis.call('ZREM','digivated:public:submissions',id); redis.call('ZREM','digivated:launch:free',id)
  if type(r.slug)=='string' and r.slug~='' and redis.call('GET','digivated:launch-slug:'..r.slug)==id then redis.call('DEL','digivated:launch-slug:'..r.slug) end
  deleted=deleted+1
 end end
end
return deleted`;

export async function stuckSubmissions(redis) {
  const rows = await redis(['EVAL', STUCK_SUBMISSIONS, 1, 'digivated:submissions', 'preview']);
  return (Array.isArray(rows) ? rows : []).map(row => JSON.parse(row));
}
export async function deleteStuckSubmissions(redis, ids) {
  const clean = [...new Set((Array.isArray(ids) ? ids : []).filter(id => typeof id === 'string' && validId(id)))].slice(0, 500);
  if (!clean.length) return 0;
  return Number(await redis(['EVAL', STUCK_SUBMISSIONS, 1, 'digivated:submissions', 'apply', ...clean]));
}

const SAVE_FOLLOW_UP = `
local raw = redis.call('GET', KEYS[1])
if not raw then return -1 end
local record = cjson.decode(raw)
if (record.revision or 0) ~= tonumber(ARGV[1]) then return 0 end
record.revision = tonumber(ARGV[1]) + 1
record.ownerFollowUp = cjson.decode(ARGV[2])
redis.call('SET', KEYS[1], cjson.encode(record))
return record.revision`;

export async function saveOwnerFollowUp(redis, { id, revision, note, open }) {
  if (!validId(id) || !Number.isSafeInteger(revision) || revision < 0 || typeof open !== 'boolean') {
    throw new AdminError(400, 'Check the follow-up details.');
  }
  const followUp = { note: text(note, 'private owner note', 1500, false), open, updatedAt: new Date().toISOString() };
  const result = await redis(['EVAL', SAVE_FOLLOW_UP, 1, storageKey('submission', id), revision, JSON.stringify(followUp)]);
  if (result === -1) throw new AdminError(404, 'This project could not be found.');
  if (result === 0) throw new AdminError(409, 'This project changed elsewhere. Reopen it before saving.');
  return { revision: result, followUp };
}
