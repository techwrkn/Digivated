import { redisClient } from './submissions.mjs';
import { renderBadge, renderAwardBadge, BADGE_THEMES as THEMES } from './badge-render.mjs';
import { projectPublic, storageKey } from './admin-store.mjs';
import { fairStart, inLaunchBatch } from '../src/lib/launch-calendar.mjs';
import { isCountedBadge } from './badge-snippets.mjs';
import { bestPlace } from './launch-score.mjs';
import { floorBadgeStyle, renderFloorBadge } from './floor-badges.mjs';
import { rows, v2db } from './v2-store.mjs';
export { renderBadge, renderAwardBadge, compactCount } from './badge-render.mjs';

// A slow database must not leave a gap in someone's footer.
const RANK_WAIT = 3000;
async function floorRank(slug, env) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('The rank lookup timed out.')), RANK_WAIT); });
  try {
    const lookup = rows(v2db(env).rpc('digivated_v2_board', { mode: 'all', category: null, product_slug: slug, page_offset: 0 }));
    const [listing] = await Promise.race([lookup, late]);
    return Number(listing?.rank) || null;
  } finally { clearTimeout(timer); }
}

// GET /badge/<slug>.svg?style=rank|eyes|climb[-dark][-still]: the badges for products on The Floor.
// The rank is live. If it can't be read, the badge is drawn without one and retried sooner.
async function sendFloorBadge(req, res, slug, value, deps) {
  const choice = floorBadgeStyle(value);
  let rank = null;
  let fresh = 300;
  if (choice.style !== 'eyes' && req.method === 'GET') {
    try { rank = await (deps.floorRank || floorRank)(slug, deps.env || process.env); }
    catch { fresh = 60; }
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', `public, max-age=${fresh}`);
  res.setHeader('Vercel-CDN-Cache-Control', `public, max-age=${fresh}, stale-while-revalidate=3600`);
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
  res.end(req.method === 'HEAD' ? undefined : renderFloorBadge(choice, rank));
}

// GET /badge/<id>?theme=dark|light|terminal (rewritten to /api/badge?id=<id>).
// Ordinary legacy embeds are static and do not need a database lookup.
export function makeBadgeHandler(deps = {}) {
  return async (req, res) => {
    const url = new URL(req.url, 'https://digivated.invalid');
    // Vercel keeps the original /badge/<id> URL on rewritten requests.
    const id = (url.searchParams.get('id') || /^\/badge\/([^/]+?)\/?$/.exec(url.pathname)?.[1] || '').replace(/\.svg$/, '');
    const theme = url.searchParams.get('theme') || 'dark';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; res.setHeader('Allow', 'GET, HEAD'); return res.end(); }
    if (!/^[a-z0-9][a-z0-9-]{0,99}$/i.test(id)) { res.statusCode = 404; res.setHeader('Cache-Control', 'no-store'); return res.end(); }
    const style = url.searchParams.get('style');
    if (style) return sendFloorBadge(req, res, id, style, deps);
    let award = null;
    if (url.searchParams.get('award') === 'week') {
      try { award = await bestPlace(deps.redis || redisClient(deps.env || process.env), id); }
      catch { /* Fall back to the listing badge. */ }
    }
    let votes;
    if (!award && isCountedBadge(theme) && req.method === 'GET') {
      try {
        const redis = deps.redis || redisClient(deps.env || process.env);
        const record = JSON.parse(await redis(['GET', storageKey('submission', id)]));
        const project = record && projectPublic(record);
        const now = (deps.now || Date.now)();
        if (project && !(fairStart(now).active && inLaunchBatch(project, 'current', now))) {
          const count = Number(await redis(['GET', `digivated:card:likes:project:${id}`]));
          if (Number.isSafeInteger(count) && count >= 0) votes = count;
        }
      } catch { /* Keep the badge usable when storage is unavailable. */ }
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src data:; style-src 'unsafe-inline'");
    res.end(req.method === 'HEAD' ? undefined : award ? renderAwardBadge(Object.hasOwn(THEMES, theme) ? theme : 'dark', award) : renderBadge(theme, votes));
  };
}
