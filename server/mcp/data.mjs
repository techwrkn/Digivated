// What AI apps and the public API can read about Digivated. All of it is already public on the site.
// Answers are shared for a short while, so one busy agent never turns into a busy database.
import { WALL } from '../../src/data/public-answers.mjs';
import { forumBySlug } from '../../src/data/forums.mjs';
import { resourceGroups } from '../../src/data/link-resources.mjs';
import { HANDLE_PATTERN } from '../../src/lib/creator-handle.mjs';
import { FREE_LAUNCH_LINK, LAUNCH_LINK } from '../../src/lib/launch-link.mjs';
import { newsStoryPath, validNewsId } from '../../src/lib/news-story.mjs';
import { creatorPath } from '../../src/lib/public-slug.mjs';
import { matchTools } from '../../src/lib/tool-match.mjs';
import { clip, climb } from '../agent-tools.mjs';
import { UNLISTED_FROM_PEOPLE } from '../creator-profile.mjs';
import { readComments, resolveSubject, threadKey } from '../discussions.mjs';
import { profileMap, reviewAuthors } from '../maker-cards.mjs';
import { assembleNews, loadNewsStory } from '../news-handler.mjs';
import { NEWS } from '../news-store.mjs';
import { isPublicProfile } from '../profile-visibility.mjs';
import { idForSlug, loadCreatorSlugMap } from '../slug-index.mjs';
import { redisClient } from '../submissions.mjs';
import { listThreads } from '../threads.mjs';
import { rows, SLUG, v2db, V2Error } from '../v2-store.mjs';
import { findHelp, help, mainTopics } from './help.mjs';

export const SITE = 'https://digivated.com';
export const link = path => /^https?:\/\//.test(path || '') ? path : SITE + (path || '');
/** A logo as an address that opens anywhere. Older listings keep theirs as a path on this site. */
export const logoOf = item => item.logo_url ? link(item.logo_url) : null;
export const day = value => String(value instanceof Date ? value.toISOString() : value || '').slice(0, 10);
/** Any text on one line, cut where it gets too long. */
export const line = (value, max) => clip(String(value ?? '').replace(/\s+/g, ' '), max);

const CODES = {
  400: 'invalid_request', 401: 'sign_in_required', 403: 'not_allowed', 404: 'not_found', 405: 'method_not_allowed', 409: 'conflict', 410: 'expired',
  413: 'too_large', 415: 'unsupported_format', 422: 'invalid_request', 429: 'rate_limited', 503: 'temporarily_unavailable',
};
/** An answer that says what went wrong and, where there is one, the next thing to try. */
export class ApiError extends Error {
  constructor(status, message, hint = '', code = CODES[status] || 'failed') {
    super(message);
    this.name = 'ApiError';
    Object.assign(this, { status, hint, code });
  }
}
/** Errors from the rest of the site keep their words. Anything unexpected stays private. */
export function asApiError(error) {
  if (error instanceof ApiError) return error;
  if (error instanceof V2Error || (Number.isInteger(error?.status) && error.status >= 400 && error.status < 500)) return new ApiError(error.status, error.message);
  console.error('AI app request failed', error?.name || 'Error', error?.code || '');
  return new ApiError(503, 'Digivated could not answer that right now.', 'Try again in a minute.');
}

const shared = new Map();
export function makeContext(deps = {}) {
  const env = deps.env || process.env, user = deps.user || null;
  let person;
  return {
    env, deps, user, scopes: deps.scopes || [], requestKey: deps.requestKey || '', now: deps.now || Date.now, kept: deps.kept || shared,
    // Where nothing may be bought from a chat, no-payments.mjs turns this off and brings its own help.
    sells: deps.sells !== false, help: deps.help || { all: help, main: mainTopics, find: findHelp },
    db: () => deps.db || v2db(env), redis: () => deps.redis || redisClient(env),
    // The account behind the sign-in, with its private email address. Loaded only by the few actions that need it.
    me: () => person ??= (deps.account || (async (...args) => (await import('./oauth.mjs')).accountById(...args)))(user.id, env),
  };
}

