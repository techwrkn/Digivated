import { withCardProfiles } from './card-profiles.mjs';
import { fairStart, inLaunchBatch, rankingPeriodStarts } from '../src/lib/launch-calendar.mjs';
import { resourceArticlesVisible } from '../src/data/resource-publication.mjs';
import { withProjectViews } from './project-views.mjs';
import { withResourceViews } from './resource-views.mjs';
import { withLaunchScores } from './launch-score.mjs';
import { withProjectBoosts } from './feedback-points.mjs';
import { redisClient } from './submissions.mjs';
import { publicRecords, validId, storageKey, projectPublic, contentPublic } from './admin-store.mjs';
import { loadProjectSlugMap } from './slug-index.mjs';
import { projectLogoVersion } from './project-display-logo.mjs';
// Upvote and comment counts for a whole page of projects in one round trip.
// ARGV: number of period starts, now, start1…startN, id1, id2, …
// Per id returns {likes, count in each period, comments}.
export const RANKING_COUNTS = `
local n, now = tonumber(ARGV[1]), ARGV[2]
local out = {}
for i = 3 + n, #ARGV do
  local id = ARGV[i]
  local row = { redis.call('GET', 'digivated:card:likes:project:'..id) or '0' }
  for s = 3, 2 + n do row[#row + 1] = redis.call('ZCOUNT', 'digivated:card:votes:project:'..id, ARGV[s], now) end
  local ok, comments = pcall(redis.call, 'ZCARD', 'digivated:card:comments:project:'..id)
  row[#row + 1] = ok and comments or 0
  out[#out + 1] = row
end
return out`;

export async function rankingCounts(redis, ids, starts, now) {
  if (!ids.length) return [];
  try {
    const rows = await redis(['EVAL', RANKING_COUNTS, 0, starts.length, now, ...starts, ...ids]);
    if (Array.isArray(rows) && rows.length === ids.length && rows.every(row => Array.isArray(row) && row.length === starts.length + 2)) return rows;
  } catch { /* Fall back to one request per count below. */ }
  return Promise.all(ids.map(id => Promise.all([
    redis(['GET', 'digivated:card:likes:project:' + id]),
    ...starts.map(start => redis(['ZCOUNT', 'digivated:card:votes:project:' + id, start, now])),
    redis(['ZCARD', 'digivated:card:comments:project:' + id]).catch(() => 0),
  ])));
}

async function publicLaunchTotals(redis, now) {
  const total = Number(await redis(['ZCARD', 'digivated:public:submissions']));
  if (!Number.isSafeInteger(total) || total < 0) throw new Error('Invalid project index count.');
  const fair = fairStart(now).active;
  const projects = new Set();
  const makers = new Set();
  let upvotes = 0;

  for (let offset = 0; offset < total; offset += 100) {
    const page = await publicRecords(redis, 'submission', offset, 100);
    const visibleVotes = [];
    for (const item of page) {
      if (projects.has(item.id)) continue;
      projects.add(item.id);
      const maker = item.creator?.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
      if (maker) makers.add(maker);
      if (!fair || !inLaunchBatch(item, 'current', now)) visibleVotes.push(item.id);
    }
    if (visibleVotes.length) {
      const counts = await redis(['MGET', ...visibleVotes.map(id => 'digivated:card:likes:project:' + id)]);
      if (!Array.isArray(counts) || counts.length !== visibleVotes.length) throw new Error('Invalid upvote totals.');
      for (const count of counts) {
        const value = Number(count ?? 0);
        if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid upvote count.');
        upvotes += value;
      }
    }
  }
  return { launches: projects.size, makers: makers.size, upvotes };
}

