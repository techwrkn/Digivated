// Test mode: what a maker's tools answer to the public test key. A made-up maker, Ada Moreno, has one live product, and
// every answer is worked out from it with the site's own checks and words. Nothing is saved, posted, charged or fetched.
// An account marked for app reviewers gets the same sample after a normal sign-in. What it launches or changes is kept for
// a day and only it can see it, so one step follows from the last and nothing of a test ever reaches the site.
import { threadSlug } from '../../src/data/forums.mjs';
import { listingFields, urlField } from '../v2-store.mjs';
import { ApiError, floor, link } from './data.mjs';
import { EXAMPLE } from './limits.mjs';
import {
  alreadyLive, alreadyQueued, badgeAnswer, badLogo, changedIn, checkoutAnswer, dayBefore, EDIT_HINT, forProduct, held, launchFields, listingOf, NEXT, ownCard,
  pickOwn, planIsFull, profileAnswer, profileChanges, replyAnswer, STATUS, statsOf, threadAnswer, threadIn, unreadable, uuidFrom, websiteOf,
} from './maker.mjs';

/** Said next to every made-up answer, so nobody takes it for a real one. */
export const MADE_UP = 'Test mode: this answer is made up. Nothing was saved, posted, charged or fetched.';
export const SAMPLE = 'Sample account: this data is made up. What it launches or changes is kept for a day and only shown here. Nothing was published, posted or charged.';
/** The page that explains all this. */
const ABOUT = link(EXAMPLE.guide);
/** The same page as the link of something a sample account made. It still names the thing, so an app can send the link back. */
const about = path => link(`/developers/api?from=${path}#sandbox`);

/* ---------- The made-up maker ---------- */

const PROFILE = { name: 'Ada Moreno', handle: EXAMPLE.handle, headline: 'Making small tools', bio: 'Ada builds small tools.', location: 'Lisbon', building: 'Example App', skills: ['Design', 'TypeScript'], website: 'https://example.com/' };
// Each day since the launch, today last: visits, then the points from upvotes, visitors and reviews written.
const DAYS = [[31, 5, 4, 0], [22, 3, 2, 0], [14, 1, 0, 2], [9, 0, 0, 0], [7, 1, 1, 2], [11, 0, 0, 0], [8, 1, 2, 0], [6, 0, 0, 0], [5, 1, 1, 2], [5, 2, 2, 2]];
const BUCKETS = ['upvote', 'referral_visit', 'feedback'];
const sum = column => DAYS.reduce((total, row) => total + row[column], 0), pointsOf = rows => rows.reduce((total, [, ...points]) => total + points.reduce((a, b) => a + b), 0);
const SCORE = { rank: 12, total_points: pointsOf(DAYS), today_points: pointsOf(DAYS.slice(-1)), upvotes: sum(1), outbound_clicks: sum(0) };

const launchedOn = now => dayBefore(now, DAYS.length - 1);
const FIRST = EXAMPLE.slug;
const exampleApp = now => ({
  id: uuidFrom(FIRST), slug: FIRST, name: 'Example App', tagline: 'Plan your week in one minute', description: 'Example App turns a list of tasks into a week you can finish.',
  url: 'https://example.com', logo_url: 'https://example.com/logo.png', category_slug: 'productivity', status: 'active', free_expires_at: dayBefore(now, DAYS.length - 1 - 30),
});
const own = (ctx, products, wanted, options) => pickOwn(products, wanted, { ...options, now: ctx.now(), sells: ctx.sells });

/* ---------- What a sample account launched and changed ---------- */