/** One load for everyone who asks within the time, and the last good answer if a later load fails. */
export function remember(ctx, key, seconds, load) {
  const now = ctx.now(), known = ctx.kept.get(key);
  if (known && known.until > now) return known.value;
  const entry = { until: now + seconds * 1000, value: load(), good: false };
  ctx.kept.set(key, entry);
  if (ctx.kept.size > 400) ctx.kept.delete(ctx.kept.keys().next().value);
  entry.value.then(() => { entry.good = true; }, () => {
    if (ctx.kept.get(key) !== entry) return;
    if (known?.good) ctx.kept.set(key, { ...known, until: now + 15_000 });
    else ctx.kept.delete(key);
  });
  return known?.good ? entry.value.catch(() => known.value) : entry.value;
}

/* ---------- Pages of results ---------- */

export const readCursor = value => {
  if (!value) return 0;
  const offset = Number(/^from:(\d{1,5})$/.exec(Buffer.from(String(value), 'base64url').toString('utf8'))?.[1] ?? NaN);
  if (!Number.isInteger(offset)) throw new ApiError(400, 'That cursor is not one of ours.', 'Send the next_cursor from the last answer, unchanged, or leave it out to start over.');
  return offset;
};
const cursorAt = (next, total) => next < total ? Buffer.from('from:' + next).toString('base64url') : null;
export function pageOf(items, { cursor, limit }) {
  const from = readCursor(cursor), next = from + limit;
  return { items: items.slice(from, next), from, total: items.length, next_cursor: cursorAt(next, items.length) };
}

/* ---------- The Floor ---------- */

const BOARD_PAGE = 60;
async function wholeBoard(db) {
  const found = [];
  for (let offset = 0; offset < 10_000; offset += BOARD_PAGE) {
    const some = await rows(db.rpc('digivated_v2_board', { mode: 'all', category: null, product_slug: null, page_offset: offset }));
    found.push(...some);
    if (some.length < BOARD_PAGE) break;
  }
  return found;
}
async function wholeList(db) {
  const found = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const some = await rows(db.from('listings').select('id,description,url,launched_at').eq('status', 'active').order('id').range(from, from + 999));
    found.push(...some);
    if (some.length < 1000) break;
  }
  return found;
}

// The site's own index of maker pages. Each maker has one permanent address, which their @name and their id only forward to.
const makerNames = ctx => remember(ctx, 'maker-names', 300, () => loadCreatorSlugMap(ctx.redis()));
const makerPage = (names, maker, otherwise) => names?.map.has(maker.id) ? creatorPath(maker, names.map) : otherwise;

/** Every live product in all-time order, with its points, its maker and its own website. */
export const floor = ctx => remember(ctx, 'floor', 60, async () => {
  const db = ctx.db();
  const [board, list, names] = await Promise.all([wholeBoard(db), wholeList(db), makerNames(ctx).catch(() => null)]);
  const details = new Map(list.map(row => [row.id, row]));
  const makers = await profileMap(board.map(item => item.user_id), ctx.redis);
  for (const [id, maker] of makers) maker.url = makerPage(names, { id, name: maker.name }, maker.url);
  return board.map(item => ({ ...item, ...details.get(item.id), maker: makers.get(item.user_id) || null }));
});
/** The same products by points gained since midnight UTC. Ties go to the one listed first, as on the board. */
export const today = items => items.filter(item => Number(item.today_points) > 0)
  .sort((a, b) => b.today_points - a.today_points || Date.parse(a.created_at) - Date.parse(b.created_at) || (a.id < b.id ? -1 : 1));

export const productCard = item => ({
  slug: item.slug, name: item.name, tagline: item.tagline, category: item.category_slug || 'other',
  page_url: item.page || link('/p/' + item.slug), website_url: item.url || null, visit_url: item.page || link('/api/ref/' + item.slug), logo_url: logoOf(item),
  rank: Number(item.rank) || null, points: Number(item.total_points) || 0, points_today: Number(item.today_points) || 0, upvotes: Number(item.upvotes) || 0,
  rating: Number(item.rating_count) ? { average: Number(item.rating_avg), count: Number(item.rating_count) } : null,
  maker: item.maker ? { name: item.maker.name, page_url: link(item.maker.url) } : null,
  launched_at: new Date(item.launched_at || item.created_at).toISOString(),
});

