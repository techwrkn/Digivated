import { checkBadge } from './v2-badge.mjs';
import { importLegacy } from './v2-import.mjs';
import { LISTING_BODY_LIMIT, logoImage, storeLogo } from './v2-logo.mjs';
import { notifyReleased, notifyWallEvent } from './v2-notify.mjs';
import { runLaunchMail } from './launch-mail.mjs';
import { runStripeSync } from './stripe-sync.mjs';
import { redisClient } from './submissions.mjs';
import { EXAMPLE } from './mcp/limits.mjs';
import { namedKey, profileMap, reviewAuthors } from './maker-cards.mjs';
import { registeredMakerCount } from './registered-makers.mjs';
import { account, action, CATEGORIES, endpoint, inputBody, listingFields, priceChanges, rows, safeEqual, SLUG, urlField, UUID, V2Error, v2db, visitorHash } from './v2-store.mjs';

const active = 'id,slug,name,tagline,description,url,category_slug,logo_url,created_at,launched_at,status,is_paid,is_dofollow,queue_release_date,total_points,today_points,price_model,price_cents,price_period';
const cronJobs = new Set(['daily-snapshot','daily-subs','release-queue','prune-expired','verify-badges','reap-free','launch-mail','sync-payments']);
const noStore = { accept: 'application/json' };
const slugOk = slug => slug && slug.length <= 80 && SLUG.test(slug);
const dateOk = date => /^\d{4}-\d{2}-\d{2}$/.test(date || '') && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
// A counted referral cannot send GA from the redirect itself. This code free
// marker lets the next Digivated page send referral_visitor after consent.
export const referralCounted = (before, after) => !before && Boolean(after);
export const referralMarkerCookie = counted => counted
  ? 'digivated_referral_counted=1; Path=/; Max-Age=1800; SameSite=Lax; Secure'
  : null;

// Older snapshots store scores and slugs only. Keep standings intact even if artwork is unavailable.
export async function archiveSnapshot(db, date) {
  const snapshot = await rows(db.from('daily_snapshots').select('*').eq('snapshot_date', date).maybeSingle());
  if (!snapshot?.rankings?.length) return snapshot;
  const slugs = [...new Set(snapshot.rankings.filter(item => !item.logo_url && slugOk(item.slug)).map(item => item.slug))];
  const logos = new Map();
  // Bound the length of PostgREST filter URLs on busy days.
  for (let i = 0; i < slugs.length; i += 60) {
    const products = await rows(db.from('listings').select('slug,logo_url').eq('status', 'active')
      .in('slug', slugs.slice(i, i + 60))).catch(() => []);
    for (const product of products) if (product.logo_url) logos.set(product.slug, product.logo_url);
  }
  return { ...snapshot, rankings: snapshot.rankings.map(item =>
    !item.logo_url && logos.has(item.slug) ? { ...item, logo_url: logos.get(item.slug) } : item) };
}

async function directory() {
  const response = await fetch('https://digivated.com/api/projects', { headers: noStore, signal: AbortSignal.timeout(5000), redirect: 'error' });
  if (!response.ok) throw new V2Error(503, 'The project directory is temporarily unavailable.');
  const { items } = await response.json();
  return { items: (items ?? []).slice(0, 8).map(({name,description,image,pageUrl}) => ({name,description,image,pageUrl})) };
}

/** Which of these listings the viewer has upvoted. A failed lookup never hides the board. */
async function upvotedBy(db, user, ids) {
  if (!user || !ids.length) return new Set();
  try {
    const { data } = await db.from('digivated_v2_upvotes').select('listing_id').eq('user_id', user.id).eq('is_active', true).in('listing_id', ids);
    return new Set((data || []).map(vote => vote.listing_id));
  } catch { return new Set(); }
}

async function board(db, mode, category, slug = null, offset = 0, user = null) {
  const result = await rows(db.rpc('digivated_v2_board', { mode, category, product_slug: slug, page_offset: offset }));
  const [profiles, voted] = await Promise.all([
    profileMap(result.map(item => item.user_id)),
    upvotedBy(db, user, result.map(item => item.id)),
  ]);
  return result.map(({user_id: id, ...item}) => ({
    ...item,
    upvoted: voted.has(item.id),
    owned: user?.id === id,
    maker: profiles.get(id) || { handle: 'maker-' + id.slice(0, 8), name: 'Digivated maker', bio: '' },
  }));
}

