// Test mode: what a maker's tools answer to the public test key. A made-up maker, Ada Moreno, has one live product, and
// every answer is worked out from it with the site's own checks and words. Nothing is saved, posted, charged or fetched.
import { threadSlug } from '../../src/data/forums.mjs';
import { listingFields, urlField } from '../v2-store.mjs';
import { ApiError, link } from './data.mjs';
import {
  alreadyLive, badgeAnswer, badLogo, changedIn, checkoutAnswer, dayBefore, EDIT_HINT, forProduct, launchFields, listingOf, NEXT, ownCard,
  pickOwn, profileAnswer, profileChanges, replyAnswer, statsOf, threadAnswer, threadIn, unreadable, uuidFrom, websiteOf,
} from './maker.mjs';

/** Said next to every made-up answer, so nobody takes it for a real one. */
export const MADE_UP = 'Test mode: this answer is made up. Nothing was saved, posted, charged or fetched.';

/* ---------- The made-up maker ---------- */

const PROFILE = { name: 'Ada Moreno', handle: 'example', headline: 'Making small tools', bio: 'Ada builds small tools.', location: 'Lisbon', building: 'Example App', skills: ['Design', 'TypeScript'], website: 'https://example.com/' };
// Each day since the launch, today last: visits, then the points from upvotes, visitors and reviews written.
const DAYS = [[31, 5, 4, 0], [22, 3, 2, 0], [14, 1, 0, 2], [9, 0, 0, 0], [7, 1, 1, 2], [11, 0, 0, 0], [8, 1, 2, 0], [6, 0, 0, 0], [5, 1, 1, 2], [5, 2, 2, 2]];
const BUCKETS = ['upvote', 'referral_visit', 'feedback'];
const sum = column => DAYS.reduce((total, row) => total + row[column], 0), pointsOf = rows => rows.reduce((total, [, ...points]) => total + points.reduce((a, b) => a + b), 0);
const SCORE = { rank: 12, total_points: pointsOf(DAYS), today_points: pointsOf(DAYS.slice(-1)), upvotes: sum(1), outbound_clicks: sum(0) };

const launchedOn = now => dayBefore(now, DAYS.length - 1);
const exampleApp = now => ({
  id: uuidFrom('example-app'), slug: 'example-app', name: 'Example App', tagline: 'Plan your week in one minute', description: 'Example App turns a list of tasks into a week you can finish.',
  url: 'https://example.com', logo_url: 'https://example.com/logo.png', category_slug: 'productivity', status: 'active', free_expires_at: dayBefore(now, DAYS.length - 1 - 30),
});
const own = (ctx, wanted, options) => pickOwn([exampleApp(ctx.now())], wanted, { ...options, now: ctx.now(), sells: ctx.sells });

const notices = now => {
  const ago = hours => new Date(now - hours * 3600_000).toISOString(), page = link('/p/example-app');
  return [
    { title: 'Someone replied to your post', text: 'Sam Okafor replied to your thread What did you ship this week?: Congratulations on the launch.', type: 'reply', url: link('/threads/what-did-you-ship-this-week'), at: ago(2), unread: true },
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
  return checkoutAnswer(offer, product, { cents: offer.amount, interval: recurring.get(item), url: link('/developers/api#sandbox'), expiresAt: ctx.now() + 35 * 60_000 });
}

/* ---------- One answer for every tool that needs a sign-in ---------- */

export const sandbox = {
  whoami: () => ({ id: 'prf_test', name: PROFILE.name, nickname: '@' + PROFILE.handle }),
  get_my_account: ctx => ({
    name: PROFILE.name, handle: PROFILE.handle, profile_url: link('/@' + PROFILE.handle), profile_complete: true, headline: PROFILE.headline, bio: PROFILE.bio, wallet_points: 20, founding_maker: false,
    live_products: 1, queued_products: 0, free_places_left: 2, discovery_streak: { day: 4, of: 30, done_today: false, points_saved: 3 },
    unread_notifications: notices(ctx.now()).filter(item => item.unread).length, dashboard_url: link('/dashboard'),
  }),
  list_my_products: ctx => ({ products: [ownCard(exampleApp(ctx.now()), SCORE, ctx.now(), ctx.sells)] }),
  get_my_stats(ctx, { product, days }) {
    const now = ctx.now(), date = at => dayBefore(now, DAYS.length - 1 - at);
    return statsOf(own(ctx, product, { live: true }), SCORE, {
      days, now, clicks: DAYS.map(([clicks], at) => ({ click_date: date(at), clicks })), ledger: DAYS.flatMap(([, ...given], at) => given.map((points, kind) => ({ bucket: BUCKETS[kind], points, created_at: date(at) }))),
    });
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
    const instant = args.plan === 'instant', { website, fields, known } = launchFields(args, [exampleApp(ctx.now())]);
    if (known && !instant) throw alreadyLive(known, ctx.sells);
    const item = known || { ...fields, category_slug: fields.category, logo_url: args.logo_url ? logoAt(args.logo_url) : new URL('/logo.png', opened(website)).href };
    const date = instant ? null : dayBefore(ctx.now(), -1), done = { product: listingOf(item), page_url: link('/p/' + item.slug), goes_live_on: date };
    if (args.preview) return { status: 'preview', ...done, checkout: null, next_step: known ? NEXT.saved(1) : NEXT.preview({ date, price: 1 }) };
    if (!instant) return { status: 'in_queue', ...done, checkout: null, next_step: NEXT.queued(date) };
    return { status: known ? 'live' : 'waiting_for_payment', ...done, checkout: await pay(ctx, 'instant_launch', { ...item, id: uuidFrom(item.slug) }), next_step: known ? NEXT.stay : NEXT.pay };
  },
  update_product(ctx, { product, tagline, description, category, logo_url: logo }) {
    const changed = changedIn({ tagline, description, category, logo }, EDIT_HINT), item = own(ctx, product);
    const fields = listingFields({ ...item, tagline: tagline ?? item.tagline, description: description ?? item.description, category: category ?? item.category_slug });
    return { product: listingOf({ ...fields, url: item.url, logo_url: logo ? logoAt(logo) : item.logo_url }), page_url: link('/p/' + item.slug), changed };
  },
  verify_badge(ctx, { product, page_url: pageUrl }) {
    const item = own(ctx, product, { live: true }), url = pageUrl ? opened(websiteOf(pageUrl)) : item.url;
    return badgeAnswer(item, url, !/\/no-badge\/?$/.test(url));
  },
  create_checkout: (ctx, args) => pay(ctx, args.item, forProduct(args) ? own(ctx, args.product) : null, args),

  async update_my_profile(ctx, given) {
    const { changedProfile } = await import('../creator-profile.mjs'), done = changedProfile(PROFILE, profileChanges(given));
    if (done.error) throw new ApiError(done.status, done.error);
    return profileAnswer(done.profile);
  },
  async start_thread(ctx, given) {
    const { threadWords } = await import('../threads.mjs'), { forum, title } = threadWords(given);
    return threadAnswer({ slug: threadSlug(title, crypto.randomUUID()), title, forum }, PROFILE.name);
  },
  reply_to_thread(ctx, { thread, text }) {
    const slug = threadIn(thread), words = slug.replace(/-[a-f0-9]{8}$/, '').replaceAll('-', ' ');
    return replyAnswer({ id: crypto.randomUUID(), name: PROFILE.name, body: text }, slug, words.charAt(0).toUpperCase() + words.slice(1));
  },
};