const sampleKey = ctx => 'digivated:ai:sample:' + ctx.user.id;
/** The maker as they are now: always the same for the test key, with the last day's changes for a sample account. */
async function maker(ctx) {
  const now = ctx.now(), kept = ctx.user.sample && await ctx.redis()(['GET', sampleKey(ctx)]);
  if (!kept) return { products: [exampleApp(now)], profile: PROFILE };
  const { products, profile } = JSON.parse(kept), today = dayBefore(now, 0);
  // A queued product goes live when its day comes, as it would on the site.
  return { profile, products: products.map(item => item.status === 'queued' && item.queue_release_date <= today ? { ...item, status: 'active', launched_on: item.queue_release_date, free_expires_at: dayBefore(Date.parse(item.queue_release_date), -30) } : item) };
}
const keep = async (ctx, now) => { if (ctx.user.sample) await ctx.redis()(['SET', sampleKey(ctx), JSON.stringify(now), 'EX', 86_400]); };
const swap = (products, changed) => products.map(item => item.id === changed.id ? changed : item);
const pageOf = (ctx, { slug }) => ctx.user.sample && slug !== FIRST ? about('/p/' + slug) : link('/p/' + slug);

const BADGE = 30, NEW = { ...SCORE, total_points: 0, today_points: 0, upvotes: 0, outbound_clicks: 0 };
/** Where a live product stands. For a sample account its rank is the one its points would have on the real board. */
async function scoreOf(ctx, item) {
  if (item.status !== 'active') return null;
  const score = item.slug === FIRST ? SCORE : NEW, badge = item.badge_on ? BADGE : 0, total = score.total_points + badge;
  return {
    ...score, total_points: total, today_points: score.today_points + (item.badge_on === dayBefore(ctx.now(), 0) ? badge : 0),
    ...(ctx.user.sample ? { rank: 1 + (await floor(ctx)).filter(row => Number(row.total_points) >= total).length } : {}),
  };
}
/** A sample account's live products, in the shape of rows on the board. Public tools find them by name, for this account only. */
export async function samples(ctx) {
  const { products, profile } = await maker(ctx);
  return Promise.all(products.filter(item => item.status === 'active').map(async item => {
    const score = await scoreOf(ctx, item), badge = item.badge_on ? BADGE : 0, at = (item.launched_on || launchedOn(ctx.now())) + 'T00:00:05.000Z';
    return { ...item, ...score, badge, earned: score.total_points - badge, launched_at: at, created_at: at, maker: { name: profile.name, url: '/@' + PROFILE.handle }, ...(item.slug === FIRST ? {} : { page: pageOf(ctx, item) }) };
  }));
}

const notices = now => {
  const ago = hours => new Date(now - hours * 3600_000).toISOString(), page = link('/p/' + FIRST);
  return [
    { title: 'Someone replied to your post', text: 'Sam Okafor replied to your thread What did you ship this week?: Congratulations on the launch.', type: 'reply', url: about('/threads/what-did-you-ship-this-week'), at: ago(2), unread: true },
    { title: 'You received new upvotes', text: '2 upvotes today on your project Example App', type: 'upvote', url: page, at: ago(5), unread: true },
    { title: 'Update on The Floor', text: 'Example App is live on The Floor', type: 'wall', url: page, at: launchedOn(now) + 'T00:00:05.000Z', unread: false },
  ];
};

/* ---------- Checks that stand in for the outside world ---------- */

/** Names that end in .invalid never exist, so they show what a website that cannot be opened looks like. */
function opened(url) {
  if (/\.invalid$/.test(new URL(url).hostname)) throw unreadable('There is nothing at that address.');
  return url;
}
function logoAt(value) {
  try { return opened(urlField(value, { https: true })); } catch { throw badLogo(); }
}
async function pay(ctx, item, product, { points, pack_usd: pack, dofollow } = {}) {
  const { checkoutOffer, recurring } = await import('../v2-payments.mjs');
  const offer = checkoutOffer({ kind: item, listing: product?.id, requestId: uuidFrom('test'), points, amount: pack && pack * 100, dofollow });
  if (item === 'instant_launch' && product.extra_project) offer.amount = 500;
  return checkoutAnswer(offer, product, { cents: offer.amount, interval: recurring.get(item), url: ABOUT, expiresAt: ctx.now() + 35 * 60_000 });
}