export function makePublicHandler(type, deps = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (status, data) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(data)); };
    try {
      if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return send(405, { error: 'Method not allowed.' }); }
      const env = deps.env || process.env;
      const url = new URL(req.url, 'https://digivated.invalid');
      const kind = type === 'projects' ? 'submission' : url.searchParams.get('type') || 'resource';
      if (!['submission', 'resource', 'product'].includes(kind) || (type !== 'projects' && kind === 'submission')) return send(400, { error: 'Invalid content type.' });
      if (kind === 'resource' && !resourceArticlesVisible) return url.searchParams.has('id') || url.searchParams.has('image') ? send(404, { error: 'Not found.' }) : send(200, { items: [], next: null });
      const totalsView = type === 'projects' && url.searchParams.get('view') === 'totals' &&
        !url.searchParams.has('id') && !url.searchParams.has('image');
      if (!deps.redis && (!env.SUBMISSIONS_REDIS_REST_URL || !env.SUBMISSIONS_REDIS_REST_TOKEN)) {
        if (totalsView) return send(503, { error: 'Launch totals are temporarily unavailable.' });
        if (url.searchParams.has('image') || url.searchParams.has('id')) return send(404, { error: 'Not found.' });
        return send(200, { items: [], next: null });
      }
      const redis = deps.redis || redisClient(env);
      if (totalsView) {
        const totals = await publicLaunchTotals(redis, (deps.now || Date.now)());
        res.setHeader('Cache-Control', 'public, max-age=60');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=60');
        return send(200, { totals });
      }
      const id = url.searchParams.get('image') || url.searchParams.get('id');
      if (id) {
        if (!validId(id)) return send(404, { error: 'Not found.' });
        const raw = await redis(['GET', `digivated:public:${kind}:${id}`]);
        if (!raw) return send(404, { error: 'Not found.' });
        if (!url.searchParams.has('image')) {
          const source = await redis(['GET', storageKey(kind,id)]);
          const record = source ? JSON.parse(source) : null;
          let slugs = null;
          if (kind === 'submission' && record) { try { slugs = (await loadProjectSlugMap(redis)).map; } catch { slugs = null; } }
          const item = record ? (kind === 'submission' ? projectPublic(record, slugs) : contentPublic(kind,record)) : null;
          if (!item) return send(404, { error:'Not found.' });
          return send(200, { item: kind === 'submission' ? (await withProjectViews(redis, await withCardProfiles(redis,[record],[item])))[0] : kind === 'resource' ? (await withResourceViews(redis, [item]))[0] : item });
        }
        const privateRaw = await redis(['GET', storageKey(kind, id)]);
        const record = privateRaw ? JSON.parse(privateRaw) : null;
        const published = kind === 'submission' ? !!record && !!projectPublic(record) : record?.status === 'published';
        const match = published && record.image?.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
        if (!match) return send(404, { error: 'Not found.' });
        const width = Number(url.searchParams.get('w') || 0);
        if ([48, 96, 128, 256].includes(width)) {
          try {
            const sharp = (await import('sharp')).default;
            const resized = await sharp(Buffer.from(match[2], 'base64')).rotate().resize({ width, height: width, fit: 'inside', withoutEnlargement: true }).webp({ quality: 68 }).toBuffer();
            res.setHeader('Content-Type', 'image/webp'); res.setHeader('Content-Disposition', 'inline');
            res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
            res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
            res.statusCode = 200; return res.end(resized);
          } catch { /* The original upload still answers if resizing is unavailable. */ }
        }
        res.setHeader('Content-Type', match[1]); res.setHeader('Content-Disposition', 'inline');
        // Logos repeat on every page; let browsers and the CDN reuse them briefly. An address
        // carrying this exact logo's version changes with the logo, so browsers may keep it a week.
        const current = kind === 'submission' && url.searchParams.get('v') === projectLogoVersion(record);
        res.setHeader('Cache-Control', current ? 'public, max-age=604800' : 'public, max-age=600, stale-while-revalidate=86400');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=600, stale-while-revalidate=86400');
        res.statusCode = 200; return res.end(Buffer.from(match[2], 'base64'));
      }
      if (type === 'projects' && url.searchParams.get('view') === 'featured') {
        const featured=[];
        const total=await redis(['ZCARD','digivated:public:submissions']);
        for (let offset=0; offset<total; offset+=100) {
          const page=await publicRecords(redis,'submission',offset,100);
          featured.push(...page.filter(project=>project.status==='featured'));
        }
        return send(200, { items: await withProjectViews(redis, featured), next: null });
      }
      const offset = Number(url.searchParams.get('offset') || 0);
      if (!Number.isInteger(offset) || offset < 0 || offset > 100000) return send(400, { error: 'Invalid page.' });
      let [items, projectTotal] = await Promise.all([
        publicRecords(redis, kind, offset),
        kind === 'submission' ? redis(['ZCARD', 'digivated:public:submissions']) : null,
      ]);
      let fair = null;
      if (kind === 'submission' && url.searchParams.get('ranking') === '1') {
        const now = Date.now();
        const starts = rankingPeriodStarts(now);
        const directory = url.searchParams.get('directory') === '1';
        const [projects, counts, boosted] = await Promise.all([
          withProjectViews(redis, items),
          rankingCounts(redis, items.map(item => item.id), starts, now),
          directory ? withProjectBoosts(redis, items, now, fairStart(now).active, env.DIGIVATED_REPUTATION_DISCOVERY === '1', env.DIGIVATED_REPUTATION === '1') : items,
        ]);
        items=projects.map((item,i)=>{
          const [total,daily,weekly,monthly,comments]=counts[i];
          return {...item,...(boosted[i]?.reputation ? { reputation: boosted[i].reputation } : {}),...(boosted[i]?.reputationBoost ? { reputationBoost: boosted[i].reputationBoost } : {}),...(boosted[i]?.directoryBoost ? { directoryBoost: boosted[i].directoryBoost } : {}),comments:Number(comments||0),votes:{all:Number(total||0),daily:Number(daily||0),weekly:Number(weekly||0),monthly:Number(monthly||0)}};
        });
        ({ items, fair } = await withLaunchScores(redis, items, now));
      } else if (kind === 'submission') {
        items = await withProjectViews(redis, items);
      } else if (kind === 'resource') {
        items = await withResourceViews(redis, items);
      }
      // Article bodies are fetched only on the detail page.
      // Filtering incomplete records can make a raw page shorter than 100. Page by
      // the index position so older valid projects are still reachable.
      const next = kind === 'submission' ? offset + 100 < projectTotal ? offset + 100 : null : items.length === 100 ? offset + 100 : null;
      return send(200, { items: items.map(({ content, ...item }) => item), next, ...(fair ? { fairStart: fair } : {}) });
    } catch { return send(503, { error: 'This collection is temporarily unavailable. Please try again shortly.' }); }
  };
}
