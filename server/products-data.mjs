import { rows, v2db, v2dbConfig } from './v2-store.mjs';

const STEP = 1000;
const columns = 'id,slug,name,tagline,url,logo_url,category_slug,launched_at,created_at,total_points,badge_active,is_dofollow';

/** Supabase answers at most a thousand rows at a time, so ask until one comes back short. */
async function every(query) {
  const found = [];
  for (let from = 0; from < 100 * STEP; from += STEP) {
    const some = await rows(query().range(from, from + STEP - 1));
    found.push(...some);
    if (some.length < STEP) break;
  }
  return found;
}

// A preview without its own database reads the live site's public board, sixty products at a time.
async function fromLiveSite(fetcher) {
  const found = [];
  for (let offset = 0; offset < 6000; offset += 60) {
    const answer = await fetcher(`https://digivated.com/api/wall?mode=all&offset=${offset}`, { signal: AbortSignal.timeout(8000) });
    if (!answer.ok) throw new Error('The live board did not answer.');
    const { listings } = await answer.json();
    found.push(...listings.map(({ badge, maker: _maker, ...item }) => ({ ...item, badge_active: Number(badge) > 0 })));
    if (listings.length < 60) break;
  }
  return found;
}

/** Every live product with its upvotes. Null when there is no database to ask. */
export async function loadProducts({ env = process.env, db, fetcher, includeVotes = true } = {}) {
  if (!db && !v2dbConfig(env)) return fetcher ? fromLiveSite(fetcher) : null;
  const store = db || v2db(env);
  const [listings, votes] = await Promise.all([
    every(() => store.from('listings').select(columns).eq('status', 'active').order('id')),
    includeVotes ? every(() => store.from('point_ledger').select('id,listing_id,points').eq('bucket', 'upvote').eq('is_revoked', false).order('id')) : [],
  ]);
  const upvotes = new Map();
  for (const vote of votes) upvotes.set(vote.listing_id, (upvotes.get(vote.listing_id) || 0) + vote.points);
  return listings.map(item => ({ ...item, upvotes: upvotes.get(item.id) || 0 }));
}