/* ---------- One answer for every tool that needs a sign-in ---------- */

export const sandbox = {
  whoami: async ctx => ({ id: ctx.user.sample ? await (await import('./oauth.mjs')).publicId(ctx.redis(), ctx.user.id) : 'prf_test', name: (await maker(ctx)).profile.name, nickname: '@' + PROFILE.handle }),
  async get_my_account(ctx) {
    const { products, profile } = await maker(ctx), count = status => products.filter(item => item.status === status).length;
    return {
      name: profile.name, handle: PROFILE.handle, profile_url: link('/@' + PROFILE.handle), profile_complete: true, headline: profile.headline, bio: profile.bio, wallet_points: 20, founding_maker: false,
      live_products: count('active'), queued_products: count('queued'), free_places_left: Math.max(0, 3 - count('active') - count('queued')), discovery_streak: { day: 4, of: 30, done_today: false, points_saved: 3 },
      unread_notifications: notices(ctx.now()).filter(item => item.unread).length, dashboard_url: link('/dashboard'),
    };
  },
  async list_my_products(ctx) {
    const { products } = await maker(ctx);
    return { products: await Promise.all(products.map(async item => {
      const card = ownCard(item, await scoreOf(ctx, item), ctx.now(), ctx.sells), url = pageOf(ctx, item);
      return { ...card, page_url: url, referral_url: card.referral_url && item.slug !== FIRST ? url : card.referral_url };
    })) };
  },
  async get_my_stats(ctx, { product, days }) {
    const now = ctx.now(), date = at => dayBefore(now, DAYS.length - 1 - at), item = own(ctx, (await maker(ctx)).products, product, { live: true });
    const past = item.slug === FIRST ? DAYS : [], ledger = past.flatMap(([, ...given], at) => given.map((points, kind) => ({ bucket: BUCKETS[kind], points, created_at: date(at) })));
    if (item.badge_on) ledger.push({ bucket: 'badge_bonus', points: BADGE, created_at: item.badge_on });
    const stats = statsOf(item, await scoreOf(ctx, item), { days, now, clicks: past.map(([clicks], at) => ({ click_date: date(at), clicks })), ledger });
    return { ...stats, product: { ...stats.product, page_url: pageOf(ctx, item) } };
  },
  list_my_notifications(ctx, { unread_only: unreadOnly, limit }) {
    const all = notices(ctx.now()), unread = all.filter(item => item.unread);
    return { unread: unread.length, notifications: (unreadOnly ? unread : all).slice(0, limit) };
  },
  read_website(ctx, { url }) {
    const page = opened(websiteOf(url)), at = path => new URL(path, page).href;
    return {
      url: page, name: 'My Next App', title: 'My Next App: find any note in two words', description: 'A calm notebook for busy people.', headings: ['H1 Find any note in two words', 'H2 How it works'],
      text: 'My Next App: find any note in two words. Write things down as they come. When you need one again, two words are enough to find it.', logo_candidates: [at('/logo.png')], links: [{ title: 'Pricing', url: at('/pricing') }],
    };
  },

  async launch_product(ctx, args) {
    const now = await maker(ctx), instant = args.plan === 'instant', { website, fields, known } = launchFields(args, now.products), tomorrow = dayBefore(ctx.now(), -1);
    const answer = (item, more) => ({ product: listingOf(item), page_url: pageOf(ctx, item), goes_live_on: item.status === 'queued' ? item.queue_release_date : null, checkout: null, ...more });
    const payFor = async item => ({ checkout: await pay(ctx, 'instant_launch', item), next_step: item.status === 'active' ? NEXT.stay : NEXT.pay });
    if (known) {
      if (known.status === 'active' && !instant) throw alreadyLive(known, ctx.sells);
      if (known.status === 'queued' && !instant) return { ...alreadyQueued(known), page_url: pageOf(ctx, known) };
      if (!ctx.sells) throw held(known, ctx.now(), false);
      if (args.preview) return answer(known, { status: 'preview', next_step: NEXT.saved(known.extra_project ? 5 : 1) });
      return answer(known, { status: STATUS[known.status], ...await payFor(known) });
    }
    const extra = now.products.filter(item => item.status !== 'paused').length >= 3;
    if (extra && !instant) throw planIsFull(ctx.sells);
    if (now.products.length > 10) throw new ApiError(429, 'This sample account already has ten launches.', 'They are cleared a day after the last change.');
    const item = {
      ...fields, id: crypto.randomUUID(), category_slug: fields.category, logo_url: args.logo_url ? logoAt(args.logo_url) : new URL('/logo.png', opened(website)).href,
      status: extra ? 'paused' : 'queued', extra_project: extra, queue_release_date: extra ? null : tomorrow,
    };
    if (args.preview) return answer(item, { status: 'preview', ...(instant ? { goes_live_on: null } : {}), next_step: NEXT.preview(instant ? { price: extra ? 5 : 1 } : { date: tomorrow }) });
    await keep(ctx, { ...now, products: [...now.products, item] });
    return answer(item, instant ? { status: 'waiting_for_payment', ...await payFor(item) } : { status: 'in_queue', next_step: NEXT.queued(tomorrow) });
  },
  async update_product(ctx, { product, tagline, description, category, logo_url: logo }) {
    const changed = changedIn({ tagline, description, category, logo }, EDIT_HINT), now = await maker(ctx), item = own(ctx, now.products, product);
    if (item.status === 'paused') throw held(item, ctx.now(), ctx.sells);
    const fields = listingFields({ ...item, tagline: tagline ?? item.tagline, description: description ?? item.description, category: category ?? item.category_slug });
    const next = { ...item, tagline: fields.tagline, description: fields.description, category_slug: fields.category, logo_url: logo ? logoAt(logo) : item.logo_url };
    await keep(ctx, { ...now, products: swap(now.products, next) });
    return { product: listingOf(next), page_url: pageOf(ctx, item), changed };
  },
  async verify_badge(ctx, { product, page_url: pageUrl }) {
    const now = await maker(ctx), item = own(ctx, now.products, product, { live: true }), url = pageUrl ? opened(websiteOf(pageUrl)) : item.url, found = !/\/no-badge\/?$/.test(url);
    if (found && !item.badge_active) await keep(ctx, { ...now, products: swap(now.products, { ...item, badge_active: true, is_dofollow: true, badge_on: dayBefore(ctx.now(), 0) }) });
    return badgeAnswer(item, url, found);
  },
  create_checkout: async (ctx, args) => pay(ctx, args.item, forProduct(args) ? own(ctx, (await maker(ctx)).products, args.product, { live: args.item !== 'instant_launch' }) : null, args),

  async update_my_profile(ctx, given) {
    const { changedProfile } = await import('../creator-profile.mjs'), now = await maker(ctx), done = changedProfile(now.profile, profileChanges(given));
    if (done.error) throw new ApiError(done.status, done.error);
    await keep(ctx, { ...now, profile: done.profile });
    return profileAnswer(done.profile);
  },
  async start_thread(ctx, given) {
    const { threadWords } = await import('../threads.mjs'), { forum, title } = threadWords(given);
    const slug = threadSlug(title, crypto.randomUUID()), answer = threadAnswer({ slug, title, forum }, (await maker(ctx)).profile.name);
    return ctx.user.sample ? { ...answer, page_url: about('/threads/' + slug) } : answer;
  },
  async reply_to_thread(ctx, { thread, text }) {
    const slug = threadIn(thread), words = slug.replace(/-[a-f0-9]{8}$/, '').replaceAll('-', ' ');
    const answer = replyAnswer({ id: crypto.randomUUID(), name: (await maker(ctx)).profile.name, body: text }, slug, words.charAt(0).toUpperCase() + words.slice(1));
    return ctx.user.sample ? { ...answer, page_url: about('/threads/' + slug) } : answer;
  },
};