const hostOf = value => {
  try { return new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
};
/** How many letters are wrong, missing, extra or swapped between two short words. */
function typos(a, b) {
  if (a.length > 60 || Math.abs(a.length - b.length) > 15) return 99;
  let before = [], last = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(row[j - 1] + 1, last[j] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    [before, last] = [last, row];
  }
  return last[b.length];
}
/** Finds one product from whatever a person would say: its slug, its name, its Digivated page or its own website. */
export async function findProduct(ctx, wanted) {
  const items = await floor(ctx), text = String(wanted || '').trim(), low = text.toLowerCase();
  const slug = /\/p\/([a-z0-9-]{1,80})/.exec(low)?.[1] || low;
  const host = text.includes('.') ? hostOf(text) : '';
  const pick = list => list.find(item => item.slug === slug) || list.find(item => item.name.toLowerCase() === low)
    || (host && host !== 'digivated.com' && list.find(item => hostOf(item.url) === host));
  let found = pick(items);
  // The account of an app reviewer has products that are on no public page.
  if (!found && ctx.user?.sample) ctx.madeUp = Boolean(found = pick(await (await import('./sandbox.mjs')).samples(ctx)));
  if (found) return found;
  const judge = scorer(text);
  let near = items.map(item => ({ item, score: judge({ title: item.name, line: item.tagline }) })).filter(row => row.score).sort((a, b) => b.score - a.score).slice(0, 3);
  if (!near.length) near = items.map(item => ({ item, far: Math.min(typos(low, item.name.toLowerCase()), typos(low, item.slug)) })).filter(row => row.far <= Math.max(1, Math.floor(low.length / 4))).sort((a, b) => a.far - b.far).slice(0, 3);
  throw new ApiError(404, `No live product matches “${line(text, 60)}”.`, near.length
    ? 'Closest live products: ' + near.map(({ item }) => `${item.name} (${item.slug})`).join(', ') + '.'
    : 'Look it up with search or list_products first. A product that is still in the launch queue is not public yet.');
}

export async function readReviews(ctx, id) {
  const db = ctx.db();
  const found = await rows(db.from('feedback_reviews').select('id,reviewer_user_id,target_listing_id,rating,body,created_at')
    .eq('target_listing_id', id).eq('is_verified', true).order('created_at', { ascending: false }).limit(20));
  const authors = await reviewAuthors(found, ctx.redis);
  return found.map(row => ({ rating: row.rating, text: clip(row.body, 1500), author: authors.get(row.id)?.name || null, date: day(row.created_at) }));
}
export async function productDetails(ctx, wanted) {
  const item = await findProduct(ctx, wanted);
  const reviews = await remember(ctx, 'reviews:' + item.id, 60, () => readReviews(ctx, item.id));
  return {
    ...productCard(item), description: String(item.description || '').trim(),
    points_by_source: {
      launch_and_bought: Number(item.purchased) || 0, daily_plan: Number(item.subscription) || 0, badge: Number(item.badge) || 0,
      earned: Number(item.earned) || 0, running_out_within_7_days: Number(item.expiring_7d_points) || 0,
    },
    clicks_to_website: Number(item.outbound_clicks) || 0, dofollow_link: Boolean(item.is_dofollow), founding_maker: Boolean(item.is_founding_maker), reviews,
  };
}

const SORTS = {
  points: (a, b) => a.rank - b.rank,
  today: (a, b) => b.today_points - a.today_points || a.rank - b.rank,
  upvotes: (a, b) => b.upvotes - a.upvotes || a.rank - b.rank,
  newest: (a, b) => Date.parse(b.launched_at || b.created_at) - Date.parse(a.launched_at || a.created_at) || a.rank - b.rank,
  name: (a, b) => a.name.localeCompare(b.name, 'en'),
};
export const SORT_KEYS = Object.keys(SORTS);
export async function listProducts(ctx, { query, category, sort = 'points', cursor, limit = 20 }) {
  let items = (await floor(ctx)).filter(item => !category || item.category_slug === category);
  if (query) {
    const judge = scorer(query);
    items = items.map(item => ({ item, score: judge({ title: item.name, line: item.tagline, body: item.description }) })).filter(row => row.score)
      .sort((a, b) => b.score - a.score || a.item.rank - b.item.rank).map(row => row.item);
  } else items = items.sort(SORTS[sort]);
  const page = pageOf(items, { cursor, limit });
  return { products: page.items.map(productCard), total: page.total, next_cursor: page.next_cursor };
}

const midnight = now => new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() + 1)).toISOString();
export async function leaderboard(ctx, { board = 'today', category, cursor, limit = 20 }) {
  const all = await floor(ctx), order = board === 'today' ? today(all) : all;
  const page = pageOf(order.filter(item => !category || item.category_slug === category), { cursor, limit });
  return {
    board, category: category || null, products: page.items.map((item, index) => ({ position: page.from + index + 1, ...productCard(item) })),
    total: page.total, next_cursor: page.next_cursor, ...(board === 'today' ? { resets_at: midnight(ctx.now()) } : {}),
  };
}