function validateReview(body) {
  const text = typeof body.body === 'string' ? body.body.trim() : '';
  if ([...text].length < 60 || [...text].length > 3000 || !Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) {
    throw new V2Error(400, 'Write 60–3,000 characters and choose a 1–5 star rating.');
  }
  return { body: text, rating: body.rating, visitor: null };
}

/** A maker's wallet, streak and products in every state they can act on. */
export async function makerAccount(db, user) {
  const [balance, listings, streak, pendingProjects] = await Promise.all([
    rows(db.from('digivated_v2_users').select('wallet_points').eq('id', user.id).maybeSingle()),
    rows(db.from('listings').select(active).eq('user_id', user.id).in('status', ['queued','active']).order('created_at').order('id')),
    action(db, 'streak', user.id),
    rows(db.from('listings').select('id,name,status').eq('user_id', user.id).eq('status','paused').eq('extra_project',true).eq('is_paid',false).order('created_at')),
  ]);
  const assigned = streak.assigned_ids?.length ? await rows(db.from('listings').select('id,slug,name,logo_url').in('id', streak.assigned_ids)) : [];
  const scored = await Promise.all(listings.filter(item => item.status === 'active').map(async item => {
    const [live] = await board(db, 'all', null, item.slug);
    if (!live) return item;
    const { today_points, total_points, rank, purchased, subscription, earned, badge, outbound_clicks, upvotes } = live;
    return { ...item, today_points, total_points, rank, purchased, subscription, earned, badge, outbound_clicks, upvotes };
  }));
  const scores = new Map(scored.map(x => [x.id, x]));
  return { pendingProjects, wallet: balance?.wallet_points || 0, listings: listings.map(x => scores.get(x.id) || x), streak, assigned };
}

// Only return a maker's own active listing. The ranked board includes imported votes.
export async function listingReport(db, user, id, now = Date.now()) {
  if (!UUID.test(id || '')) throw new V2Error(400, 'Choose a product.');
  const own = await rows(db.from('listings').select('id,slug').eq('user_id', user.id)
    .eq('id', id).eq('status', 'active').maybeSingle());
  if (!own) throw new V2Error(404, 'Product unavailable');
  const date = back => new Date(now - back * 86400000).toISOString().slice(0, 10);
  const [[score], days] = await Promise.all([
    rows(db.rpc('digivated_v2_board', { mode:'all', category:null, product_slug:own.slug, page_offset:0 })),
    rows(db.from('digivated_v2_daily_clicks').select('click_date,clicks').eq('listing_id', id)
      .gte('click_date', date(59)).lte('click_date', date(0))),
  ]);
  if (score?.id !== id || score.user_id !== user.id) throw new V2Error(404, 'Product unavailable');
  const clicks = new Map(days.map(row => [row.click_date, row.clicks]));
  const { today_points, total_points, rank, purchased, subscription, earned, badge, outbound_clicks, upvotes } = score;
  return { id, today_points, total_points, rank, purchased, subscription, earned, badge, outbound_clicks, upvotes,
    history: Array.from({length:60}, (_, i) => {
      const day = date(59 - i);
      return { date:day, visits:clicks.get(day) ?? 0 };
    }) };
}

