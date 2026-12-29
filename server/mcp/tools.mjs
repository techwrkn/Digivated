import { directoryTools } from './directories.mjs';
// Everything an AI app or a program can do on Digivated, in one list. The MCP server, the public API and its reference are
// all made from it, and the browser tools in public/webmcp.js call it, so a tool behaves the same everywhere.
import { z } from 'zod';
import { SCOPES } from '../../src/data/ai-apps.mjs';
import { forums } from '../../src/data/forums.mjs';
import { fieldWords } from '../../src/lib/field-words.mjs';
import { NEWS_CATEGORIES } from '../../src/lib/news-story.mjs';
import { CATEGORIES } from '../v2-store.mjs';
import * as data from './data.mjs';
import * as maker from './maker.mjs';
import { sandbox } from './sandbox.mjs';
import { openItem } from './text.mjs';

const LOOK = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const PUBLISH = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const REPLACE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true };

const text = z.string(), maybe = z.string().nullable(), whole = z.number().meta({ type: 'integer' }), flag = z.boolean();
const words = (max, about) => z.string().trim().min(1).max(max).describe(about);
const upTo = (max, fallback) => z.number().int().min(1).max(max).default(fallback).describe('How many to return');
const cursor = z.string().max(40).optional().describe('next_cursor from the last answer, to get the next page');
const nextCursor = maybe.describe('Send it as cursor for the next page. Null on the last page');
const category = z.enum(CATEGORIES).describe('Product category');
const product = words(300, 'Slug, name, Digivated page or website of a live product');
const mine = z.string().trim().max(300).optional().describe('Which of the maker’s own products, by slug, name or website. Not needed when there is one');

const card = {
  slug: text, name: text, tagline: text, category: text, page_url: text, website_url: maybe,
  visit_url: text.describe('Opens the website and counts the visit for the maker. Use it when linking'), logo_url: maybe,
  rank: whole.nullable(), points: z.number(), points_today: z.number(), upvotes: whole,
  rating: z.object({ average: z.number(), count: whole }).nullable(), maker: z.object({ name: text, page_url: text }).nullable(), launched_at: text,
};
const productCard = z.object(card);
const named = z.object({ slug: text, name: text });
const listing = z.object({ slug: text, name: text, tagline: text, description: text, category: text, website_url: maybe, logo_url: maybe });
const checkout = z.object({
  item: text, product: named.nullable(), price_usd: z.number(), billing: z.enum(['once', 'weekly', 'monthly']), points: whole.optional(), you_get: text,
  url: text.describe('Stripe page the maker opens to pay. Nothing is charged before that'), expires_at: text,
});
const brief = { slug: text, name: text, page_url: text, logo_url: maybe };