/** What standing at a rank takes, for a live product or for one that has not launched. */
export async function planClimb(ctx, { product, target_rank: wanted = 1 }) {
  const items = await floor(ctx), me = product ? await findProduct(ctx, product) : null;
  if (!me && product === undefined && !items.length) throw new ApiError(404, 'Nothing is live on The Floor yet.');
  const target = Math.min(wanted, Math.max(1, items.length + (me ? 0 : 1)));
  const plan = climb(items, target, me), needed = plan.points_needed;
  const holder = plan.now_held_by ? items.filter(item => item.slug !== me?.slug)[target - 1] : null;
  const there = Boolean(plan.already_there) || (me ? Number(me.rank) <= target : needed === 0);
  const ways = [];
  if (!me) {
    if (ctx.sells) ways.push({ way: 'Instant Launch', points: 10, cost_usd: 1, note: 'Goes live as soon as the payment is confirmed, with 10 permanent points and a dofollow link.' });
    if (ctx.sells && needed > 10) ways.push({ way: 'Buy points after launching', points: Math.max(10, needed - 10), cost_usd: plan.extra_points_to_buy / 10, note: 'Each point costs $0.10. The smallest purchase is 10 points.' });
    ways.push({ way: 'Free launch', points: 0, cost_usd: 0, note: 'Joins the free queue and earns its points after it goes live.' });
  }
  if (!there && (me || !ctx.sells)) {
    if (!Number(me?.badge)) ways.push({ way: 'Digivated badge on the product’s own site', points: 30, cost_usd: 0, note: 'Counts for as long as the badge stays up, and gives the listing a dofollow link too.' });
    ways.push({ way: 'Upvotes from signed-in visitors', points: 1, cost_usd: 0, note: `One point each. ${needed} would close the gap.` });
    ways.push({ way: 'New visitors from the product’s referral link', points: 1, cost_usd: 0, note: 'One point each for 30 days, up to 100 a day.' });
    ways.push({ way: 'Verified reviews of other products', points: 2, cost_usd: 0, note: 'Two points each for 30 days, up to 5 reviews a day.' });
    if (ctx.sells) ways.push({ way: 'Buy points', points: Math.max(10, needed), cost_usd: Math.max(10, needed) / 10, note: 'Each point costs $0.10. The smallest purchase is 10 points.' });
  }
  return {
    product: me ? productCard(me) : null, target_rank: target, already_there: there, points_needed: there ? 0 : needed,
    held_by: holder && !there ? { name: holder.name, slug: holder.slug, page_url: link('/p/' + holder.slug), points: Number(holder.total_points) || 0 } : null,
    cost_usd: there ? 0 : me ? Math.max(10, needed) / 10 : plan.total_usd ?? 1, ways,
    note: 'This is where the board stands now. Other products can move at any time, and points do not promise traffic or sales.',
  };
}

export async function launchOptions(ctx) {
  const quote = await remember(ctx, 'quote', 30, () => rows(ctx.db().rpc('digivated_v2_launch_quote')));
  const capacity = Number(quote.capacity) || 0, booked = Number(quote.booked) || 0;
  return {
    free: {
      price_usd: 0, next_open_date: day(quote.date) || null, places_that_day: capacity, places_left: Math.max(0, capacity - booked), stays_live_days: WALL.freeDays,
      dofollow_link: false,
      note: 'Goes live just after midnight UTC, one launch per maker per day. Each maker can have up to three active or queued projects. A verified site badge adds 30 points and a dofollow link for free.',
    },
    instant: {
      price_usd: WALL.instantLaunchCents / 100, price_usd_after_three_projects: 5, points_included: WALL.instantPoints, expected_rank_now: Number(quote.instantRank) || null, dofollow_link: true,
      note: 'Goes live as soon as Stripe confirms the payment and stays live.',
    },
    what_you_need: {
      name: 'Up to 70 characters', website: 'A public https address', tagline: 'One line, up to 130 characters', category: 'One of the seven product categories',
      logo: 'PNG, JPG or WebP, square looks best', description: 'Optional, up to 4,000 characters',
    },
    submit_url: link('/submit'),
    launch_link: { template: ctx.sells ? LAUNCH_LINK : FREE_LAUNCH_LINK, note: 'For a maker who is not signed in here. Put the listing in this address, with each value URL-encoded, and give them the link. It opens the launch form filled in, and they check it and submit it.' + (ctx.sells ? ' launch is free or instant.' : '') },
    pricing_url: link('/pricing'),
  };
}