export const handleWall = endpoint('GET POST', async (req, res, url) => {
  const type = url.searchParams.get('view');
  if (req.method === 'POST') {
    if (type === 'upvote') {
      const user = await account(req);
      const { listing, upvote } = await inputBody(req, 512);
      if (typeof listing !== 'string' || !UUID.test(listing) || typeof upvote !== 'boolean') throw new V2Error(400, 'Choose a product to upvote.');
      return rows(v2db().rpc('digivated_v2_upvote', { actor: user.id, target: listing, wanted: upvote, visitor: visitorHash(req) }));
    }
    if (type !== 'sponsor-click') throw new V2Error(405, 'Method not allowed.');
    const { sponsor } = await inputBody(req, 512);
    if (typeof sponsor !== 'string' || !UUID.test(sponsor)) throw new V2Error(400, 'Choose a sponsor spot.');
    const visitor = visitorHash(req);
    if (visitor) await rows(v2db().rpc('digivated_v2_sponsor_click', { sponsor, visitor }));
    return { ok: true };
  }
  if (type === 'directory') return directory();
  const db = v2db();
  if (type === 'analytics') return listingReport(db, await account(req), url.searchParams.get('id'));
  if (type === 'queue') {
    // Signed-in makers see their own next day; an expired session still gets the public quote.
    const user = await account(req, true).catch(() => null);
    return rows(db.rpc('digivated_v2_launch_quote', user ? { maker: user.id } : {}));
  }
  if (type === 'stats') {
    const [stats, registered] = await Promise.all([
      rows(db.rpc('digivated_v2_floor_stats')),
      // Homepage strip count. A failure here never breaks the floor totals.
      registeredMakerCount(db).catch(() => null),
    ]);
    return { stats: { ...stats, ...(Number.isSafeInteger(registered) ? { registered_makers: registered } : {}) } };
  }
  if (type === 'live') {
    // Public numbers, the same for everyone: every visitor's dock shares one answer a minute.
    const live = await rows(db.rpc('digivated_v2_live'));
    res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=60, stale-while-revalidate=300');
    return live;
  }
  if (type === 'maker') {
    const maker = url.searchParams.get('id') || '';
    if (!UUID.test(maker)) throw new V2Error(400, 'Choose a maker.');
    const listings = await rows(db.from('listings').select('id,slug,name,tagline,logo_url,category_slug,status').eq('user_id', maker).in('status', ['active', 'queued']).order('created_at').limit(50));
    const scored = await Promise.all(listings.map(async item => {
      if (item.status !== 'active') return { slug: item.slug, name: item.name, tagline: item.tagline, logo_url: item.logo_url, category_slug: item.category_slug, queued: true };
      const [live] = await board(db, 'all', null, item.slug);
      return { slug: item.slug, name: item.name, tagline: item.tagline, logo_url: item.logo_url, category_slug: item.category_slug, rank: live?.rank ?? null, total_points: live?.total_points ?? 0, today_points: live?.today_points ?? 0, rating_avg: live?.rating_avg ?? null, rating_count: live?.rating_count ?? 0 };
    }));
    const live = listings.filter(item => item.status === 'active');
    const found = live.length ? await rows(db.from('feedback_reviews').select('id,reviewer_user_id,target_listing_id,rating,body,created_at')
      .in('target_listing_id', live.map(item => item.id)).eq('is_verified', true).order('created_at', { ascending: false }).limit(20)).catch(() => []) : [];
    const authors = await reviewAuthors(found);
    return { listings: scored, reviews: found.map(({ id, rating, body, created_at, target_listing_id: target }) => {
      const product = live.find(item => item.id === target);
      return { id, rating, body, created_at, author: authors.get(id) || null, product: { slug: product.slug, name: product.name } };
    }) };
  }
  if (type === 'votes') {
    // For a list the server already drew: which of these the visitor upvoted, and which are theirs.
    const ids = [...new Set((url.searchParams.get('ids') || '').split(','))].filter(id => UUID.test(id)).slice(0, 60);
    const user = await account(req, true);
    if (!user || !ids.length) return { upvoted: [], owned: [] };
    const [voted, owned] = await Promise.all([
      upvotedBy(db, user, ids),
      rows(db.from('listings').select('id').eq('user_id', user.id).in('id', ids)),
    ]);
    return { upvoted: [...voted], owned: owned.map(item => item.id) };
  }
  const user = await account(req, true);
  // Remember a signed-in maker's device so their own clicks on their product link earn nothing.
  const device = user ? visitorHash(req) : null;
  if (device) await db.rpc('digivated_v2_note_visitor', { actor: user.id, visitor: device }).then(() => {}, () => {});
  if (type === 'account') {
    if (!user) throw new V2Error(401, 'Sign in to see your wallet.');
    return makerAccount(db, user);
  }
  if (type === 'archive') {
    const date = url.searchParams.get('date');
    if (date && !dateOk(date)) throw new V2Error(400, 'Choose a valid UTC date.');
    return date
      ? { snapshot: await archiveSnapshot(db, date) }
      : { dates: await rows(db.from('daily_snapshots').select('snapshot_date').order('snapshot_date', { ascending: false }).limit(90)) };
  }
  if (type === 'product') {
    const slug = url.searchParams.get('slug');
    if (!slugOk(slug)) throw new V2Error(404, 'Listing not found.');
    const product = await rows(db.from('listings').select('id,user_id,description,url,logo_url,badge_url,badge_active,status,price_model,price_cents,price_period').eq('slug', slug).maybeSingle());
    if (!product || product.status === 'deleted' || (product.status !== 'active' && user?.id !== product.user_id)) {
      throw new V2Error(404, 'Listing not found.');
    }
    const [[score], found] = await Promise.all([
      board(db, 'all', null, slug, 0, user),
      rows(db.from('feedback_reviews').select('id,reviewer_user_id,target_listing_id,rating,body,created_at').eq('target_listing_id', product.id)
        .eq('is_verified', true).order('created_at', { ascending: false }).limit(100)),
    ]);
    const marks = found.length ? await rows(db.from('feedback_verifications').select('review_id,verifier_user_id')
      .in('review_id', found.map(review => review.id))) : [];
    const authors = await reviewAuthors(found);
    const reviews = found.map(({ reviewer_user_id: author, target_listing_id: _target, ...review }) => ({
      ...review,
      author: authors.get(review.id) || null,
      verified: marks.filter(mark => mark.review_id === review.id).length,
      verified_by_me: Boolean(user && marks.some(mark => mark.review_id === review.id && mark.verifier_user_id === user.id)),
      verified_by_maker: marks.some(mark => mark.review_id === review.id && mark.verifier_user_id === product.user_id),
      mine: Boolean(user && author === user.id),
    }));
    const { user_id: owner, badge_url: badgeUrl, ...publicFields } = product;
    return { product: { ...publicFields, ...score, ...(score?.maker?.url ? { maker: { ...score.maker, id: owner } } : {}), owned: user?.id === owner, ...(user?.id === owner ? { badge_url: badgeUrl } : {}) }, reviews };
  }
  const category = url.searchParams.get('category');
  const mode = url.searchParams.get('mode') === 'today' ? 'today' : 'all';
  const offset = Math.max(0, Math.min(10000, Math.floor(Number(url.searchParams.get('offset')) || 0)));
  const now = new Date().toISOString();
  const [listings, sponsors, activity] = await Promise.all([
    board(db, mode, CATEGORIES.includes(category) ? category : null, null, offset, user),
    rows(db.from('sponsor_slots').select('id,slot_position,advertiser_name,tagline,target_url,logo_url,is_dofollow')
      .eq('is_active', true).lte('starts_at', now).gt('ends_at', now).order('slot_position').limit(10)),
    rows(db.from('listings').select('name,slug,launched_at').eq('status', 'active')
      .not('launched_at', 'is', null).order('launched_at', { ascending: false }).limit(1)),
  ]);
  return { listings, sponsors, activity: activity[0] || null };
});