export const TOOLS = [
  {
    name: 'search', title: 'Search Digivated', hints: LOOK, rest: ['GET', '/search'],
    description: 'Search everything public on Digivated: live indie products, makers, community threads, news, help answers and the tool list. Use this first when you do not know where something is. Open a result with fetch.',
    input: { query: words(200, 'What to look for, in plain words'), type: z.enum(data.SEARCH_TYPES).optional().describe('Search one kind of thing only'), limit: upTo(25, 10) },
    output: { results: z.array(z.object({ id: text.describe('Send it to fetch'), type: text, title: text, url: text, summary: text })), not_searched: z.array(text).optional() },
    run: data.searchAll,
  },
  {
    name: 'fetch', title: 'Open a search result', hints: LOOK, rest: ['GET', '/items/{id}'],
    description: 'Open one search result and read it in full: a product with its reviews, a maker, a thread with its replies, a news story, a help answer or a tool. Takes an id from search, or the address of a Digivated page.',
    input: { id: words(300, 'An id from search, such as product:orbit or help:badge') },
    output: { id: text, title: text, text, url: text, metadata: z.record(text, text) },
    run: (ctx, { id }) => openItem(ctx, id),
  },
  {
    name: 'list_products', title: 'Browse products', hints: LOOK, rest: ['GET', '/products'],
    description: 'List live products, filtered by words or category and sorted the way you need. Use it to recommend tools, find alternatives or compare a category. For today’s race use get_leaderboard instead.',
    input: { query: z.string().trim().max(200).optional().describe('Words to match in the name, tagline or description'), category: category.optional(), sort: z.enum(data.SORT_KEYS).default('points').describe('What comes first'), cursor, limit: upTo(50, 20) },
    output: { products: z.array(productCard), total: whole, next_cursor: nextCursor }, view: 'products',
    run: data.listProducts,
  },
  {
    name: 'get_product', title: 'Look at one product', hints: LOOK, rest: ['GET', '/products/{product}'],
    description: 'Everything public about one live product: rank, where its points come from, clicks, description, maker and verified reviews. Accepts a name or website, so there is no need to search first.',
    input: { product },
    output: {
      ...card, description: text, points_by_source: z.object({ launch_and_bought: z.number(), daily_plan: z.number(), badge: z.number(), earned: z.number(), running_out_within_7_days: z.number() }),
      clicks_to_website: whole, dofollow_link: flag, founding_maker: flag, reviews: z.array(z.object({ rating: whole, text, author: maybe, date: text })),
    }, view: 'product',
    run: (ctx, args) => data.productDetails(ctx, args.product),
  },
  {
    name: 'get_leaderboard', title: 'See the leaderboard', hints: LOOK, rest: ['GET', '/leaderboard'],
    description: 'The Floor, Digivated’s live leaderboard. The today board counts points gained since midnight UTC, the all_time board counts every active point. For a finished day use get_daily_results.',
    input: { board: z.enum(['today', 'all_time']).default('today').describe('today counts points gained since midnight UTC, all_time counts every active point'), category: category.optional(), cursor, limit: upTo(50, 10) },
    output: { board: text, category: maybe, products: z.array(z.object({ position: whole, ...card })), total: whole, next_cursor: nextCursor, resets_at: text.optional() }, view: 'leaderboard',
    run: data.leaderboard,
  },
  {
    name: 'plan_climb', title: 'Work out what a rank takes', hints: LOOK, rest: ['GET', '/climb'],
    description: 'Points and cost for a product to reach a rank on the all-time board right now, with the free ways first. Leave product out to see what a new launch would need.',
    input: { product: product.optional(), target_rank: z.number().int().min(1).max(500).default(1).describe('The place to reach on the all-time board') },
    output: {
      product: productCard.nullable(), target_rank: whole, already_there: flag, points_needed: whole, held_by: z.object({ name: text, slug: text, page_url: text, points: z.number() }).nullable(),
      cost_usd: z.number(), ways: z.array(z.object({ way: text, points: whole, cost_usd: z.number(), note: text })), note: text,
    }, view: 'climb',
    run: data.planClimb,
  },
  {
    name: 'get_launch_options', title: 'See how to launch and what it costs', hints: LOOK, rest: ['GET', '/launch-options'],
    description: 'The next open free launch date, places left, what Instant Launch costs and gives, what a listing needs, and how to write a launch link, which opens the launch form filled in without a sign-in here. Use it before launch_product or when someone asks about launching or pricing.',
    input: {},
    output: {
      free: z.object({ price_usd: z.number(), next_open_date: maybe, places_that_day: whole, places_left: whole, stays_live_days: whole, dofollow_link: flag, note: text }),
      instant: z.object({ price_usd: z.number(), price_usd_after_three_projects: z.number(), points_included: whole, expected_rank_now: whole.nullable(), dofollow_link: flag, note: text }),
      what_you_need: z.object({ name: text, website: text, tagline: text, category: text, logo: text, description: text }), submit_url: text,
      launch_link: z.object({ template: text.describe('URI template of a link that opens the launch form filled in'), note: text }), pricing_url: text,
    },
    run: data.launchOptions,
  },
  {
    name: 'get_live_activity', title: 'See what is happening now', hints: LOOK, rest: ['GET', '/activity'],
    description: 'What is moving on Digivated at this moment: latest points and where they came from, products climbing today, new launches, most upvoted and most visited.',
    input: {},
    output: {
      products_live: whole, clicks_sent_to_makers: whole, launched_today: whole, latest_points: z.array(z.object({ ...brief, points: z.number(), from: text, at: text })),
      climbing_today: z.array(z.object({ ...brief, points: z.number() })), just_launched: z.array(z.object({ ...brief, at: text })), most_upvoted: z.array(z.object({ ...brief, upvotes: whole })),
      most_visited_last_30_days: z.array(z.object({ ...brief, clicks: whole })), points_running_out: z.array(z.object({ ...brief, points: z.number(), at: text })),
    },
    run: data.liveActivity,
  },
  {
    name: 'get_daily_results', title: 'See a past day’s results', hints: LOOK, rest: ['GET', '/daily-results'],
    description: 'The final standings of a finished day, and which other days are saved. Leave date out for the latest finished day.',
    input: { date: z.string().max(10).meta({ format: 'date' }).optional().describe('A finished day as YYYY-MM-DD, in UTC'), limit: upTo(50, 10) },
    output: { date: text, page_url: text, other_dates: z.array(text), total: whole.describe('How many products gained points that day'), products: z.array(z.object({ position: whole, slug: text, name: text, tagline: text, page_url: text, points: z.number(), clicks: whole })) },
    run: data.dailyResults,
  },
  {
    name: 'list_threads', title: 'Browse community threads', hints: LOOK, rest: ['GET', '/threads'],
    description: 'Conversations between makers on Digivated: feedback requests, launches, introductions and questions. Read one in full with fetch, using thread: and its slug.',
    input: { query: z.string().trim().max(100).optional().describe('Words to match in the title or text'), forum: z.enum(forums.map(forum => forum.slug)).optional().describe('One forum only'), sort: z.enum(['trending', 'new', 'top']).default('trending').describe('What comes first'), cursor, limit: upTo(20, 10) },
    output: { threads: z.array(z.object({ slug: text, title: text, excerpt: text, forum: text, author: text, page_url: text, upvotes: whole, replies: whole, created_at: text })), total: whole, next_cursor: nextCursor },
    run: data.browseThreads,
  },
  {
    name: 'list_news', title: 'Read indie and tech news', hints: LOOK, rest: ['GET', '/news'],
    description: 'Recent news for people who build products: AI and tech, markets, security and indie building, each with its original source.',
    input: { query: z.string().trim().max(100).optional().describe('Words to match in the headline or summary'), category: z.enum(Object.keys(NEWS_CATEGORIES)).optional().describe('One kind of news only'), cursor, limit: upTo(30, 10) },
    output: { stories: z.array(z.object({ id: text, headline: text, summary: text, category: text, source: text, source_url: maybe, published_at: text, page_url: text })), total: whole, next_cursor: nextCursor },
    run: data.browseNews,
  },
  {
    name: 'get_badge', title: 'Get the badge code', hints: LOOK, rest: ['GET', '/products/{product}/badge'],
    description: 'Ready-to-paste HTML and JSX for a live product’s Digivated badge, worth 30 points and a dofollow link while it stays on the product’s own website. Use it when adding the badge to a site’s code, then check it with verify_badge.',
    input: { product, style: z.enum(maker.BADGE_STYLES).default('rank').describe('rank and climb show the live rank, eyes shows no number, text is a plain link'), theme: z.enum(['light', 'dark']).default('light').describe('The background it sits on') },
    output: { product: named, style: text, theme: text, html: text, jsx: text, image_url: maybe, link_url: text, points: whole, steps: z.array(text) },
    run: maker.badgeCode,
  },

  {
    name: 'whoami', title: 'See which account is connected', hints: LOOK, scope: 'account:read', rest: ['GET', '/me'], profile: true,
    description: 'The Digivated account this app is connected to: a stable id, the public name and handle. For points, places and products use get_my_account or list_my_products.',
    input: {},
    output: { id: z.string().min(1).regex(/\S/), name: text.optional(), nickname: text.optional() },
    run: maker.whoAmI,
  },
  {
    name: 'get_my_account', title: 'See my account', hints: LOOK, scope: 'account:read', rest: ['GET', '/me/account'],
    description: 'The signed-in maker’s wallet points, free places left, Discovery Streak, profile and unread notifications.',
    input: {},
    output: {
      name: maybe, handle: maybe, profile_url: maybe, profile_complete: flag, headline: text, bio: text, wallet_points: whole, founding_maker: flag, live_products: whole, queued_products: whole, free_places_left: whole,
      discovery_streak: z.object({ day: whole, of: whole, done_today: flag, points_saved: whole }), unread_notifications: whole, dashboard_url: text,
    },
    run: maker.myAccount,
  },
  {
    name: 'list_my_products', title: 'See my products', hints: LOOK, scope: 'account:read', rest: ['GET', '/me/products'],
    description: 'The signed-in maker’s own products, live, queued or waiting for payment, with rank, points, clicks, launch dates, badge and the best next step for each. Start here when someone says “my product”.',
    input: {},
    output: {
      products: z.array(z.object({
        slug: text, name: text, tagline: text, description: text, category: text, status: z.enum(['live', 'in_queue', 'waiting_for_payment']), website_url: maybe, page_url: text, logo_url: maybe, rank: whole.nullable(),
        points: z.number(), points_today: z.number(), upvotes: whole, clicks_to_website: whole, goes_live_on: maybe, free_listing_ends_on: maybe, badge_verified: flag, dofollow_link: flag,
        referral_url: maybe.describe('Each new visitor it brings adds a point'), next_step: text,
      })),
    }, view: 'my-products',
    run: maker.myProducts,
  },
  {
    name: 'get_my_stats', title: 'See how my product is doing', hints: LOOK, scope: 'account:read', rest: ['GET', '/me/stats'],
    description: 'Visits per day and points by source for one of the maker’s live products, compared with the period before. Use it for weekly reviews and “how is my launch going”.',
    input: { product: mine, days: z.number().int().min(7).max(90).default(28).describe('How many days to look back') },
    output: {
      product: z.object({ slug: text, name: text, page_url: text }), from: text, to: text,
      visits: z.object({ total: whole, previous_total: whole, by_day: z.array(z.object({ date: text, visits: whole })) }),
      points: z.object({ gained: z.number(), previous_gained: z.number(), by_source: z.array(z.object({ source: text, points: z.number() })) }),
      now: z.object({ rank: whole.nullable(), points: z.number(), points_today: z.number(), upvotes: whole }), note: text,
    }, view: 'stats',
    run: maker.myStats,
  },
  {
    name: 'list_my_notifications', title: 'See my notifications', hints: LOOK, scope: 'account:read', rest: ['GET', '/me/notifications'],
    description: 'Recent notifications for the signed-in maker: replies, comments, upvotes, launches and rank changes. Reading them here does not mark them as read.',
    input: { unread_only: z.boolean().default(false).describe('Leave out what was already read'), limit: upTo(50, 20) },
    output: { unread: whole, notifications: z.array(z.object({ title: text, text, type: text, url: text, at: text, unread: flag })) },
    run: maker.myNotifications,
  },
  {
    name: 'read_website', title: 'Read a product’s website', hints: { ...LOOK, openWorldHint: true }, scope: 'account:read', rest: ['GET', '/website'],
    description: 'Read one public web page to draft a listing from what it really says: name, description, headings, text and logo addresses. Use it before launch_product when the maker gives a link.',
    input: { url: words(500, 'The public https address') },
    output: { url: text, name: text, title: text, description: text, headings: z.array(text), text, logo_candidates: z.array(text), links: z.array(z.object({ title: text, url: text })) },
    run: maker.readWebsite,
  },

  {
    name: 'launch_product', title: 'Launch a product', hints: PUBLISH, scope: 'products:write', rest: ['POST', '/me/products'], status: 201,
    description: 'Submit the maker’s product to Digivated. Call it with preview first, show the maker the listing and date, and submit once they agree. The free plan joins the daily queue. The instant plan returns a payment link and goes live when it is paid. The name and website cannot change later. Calling it again for the same website never lists it twice.',
    input: {
      name: words(70, 'Product name'), website: words(500, 'Public https address of the product'), tagline: words(130, 'What it does, in one line'), category,
      description: z.string().trim().max(4000).optional().describe('What it does and who it is for, in plain text'), logo_url: z.string().trim().max(1000).optional().describe('Public address of a square logo. Leave out to use the one on the website'),
      plan: z.enum(['free', 'instant']).default('free').describe('instant costs $1 once, or $5 when the maker already has three projects'), preview: z.boolean().default(false).describe('Check everything and show the result without submitting'),
    },
    output: { status: z.enum(['preview', 'in_queue', 'live', 'waiting_for_payment']), product: listing, page_url: text, goes_live_on: maybe, checkout: checkout.nullable(), next_step: text }, view: 'launch',
    run: maker.launchProduct,
  },
  {
    name: 'update_product', title: 'Edit my product', hints: REPLACE, scope: 'products:write', rest: ['PATCH', '/me/products/{product}'], ownPath: true,
    description: 'Change the tagline, description, category or logo of one of the maker’s live or queued products. Only what you send changes. Show the maker the new words first.',
    input: { product: mine, tagline: z.string().trim().min(1).max(130).optional().describe('What it does, in one line'), description: z.string().trim().max(4000).optional().describe('What it does and who it is for, in plain text'), category: category.optional(), logo_url: z.string().trim().min(1).max(1000).optional().describe('Public address of the new square logo') },
    output: { product: listing, page_url: text, changed: z.array(text) },
    run: maker.updateProduct,
  },
  {
    name: 'verify_badge', title: 'Check my badge', hints: PUBLISH, scope: 'products:write', rest: ['POST', '/me/products/{product}/badge'], ownPath: true,
    description: 'Look for the Digivated badge on the product’s own website. When it is there, the product gets 30 points and a dofollow link. Publish the site first.',
    input: { product: mine, page_url: z.string().trim().max(500).optional().describe('The page with the badge. Leave out to check the product’s main address') },
    output: { product: named, found: flag, page_checked: text, points_added: whole, next_step: text },
    run: maker.verifyBadge,
  },
  {
    name: 'create_checkout', title: 'Get a payment link', hints: { ...PUBLISH, idempotentHint: false }, scope: 'products:write', rest: ['POST', '/me/checkouts'], status: 201,
    description: 'Prepare a Stripe payment link for the maker to open: Instant Launch ($1), points for a product ($0.10 each), a wallet pack, Always on Today ($3 a month), a sponsor spot (from $3 a week) or a streak freeze ($0.50). It never charges anyone. Say the price and give the link.',
    input: {
      item: z.enum(['instant_launch', 'boost', 'wallet_topup', 'always_on_today', 'sponsor_slot', 'streak_freeze']).describe('What to pay for'), product: mine,
      points: z.number().int().min(10).max(10000).optional().describe('For boost: how many points'), pack_usd: z.number().int().min(2).max(10).optional().describe('For wallet_topup: 2 gives 20 points, 5 gives 55, 10 gives 120'),
      dofollow: z.boolean().default(false).describe('For sponsor_slot: adds a dofollow link for $2 a week more'),
    },
    output: checkout.shape, view: 'checkout',
    run: maker.createCheckout,
  },
  {
    name: 'update_my_profile', title: 'Edit my profile', hints: REPLACE, scope: 'community:write', rest: ['PATCH', '/me/profile'],
    description: 'Change parts of the signed-in maker’s public profile. Only what you send changes, and an empty text clears a field. The photo and handle are changed on the site.',
    input: {
      name: z.string().trim().min(2).max(60).optional().describe('Public name'), headline: z.string().trim().max(80).optional().describe('One line under the name'), bio: z.string().trim().max(240).optional().describe('A few words about them'), building: z.string().trim().max(120).optional().describe('What they are building now'),
      location: z.string().trim().max(60).optional().describe('City or country, as they want it shown'), skills: z.array(z.string().trim().min(1).max(24)).max(8).optional().describe('Up to eight, such as Design'), website_url: z.string().trim().max(300).optional().describe('Their own website'),
      social_url: z.string().trim().max(300).optional().describe('Their main social profile, such as X'), github_url: z.string().trim().max(300).optional().describe('Their GitHub profile'), linkedin_url: z.string().trim().max(300).optional().describe('Their LinkedIn profile'),
    },
    output: { name: text, handle: maybe, headline: text, bio: text, building: text, location: text, skills: z.array(text), website_url: maybe, social_url: maybe, github_url: maybe, linkedin_url: maybe, profile_url: text },
    run: maker.updateProfile,
  },
  {
    name: 'start_thread', title: 'Start a thread', hints: { ...PUBLISH, idempotentHint: false }, scope: 'community:write', rest: ['POST', '/threads'], status: 201,
    description: 'Post a new public thread in the community as the signed-in maker, up to five a day. Show them the exact words and post once they agree.',
    input: {
      forum: z.enum(forums.map(forum => forum.slug)).describe('feedback to ask for opinions, show for launches and updates, introductions to say hello, help for questions about Digivated, general for the rest'),
      title: z.string().trim().min(8).max(120).describe('The question or news in one line'), body: z.string().trim().max(4000).optional().describe('Plain text, at least 10 characters when used'),
    },
    output: { id: text, title: text, forum: text, author: text, page_url: text },
    run: maker.startThread,
  },
  {
    name: 'reply_to_thread', title: 'Reply in a thread', hints: { ...PUBLISH, idempotentHint: false }, scope: 'community:write', rest: ['POST', '/threads/{thread}/replies'], status: 201,
    description: 'Post a public reply in a thread as the signed-in maker. Read the thread with fetch first, show them the exact words and post once they agree.',
    input: { thread: words(300, 'Slug or address of the thread'), text: z.string().trim().min(2).max(1500).describe('The reply, in plain text'), reply_to: z.string().max(60).optional().describe('Id of the reply being answered, from fetch') },
    output: { id: text, thread: text, author: text, text, page_url: text },
    run: maker.replyToThread,
  },
  ...directoryTools.map(tool => ({ ...tool, hints: LOOK })),
].map(tool => ({ scope: null, status: 200, ...tool, input: z.object(tool.input), output: z.object(tool.output) }));