const REASONS = {
  base: 'launched', bought: 'bought points', wallet_spend: 'used wallet points', daily_sub: 'daily plan points', referral_visit: 'visitors', referral_buyer: 'a buyer sent by the maker',
  feedback: 'a review the maker wrote', badge_bonus: 'the site badge', streak_bonus: 'the discovery streak', upvote: 'upvotes',
};
const brief = row => ({ slug: row.slug, name: row.name, page_url: link('/p/' + row.slug), logo_url: logoOf(row) });
export async function liveActivity(ctx) {
  const live = await remember(ctx, 'live', 60, () => rows(ctx.db().rpc('digivated_v2_live')));
  return {
    products_live: Number(live.products) || 0, clicks_sent_to_makers: Number(live.clicks) || 0, launched_today: Number(live.fresh_today) || 0,
    latest_points: live.activity.map(row => ({ ...brief(row), points: Number(row.value), from: REASONS[row.bucket] || 'points', at: new Date(row.at).toISOString() })),
    climbing_today: live.today.map(row => ({ ...brief(row), points: Number(row.value) })),
    just_launched: live.fresh.map(row => ({ ...brief(row), at: new Date(row.at).toISOString() })),
    most_upvoted: live.upvoted.map(row => ({ ...brief(row), upvotes: Number(row.value) })),
    most_visited_last_30_days: live.clicked.map(row => ({ ...brief(row), clicks: Number(row.value) })),
    points_running_out: live.expiring.map(row => ({ ...brief(row), points: Number(row.value), at: new Date(row.at).toISOString() })),
  };
}

export async function dailyResults(ctx, { date, limit = 50 } = {}) {
  if (date && (!Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) throw new ApiError(400, 'That is not a calendar date.', 'Use YYYY-MM-DD, for example 2026-12-27.');
  const db = ctx.db();
  const dates = (await remember(ctx, 'days', 300, () => rows(db.from('daily_snapshots').select('snapshot_date').order('snapshot_date', { ascending: false }).limit(90)))).map(row => day(row.snapshot_date));
  const wanted = date || dates[0];
  if (!wanted) throw new ApiError(404, 'No day has finished yet.', 'The first result appears after midnight UTC.');
  if (!dates.includes(wanted) && wanted >= new Date(ctx.now()).toISOString().slice(0, 10)) throw new ApiError(404, 'That day has not finished yet.', 'Use get_leaderboard with the today board for what is happening now.');
  const saved = await remember(ctx, 'day:' + wanted, 3600, () => rows(db.from('daily_snapshots').select('snapshot_date,rankings').eq('snapshot_date', wanted).maybeSingle()));
  if (!saved) throw new ApiError(404, `There is no result saved for ${wanted}.`, 'Saved days: ' + dates.slice(0, 14).join(', ') + '.');
  const ranking = saved.rankings || [];
  return {
    date: wanted, page_url: link('/daily/' + wanted), other_dates: dates.filter(value => value !== wanted).slice(0, 30), total: ranking.length,
    products: ranking.slice(0, limit).map((row, index) => ({ position: index + 1, slug: row.slug, name: row.name, tagline: row.tagline || '', page_url: link('/p/' + row.slug), points: Number(row.points) || 0, clicks: Number(row.clicks) || 0 })),
  };
}

/* ---------- Community, news and tools ---------- */

const parse = raw => { try { return JSON.parse(raw); } catch { return null; } };
const readMany = async (redis, ids, key) => ids.length ? (await redis(['MGET', ...ids.map(key)])).map(parse) : [];

const makerKey = maker => HANDLE_PATTERN.test(maker.handle || '') ? maker.handle : maker.id;
const allThreads = ctx => remember(ctx, 'threads', 120, async () => {
  const redis = ctx.redis();
  const ids = await redis(['ZREVRANGE', 'digivated:threads:all', 0, 299]);
  return (await readMany(redis, ids, threadKey)).filter(item => item?.status === 'published');
});
const allMakers = ctx => remember(ctx, 'makers', 300, async () => {
  const redis = ctx.redis();
  const ids = (await redis(['ZREVRANGE', 'digivated:creator:public', 0, 499])).filter(id => !UNLISTED_FROM_PEOPLE.has(id));
  const [profiles, names] = await Promise.all([readMany(redis, ids, id => 'digivated:creator:profile:' + id), makerNames(ctx).catch(() => null)]);
  return profiles.flatMap((profile, index) => {
    if (!isPublicProfile(profile)) return [];
    const maker = { ...profile, id: ids[index] };
    return [{ ...maker, url: makerPage(names, maker, makerKey(maker) === maker.id ? '/creator?id=' + maker.id : '/@' + maker.handle) }];
  });
});
const allNews = ctx => remember(ctx, 'news', 300, async () => {
  const redis = ctx.redis();
  const ids = await redis(['ZREVRANGE', NEWS + 'index:published', 0, 299]);
  const records = (await readMany(redis, ids, id => NEWS + 'public:' + id)).filter(Boolean);
  return assembleNews(records, { now: ctx.now(), limit: 300 }).items;
});

const SKIP = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'what', 'which', 'where', 'who', 'how', 'does', 'can', 'are', 'you', 'your', 'about', 'any', 'some', 'find', 'show', 'get', 'digivated', 'of', 'to', 'in', 'on', 'is', 'it', 'an', 'or', 'do', 'me', 'my', 'by', 'at', 'much', 'many', 'best', 'good', 'like', 'want', 'need']);
const plain = value => String(value ?? '').normalize('NFKD').replace(/\p{M}/gu, '');
const anyCase = word => word.replace(/\p{L}/gu, letter => `[${letter}${letter.toUpperCase()}]`);
/** What one typed word looks for. Up to three letters count only as a word of their own, so “mac” finds macOS and never machines.
 *  Longer ones also find their other forms and what is built from them: users and user, stories and story, coding and code, task and taskboard. */