/**
 * A maker changing their own listing. The name, link, slug, points and dates stay as they are,
 * so an edit can never move a listing, rename it or point its links somewhere else.
 */
export async function editListing(db, user, body, store = storeLogo) {
  if (!UUID.test(body.edit || '')) throw new V2Error(400, 'Choose a listing to edit.');
  const current = await rows(db.from('listings').select('id,slug,name,url,status').eq('id', body.edit).eq('user_id', user.id).in('status', ['queued', 'active']).maybeSingle());
  if (!current) throw new V2Error(404, 'Choose a listing you own.');
  const { tagline, description, category } = listingFields({ ...body, name: current.name, slug: current.slug, url: current.url, logo: undefined });
  const image = body.logoImage ? logoImage(body.logoImage) : null;
  const price = priceChanges(body);
  const changes = { tagline, description, category_slug: category, ...price, ...(image ? { logo_url: await store(db, image) } : {}) };
  const listing = await rows(db.from('listings').update(changes).eq('id', current.id).eq('user_id', user.id)
    .select('id,slug,name,url,tagline,description,category_slug,logo_url,status' + (price ? ',price_model,price_cents,price_period' : '')).maybeSingle());
  if (!listing) throw new V2Error(404, 'Choose a listing you own.');
  return { listing };
}