export const toolByName = new Map(TOOLS.map(tool => [tool.name, tool]));
/** Shapes several answers share, so the API reference can name them once. */
export const SHAPES = { Product: productCard, Listing: listing, Checkout: checkout };
/** The same tools in the order a person would read about them. */
export const GROUPS = [
  { id: 'find', title: 'Find things', about: 'Search, browse and open everything that is public.', tools: ['search', 'fetch', 'list_products', 'get_product', 'list_threads', 'list_news'] },
  { id: 'directories', title: 'Launch directories', about: 'Compare sites and plan submissions.', tools: directoryTools.map(tool => tool.name) },
  { id: 'floor', title: 'The Floor', about: 'The live leaderboard, past days, what a rank takes and how to launch.', tools: ['get_leaderboard', 'get_daily_results', 'get_live_activity', 'plan_climb', 'get_launch_options', 'get_badge'] },
  { id: 'account', title: 'Your account', about: 'Your own points, products, results and notifications.', tools: ['whoami', 'get_my_account', 'list_my_products', 'get_my_stats', 'list_my_notifications', 'read_website'] },
  { id: 'launches', title: 'Your products', about: 'Launch, edit, check the badge and prepare a payment link.', tools: ['launch_product', 'update_product', 'verify_badge', 'create_checkout'] },
  { id: 'community', title: 'Community', about: 'Post as yourself and keep your profile current.', tools: ['start_thread', 'reply_to_thread', 'update_my_profile'] },
];