function lookFor(word) {
  const one = word === 'news' || word.length < 4 ? word : word.replace(/(?<=x|ch|sh|ss)es$|(?<=[^s])s$/, '');
  const [, stem = ''] = /^(.{3,}?)(?:ies?|y)$/.exec(one) || [], [, root = ''] = /^(.{3,}?)(?:e|ing|ers?|ed)$/.exec(one) || [];
  const forms = [
    one.length > 3 ? anyCase(one) : `${anyCase(one)}(?:[sS]?(?!\\p{L})|(?=\\p{Lu}))`,
    stem && anyCase(stem) + '(?:[yY]|[iI][eE][sS]?)(?!\\p{L})',
    root && anyCase(root) + (root.length > 4 ? '' : '(?:[eE][sSdDrR]?|[eE][rR][sS]|[iI][nN][gG])(?!\\p{L})'),
  ];
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${forms.filter(Boolean).join('|')})`, 'u');
}
/** Scores a title, a line and a longer text against what someone typed. Whole titles win, then titles, then the rest. */
function scorer(query) {
  const whole = plain(query).trim().toLowerCase();
  const terms = [...new Set(whole.match(/[\p{L}\p{N}]{2,}/gu) || [])];
  const useful = terms.filter(word => !SKIP.has(word)).slice(0, 8);
  const tests = (useful.length ? useful : terms.slice(0, 8)).map(lookFor);
  return ({ title = '', line: short = '', body = '' }) => {
    const [first, second, rest] = [title, short, body].map(plain);
    let score = 0, hits = 0;
    for (const test of tests) {
      const worth = test.test(first) ? 10 : test.test(second) ? 5 : test.test(rest) ? 2 : 0;
      if (worth) hits++;
      score += worth;
    }
    if (!hits) return 0;
    return score * hits / tests.length + (first.toLowerCase() === whole ? 40 : 0);
  };
}

export const SEARCH_TYPES = ['product', 'maker', 'thread', 'news', 'help', 'tool'];
const SOURCES = {
  async product(ctx, judge) {
    return (await floor(ctx)).map(item => ({ id: 'product:' + item.slug, title: item.name, url: link('/p/' + item.slug), summary: line(item.tagline, 200), score: judge({ title: item.name, line: item.tagline, body: `${item.category_slug} ${item.description || ''}` }) }));
  },
  async maker(ctx, judge) {
    return (await allMakers(ctx)).map(item => {
      const summary = line([item.headline, item.building && 'Building ' + item.building, item.bio].filter(Boolean).join('. '), 200);
      return { id: 'maker:' + makerKey(item), title: line(item.name, 60), url: link(item.url), summary: summary || 'A maker on Digivated', score: judge({ title: `${item.name} ${item.handle || ''}`, line: summary, body: (item.skills || []).join(' ') }) * .9 };
    });
  },
  async thread(ctx, judge) {
    return (await allThreads(ctx)).map(item => ({ id: 'thread:' + item.slug, title: item.title, url: link('/threads/' + item.slug), summary: line(item.body, 200) || (forumBySlug[item.forum]?.name || 'Threads'), score: judge({ title: item.title, line: '', body: item.body }) }));
  },
  async news(ctx, judge) {
    return (await allNews(ctx)).map(item => ({ id: 'news:' + item.id, title: item.headline, url: link(newsStoryPath(item)), summary: line(item.summary, 200), score: judge({ title: item.headline, line: item.summary, body: item.sourceName }) * .8 }));
  },
  async help(ctx, judge, query, alone) {
    // Next to products and people, only an answer that covers most of the question belongs.
    return ctx.help.find(query).filter(({ fit }) => alone || fit >= .5).map(({ item, score, fit }) => ({
      id: 'help:' + item.id, title: item.title, url: link(item.path), summary: line(item.text, 200), score: score * (alone ? 1 : .85), fit,
    }));
  },
  async tool(ctx, judge, query, alone) {
    const about = item => ({ id: 'tool:' + item.id, title: item.name, url: item.href, summary: `${item.category}, from Digivated’s list of useful tools` });
    // Asked for tools alone, loose matches help. Next to products and help, only a tool named or filed under the words belongs.
    if (alone) return matchTools(query, resourceGroups, 40).map((item, index) => ({ ...about(item), score: 6 - index * .1 }));
    return resourceGroups.flatMap(group => group.links.map(item => ({
      ...about({ id: item.id, name: item.label, href: item.href, category: group.title }), score: judge({ title: item.label.replace(/\.[a-z]{2,}$/i, '').replaceAll('.', ' '), line: group.title }) * .6,
    })));
  },
};

const ASKS = /^\s*(?:how|what|when|where|why|which|who|can|could|do|does|is|are|will|should)\b|\?\s*$/i;
/** One search over everything public on the site. A source that does not answer is left out and named. */
export async function searchAll(ctx, { query, type, limit = 10 }) {
  const judge = scorer(query), types = type ? [type] : SEARCH_TYPES, missing = [];
  const found = await Promise.all(types.map(async name => {
    try { return (await SOURCES[name](ctx, judge, query, Boolean(type))).filter(item => item.score > 0).map(item => ({ ...item, type: name })); }
    catch (error) { asApiError(error); missing.push(name); return []; }
  }));
  if (missing.length === types.length) throw new ApiError(503, 'Search is not answering right now.', 'Try again in a minute.');
  // A question Digivated has answered itself is not about the news, even when a headline shares its words, and its answer goes before a product that only sounds alike.
  if (found.some(list => list.some(item => item.fit >= .75))) for (const item of found.flat()) item.score *= item.type === 'news' ? .4 : item.fit >= .75 && ASKS.test(query) ? 1.6 : 1;
  // Without a chosen type, no single kind of result fills the whole list, and weak matches stay out of it.
  const share = type ? limit : Math.max(3, Math.ceil(limit * .6));
  const ranked = found.flatMap(list => list.sort((a, b) => b.score - a.score).slice(0, share)).sort((a, b) => b.score - a.score);
  const best = ranked.filter(item => type || item.score >= ranked[0].score * .25).slice(0, limit);
  return { results: best.map(({ score: _score, fit: _fit, ...item }) => item), ...(missing.length ? { not_searched: missing } : {}) };
}

export async function browseThreads(ctx, { forum, sort = 'trending', query = '', cursor, limit = 20 }) {
  const offset = readCursor(cursor);
  const { threads, total } = await remember(ctx, ['list', forum, sort, query, offset].join('|'), 60, () => listThreads(ctx.redis(), { forum, sort, offset, query, now: ctx.now() }));
  return {
    threads: threads.slice(0, limit).map(item => ({
      slug: item.slug, title: item.title, excerpt: item.excerpt || '', forum: item.forum, author: item.author.name, page_url: link('/threads/' + item.slug),
      upvotes: Number(item.votes) || 0, replies: Number(item.comments) || 0, created_at: item.createdAt,
    })), total, next_cursor: cursorAt(offset + limit, total),
  };
}
export async function browseNews(ctx, { category, query, cursor, limit = 20 }) {
  let items = (await allNews(ctx)).filter(item => !category || item.category === category);
  if (query) {
    const judge = scorer(query);
    items = items.filter(item => judge({ title: item.headline, line: item.summary, body: item.sourceName }));
  }
  const page = pageOf(items, { cursor, limit });
  return {
    stories: page.items.map(item => ({
      id: 'news:' + item.id, headline: item.headline, summary: line(item.summary, 400), category: item.category, source: item.sourceName, source_url: item.sourceUrl || null,
      published_at: item.sourcePublishedAt, page_url: link(newsStoryPath(item)),
    })), total: page.total, next_cursor: page.next_cursor,
  };
}

export async function threadDetails(ctx, slug) {
  if (!SLUG.test(slug || '') || slug.length > 100) throw new ApiError(404, 'That thread does not exist.');
  return remember(ctx, 'thread:' + slug, 60, async () => {
    const redis = ctx.redis(), id = await redis(['GET', 'digivated:thread:slug:' + slug]);
    const subject = id ? await resolveSubject(redis, 'thread', id) : null;
    if (!subject) throw new ApiError(404, 'That thread does not exist or was removed.');
    const [raw, votes, comments] = await Promise.all([redis(['GET', threadKey(id)]), redis(['SCARD', 'digivated:thread:voters:' + id]), readComments(redis, subject)]);
    const thread = parse(raw);
    return {
      id, slug, title: thread.title, body: thread.body || '', forum: thread.forum, forum_name: forumBySlug[thread.forum]?.name || 'General', author: thread.authorName, created_at: thread.createdAt,
      page_url: link('/threads/' + slug), upvotes: Number(votes) || 0,
      replies: comments.slice().reverse().slice(0, 60).map(item => ({ id: item.id, author: item.author.name, text: item.body, date: item.date, ...(item.replyTo ? { reply_to: item.replyTo } : {}) })),
    };
  });
}
export async function makerDetails(ctx, key) {
  const wanted = String(key || '').replace(/^@/, '').toLowerCase(), makers = await allMakers(ctx);
  let maker = makers.find(item => item.id === wanted || (item.handle && item.handle.toLowerCase() === wanted));
  // A profile page is at /creator/ and the person’s name, which the site’s own index turns back into the person.
  if (!maker) { const id = idForSlug(await makerNames(ctx), wanted); maker = id && makers.find(item => item.id === id); }
  if (!maker) throw new ApiError(404, 'That maker does not have a public profile.', 'Look them up with search and the type maker.');
  const products = (await floor(ctx)).filter(item => item.user_id === maker.id);
  return {
    name: maker.name, handle: maker.handle || null, headline: maker.headline || '', bio: maker.bio || '', building: maker.building || '', skills: Array.isArray(maker.skills) ? maker.skills.slice(0, 8) : [],
    website_url: maker.website || null, page_url: link(maker.url), products: products.map(productCard),
  };
}
/** People with a public profile, the latest to join or change it first. */
export async function listMakers(ctx, limit = 30) {
  return (await allMakers(ctx)).slice(0, limit).map(maker => ({ name: line(maker.name, 60), about: line(maker.headline || (maker.building && 'Building ' + maker.building) || maker.bio, 160), page_url: link(maker.url) }));
}
export async function newsDetails(ctx, id) {
  if (!validNewsId(id)) throw new ApiError(404, 'That story does not exist.');
  const found = await remember(ctx, 'story:' + id, 300, () => loadNewsStory(ctx.redis(), id, ctx.now()));
  if (!found) throw new ApiError(404, 'That story is no longer available.');
  const { story } = found;
  return {
    id, headline: story.headline, summary: story.summary, details: story.details || '', why_it_matters: story.whyItMatters || '', category: story.category,
    source: story.sourceName, source_url: story.sourceUrl, published_at: story.sourcePublishedAt, page_url: link(newsStoryPath(story)),
  };
}
export function toolDetails(id) {
  for (const group of resourceGroups) {
    const found = group.links.find(item => item.id === id);
    if (found) return { name: found.label, url: found.href, category: group.title, page_url: link('/tools/' + group.slug), others: group.links.filter(item => item !== found).slice(0, 12).map(item => ({ name: item.label, url: item.href })) };
  }
  throw new ApiError(404, 'That tool is not in Digivated’s list.');
}
export function helpDetails(id, known = help) {
  const found = known.find(item => item.id === id);
  if (!found) throw new ApiError(404, 'There is no help topic with that name.', 'Search with the type help to find one.');
  return { id, title: found.title, text: found.text, page_url: link(found.path) };
}