export const handleListings = endpoint('POST', async req => {
  const user = await account(req);
  const body = await inputBody(req, LISTING_BODY_LIMIT);
  if (body.edit !== undefined) return editListing(v2db(), user, body);
  // Text first, so a bad field never leaves an orphaned upload behind.
  const fields = listingFields({ ...body, logo: undefined });
  const price = priceChanges(body);
  const image = logoImage(body.logoImage);
  return { listing: await submitListing(v2db(), user, fields, image, { price }) };
});

/** Saves a checked listing. It joins the free queue, or waits for payment when the maker's included projects are used. */
export async function submitListing(db, user, fields, image, { store = storeLogo, notify = notifyWallEvent, price = null } = {}) {
  const listing = await action(db, 'submit', user.id, { ...fields, logo: await store(db, image) });
  // The launch is already saved, so a price that fails to save never undoes it. The maker can add it from Edit.
  if (price?.price_model) {
    try { await rows(db.from('listings').update(price).eq('id', listing.id).eq('user_id', user.id)); }
    catch (error) { console.error(JSON.stringify({ event: 'listing_price_failed', message: error?.message || 'Price was not saved.' })); }
  }
  if (!listing.extra_project) await notify(db, listing.status === 'queued' ? 'queued' : 'live', { listing });
  return listing;
}

export const handleSnipe = endpoint('POST', async req => {
  const user = await account(req);
  const body = await inputBody(req);
  if (!UUID.test(body.listing || '') || !UUID.test(body.requestId || '') || !slugOk(body.competitor) ||
    !Number.isInteger(body.points) || body.points < 1 || body.points > 10) throw new V2Error(400, 'Choose a current snipe offer.');
  return action(v2db(), 'snipe', user.id, { ...body, today: body.today === true });
});

export const handleReviews = endpoint('POST', async req => {
  const user = await account(req);
  const body = await inputBody(req);
  if (body.verify !== undefined) {
    if (!UUID.test(body.verify || '')) throw new V2Error(400, 'Choose feedback to verify.');
    return rows(v2db().rpc('digivated_v2_verify', { actor: user.id, review: body.verify, account_created: user.createdAt ?? null }));
  }
  if (!UUID.test(body.listing || '')) throw new V2Error(400, 'Choose a listing.');
  const result = await action(v2db(), 'review', user.id, { ...validateReview(body), listing: body.listing, visitor: visitorHash(req) });
  // The review is saved either way; without this mark it only shows without a name.
  if (body.named === true) try { await redisClient()(['SET', namedKey(body.listing, user.id), '1']); } catch { /* Shown without a name. */ }
  return result;
});

export const handleBadge = endpoint('POST', async req => {
  const user = await account(req);
  return claimBadge(v2db(), user, await inputBody(req));
});

/** Looks for the badge on the listing's own website and records what it found. */
export async function claimBadge(db, user, body, check = checkBadge) {
  if (!UUID.test(body.listing || '')) throw new V2Error(400, 'Choose a listing.');
  const listing = await rows(db.from('listings').select('id,slug,url,status,legacy_ref').eq('id', body.listing).eq('user_id', user.id).maybeSingle());
  if (listing?.status !== 'active') throw new V2Error(404, 'Choose an active listing you own.');
  const url = urlField(body.url, { https: true });
  if (new URL(url).hostname.replace(/^www\./, '') !== new URL(listing.url).hostname.replace(/^www\./, '')) {
    throw new V2Error(400, 'Use a badge page on your listing’s website.');
  }
  return action(db, 'badge', user.id, { listing: listing.id, url, found: await check(url, listing.slug, listing.legacy_ref, listing.url) });
}