const long = ({ origin }) => origin === 'string' || origin === 'array';
const WRONG = {
  invalid_type: () => 'has the wrong kind of value', invalid_value: () => 'is not one of the choices', invalid_format: () => 'is not written the right way',
  too_small: issue => long(issue) ? issue.minimum === 1 ? 'is empty' : 'is too short' : 'is too small', too_big: issue => long(issue) ? 'is too long' : 'is too large',
};
/** Says what is wrong with a field and what belongs there. */
function explain(tool, args, issue) {
  const field = issue.path.join('.') || 'input', missing = issue.code === 'invalid_type' && issue.path.length && args?.[issue.path[0]] === undefined;
  const wrong = missing ? 'is missing' : WRONG[issue.code]?.(issue) || 'is not valid', about = issue.path.length === 1 && z.toJSONSchema(tool.input, { io: 'input' }).properties?.[field];
  const fits = issue.values ? 'Use one of: ' + issue.values.join(', ') + '.' : about ? [about.description?.replace(/\.?$/, '.'), fieldWords(about).replaceAll('`', '')].filter(Boolean).join(' ') : issue.message;
  return new data.ApiError(400, `${field} ${wrong}.`, fits);
}
/** With the test key or a sample account, a maker's tools answer from the sandbox. What is public stays live and real, and so are the websites a sample account reads. */
export const pretends = ({ user }, tool) => Boolean(tool.scope && (user?.test || (user?.sample && tool.name !== 'read_website')));
/** Checks what was sent, runs the tool, and returns exactly what it promises: nothing missing and nothing extra. */
export async function runTool(ctx, tool, args) {
  const sent = tool.input.safeParse(args ?? {});
  if (!sent.success) throw explain(tool, args, sent.error.issues[0]);
  if (tool.scope && !ctx.user) throw new data.ApiError(401, 'Sign in to Digivated to use this.');
  if (tool.scope && !ctx.scopes.includes(tool.scope)) throw new data.ApiError(403, 'This app was not given permission for that.', `It needs “${SCOPES[tool.scope].label}”. The maker can allow it by connecting the app again.`, 'missing_permission');
  return tool.output.parse(await (pretends(ctx, tool) ? sandbox[tool.name] : tool.run)(ctx, sent.data));
}