export const handleReferral = endpoint('GET', async (req, res, url) => {
  const slug = url.pathname.split('/').filter(Boolean).at(-1);
  if (!slugOk(slug)) throw new V2Error(404, 'Listing not found.');
  const db = v2db();
  const listing = await rows(db.from('listings').select('id,url').eq('slug', slug).eq('status','active').maybeSingle());
  // Test mode's made-up product has no website, so its link opens the guide.
  if (!listing && slug === EXAMPLE.slug) { res.statusCode = 302; res.setHeader('Location', EXAMPLE.guide); res.end(); return; }
  if (!listing) throw new V2Error(404, 'Listing not found.');
  const visitor = visitorHash(req);
  const seen = async () => {
    if (!visitor) return null;
    try {
      return await rows(db.from('referral_visits').select('id')
        .eq('listing_id', listing.id).eq('visitor_hash', visitor).maybeSingle());
    } catch { return null; }
  };
  const before = await seen();
  await rows(db.rpc('digivated_v2_referral', { target: listing.id, visitor }));
  const marker = referralMarkerCookie(referralCounted(before, await seen()));
  if (marker) res.setHeader('Set-Cookie', marker);
  res.statusCode = 302;
  res.setHeader('Location', urlField(listing.url));
  res.end();
});

export const handleDiscovery = endpoint('POST', async req => {
  const user = await account(req);
  const body = await inputBody(req);
  if (!UUID.test(body.listing || '') || !['visit','rating'].includes(body.mode) ||
    (body.mode === 'rating' && (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5))) {
    throw new V2Error(400, 'Choose an assigned product and a valid optional rating.');
  }
  return action(v2db(), 'discovery_visit', user.id, { listing: body.listing, mode: body.mode, rating: body.rating });
});

export async function runCron(job) {
  if (!cronJobs.has(job)) throw new V2Error(404, 'Unknown job.');
  const db = v2db();
  if (job === 'launch-mail') return runLaunchMail(db);
  if (job === 'sync-payments') return runStripeSync(redisClient(process.env), { db });
  if (job === 'release-queue') {
    const result = await action(db, job, null);
    return { ...result, notified: await notifyReleased(db) };
  }
  if (job !== 'verify-badges') return action(db, job, null);
  const since = new Date().toISOString().slice(0,10) + 'T00:00:00Z';
  let checked = 0;
  for (let batch = 0; batch < 30; batch++) {
    const pending = await rows(db.from('listings').select('id,slug,url,badge_url,legacy_ref')
      .eq('status','active').eq('badge_active', true).not('badge_url', 'is', null)
      .or('badge_last_checked_at.is.null,badge_last_checked_at.lt.' + since).order('id').limit(12));
    if (!pending.length) break;
    const results = await Promise.all(pending.map(async item => ({
      listing: item.id, url: item.badge_url, found: await checkBadge(item.badge_url, item.slug, item.legacy_ref, item.url),
    })));
    for (const result of results) await action(db, 'badge', null, result);
    checked += results.length;
  }
  return { checked };
}

// One-off, not scheduled: copies published Digivated projects onto The Floor.
// A dry run by default; add ?apply=1 to write. Needs the cron secret.
export function handleImport(deps = {}) {
  return endpoint('GET', async req => {
    const secret = process.env.CRON_SECRET;
    if (!secret || !safeEqual(req.headers.authorization, 'Bearer ' + secret)) throw new V2Error(401, 'Unauthorized.');
    const write = new URL(req.url, 'https://digivated.com').searchParams.get('apply') === '1';
    return { write, ...(await (deps.importLegacy || importLegacy)({ write })) };
  });
}

export function handleCron(job) {
  return endpoint('GET', async req => {
    const secret = process.env.CRON_SECRET;
    if (!secret || !safeEqual(req.headers.authorization, 'Bearer ' + secret)) throw new V2Error(401, 'Unauthorized.');
    return runCron(job);
  });
}
