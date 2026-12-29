// What a signed-in maker can do through an AI app. Every action runs the site's own code, with its rules and limits,
// and nothing here can spend money or points: paying always happens on a page the maker opens.
// Whatever needs no database is a function of its own, because the test mode in sandbox.mjs uses the same checks and words.
import { createHash } from 'node:crypto';
import { forumBySlug } from '../../src/data/forums.mjs';
import { FLOOR_BADGES, floorBadgeSnippet, floorBadgeUrl, floorListingUrl } from '../floor-badges.mjs';
import { CATEGORIES, listingFields, rows, urlField } from '../v2-store.mjs';
import { ApiError, day, findProduct, floor, link, logoOf, SITE } from './data.mjs';

const usd = cents => cents / 100;
const parse = raw => { try { return JSON.parse(raw); } catch { return null; } };
const clean = value => String(value ?? '').trim();
const profileKey = id => 'digivated:creator:profile:' + id;

/** A daily allowance for one person, on top of the limits the site itself has. */
async function allow(ctx, name, max, message) {
  const redis = ctx.redis(), key = `digivated:mcp:limit:${new Date(ctx.now()).toISOString().slice(0, 10)}:${ctx.user.id}:${name}`;
  const used = Number(await redis(['INCR', key]));
  if (used === 1) await redis(['EXPIRE', key, 172800]);
  if (used > max) throw new ApiError(429, message, 'The allowance starts again at midnight UTC.');
}

/* ---------- The account ---------- */

const readProfile = async ctx => parse(await ctx.redis()(['GET', profileKey(ctx.user.id)])) || {};
export async function whoAmI(ctx) {
  const { publicId } = await import('./oauth.mjs');
  const profile = await readProfile(ctx);
  const name = clean(profile.name) || clean((await ctx.me()).displayName) || 'Digivated maker';
  return { id: await publicId(ctx.redis(), ctx.user.id), name, ...(profile.handle ? { nickname: '@' + profile.handle } : {}) };
}

const COLUMNS = 'id,slug,name,tagline,description,url,logo_url,category_slug,status,is_paid,is_dofollow,extra_project,queue_release_date,launched_at,free_expires_at,badge_active,badge_url,total_points,today_points,outbound_clicks,created_at';
const ownRows = (ctx, columns = COLUMNS) => rows(ctx.db().from('listings').select(columns).eq('user_id', ctx.user.id).in('status', ['active', 'queued', 'paused']).order('created_at').limit(100));
// Products the owner paused by hand are not the maker's to act on. A paused extra project is waiting for its payment.
const visible = item => item.status !== 'paused' || (item.extra_project && !item.is_paid);
export const STATUS = { active: 'live', queued: 'in_queue', paused: 'waiting_for_payment' };

/** The next thing worth doing. Where nothing may be sold, it says how things stand and leaves out what could be bought. */
function nextStep(item, now, sells = true) {
  if (item.status === 'paused') return sells ? 'It goes live once its $5 is paid.' : `It is saved and on hold, because the free plan covers three active or queued projects. The maker finds it at ${link('/dashboard')}`;
  if (item.status === 'queued') return sells ? 'Wait for its free place, or put it live today with Instant Launch for $1.' : 'Its place in the queue is saved, and its text and logo can still be changed.';
  const left = item.free_expires_at && !item.is_paid ? Math.ceil((Date.parse(item.free_expires_at) - now) / 86400000) : null;
  if (left !== null && left <= 7) return `Its free listing ends on ${day(item.free_expires_at)}. ${sells ? 'Instant Launch keeps it up for $1 and adds 10 points.' : `What happens then is explained at ${link('/faq#how-long')}`}`;
  if (!item.badge_active) return `Add the Digivated badge to its website for 30 points${item.is_dofollow ? '' : ' and a dofollow link'}.`;
  return 'Share its referral link. Each new visitor it brings adds a point for 30 days.';
}

/** A product as its maker sees it. The score is its row on the board. */
export function ownCard(item, score, now, sells = true) {
  const live = item.status === 'active';
  return {
    slug: item.slug, name: item.name, tagline: item.tagline, description: clean(item.description), category: item.category_slug || 'other', status: item.status === 'paused' && !sells ? 'on_hold' : STATUS[item.status],
    website_url: item.url || null, page_url: link('/p/' + item.slug), logo_url: logoOf(item),
    rank: live ? Number(score?.rank) || null : null, points: Number((score || item).total_points) || 0, points_today: Number((score || item).today_points) || 0,
    upvotes: Number(score?.upvotes) || 0, clicks_to_website: Number((score || item).outbound_clicks) || 0,
    goes_live_on: item.status === 'queued' ? day(item.queue_release_date) : null, free_listing_ends_on: live && !item.is_paid && item.free_expires_at ? day(item.free_expires_at) : null,
    badge_verified: Boolean(item.badge_active), dofollow_link: Boolean(item.is_dofollow), referral_url: live ? link('/api/ref/' + item.slug) : null, next_step: nextStep(item, now, sells),
  };
}
export async function myProducts(ctx) {
  const [own, board] = await Promise.all([ownRows(ctx), floor(ctx)]);
  const scores = new Map(board.map(item => [item.id, item]));
  return { products: own.filter(visible).map(item => ownCard(item, scores.get(item.id), ctx.now(), ctx.sells)) };
}

export async function myAccount(ctx) {
  const db = ctx.db();
  const { notificationSummary } = await import('../notifications.mjs');
  const [own, wallet, streak, profile, notices] = await Promise.all([
    ownRows(ctx, 'id,status,extra_project,is_paid'), rows(db.from('digivated_v2_users').select('wallet_points,is_founding_maker').eq('id', ctx.user.id).maybeSingle()),
    rows(db.rpc('digivated_v2_action', { operation: 'streak', actor: ctx.user.id, input: {} })), readProfile(ctx),
    notificationSummary(ctx.redis(), ctx.user.id).catch(() => ({ unread: 0 })),
  ]);
  const used = own.filter(item => item.status !== 'paused').length, today = new Date(ctx.now()).toISOString().slice(0, 10);
  return {
    name: clean(profile.name) || null, handle: profile.handle || null, profile_url: profile.handle ? link('/@' + profile.handle) : profile.name ? link('/creator?id=' + ctx.user.id) : null,
    profile_complete: Boolean(profile.name && profile.handle && profile.hasLogo), headline: clean(profile.headline), bio: clean(profile.bio),
    wallet_points: Number(wallet?.wallet_points) || 0, founding_maker: Boolean(wallet?.is_founding_maker), live_products: own.filter(item => item.status === 'active').length,
    queued_products: own.filter(item => item.status === 'queued').length, free_places_left: Math.max(0, 3 - used),
    discovery_streak: { day: Number(streak.current_day) || 1, of: 30, done_today: day(streak.last_completed_date) === today, points_saved: Number(streak.banked_points) || 0 },
    unread_notifications: Number(notices.unread) || 0, dashboard_url: link('/dashboard'),
  };
}

/** One of the maker's own products, from its slug, name or address. With a single product, no name is needed. */
export function pickOwn(own, wanted, { live = false, now, sells = true } = {}) {
  const text = clean(wanted).toLowerCase();
  const slug = /\/p\/([a-z0-9-]{1,80})/.exec(text)?.[1] || text;
  const found = text ? own.find(item => item.slug === slug) || own.find(item => item.name.toLowerCase() === text) || own.find(item => sameAddress(item.url, text)) : own.length === 1 ? own[0] : null;
  const names = own.map(item => `${item.name} (${item.slug})`).join(', ');
  if (!found) {
    if (!own.length) throw new ApiError(404, 'This account has no products yet.', 'launch_product adds the first one.');
    throw text ? new ApiError(404, 'That is not one of this maker’s products.', 'Say which one: ' + names + '.') : new ApiError(400, 'This maker has more than one product.', 'Say which one: ' + names + '.');
  }
  if (live && found.status !== 'active') throw new ApiError(409, `${found.name} is not live yet.${found.status === 'queued' ? ` It goes live on ${day(found.queue_release_date)}.` : ''}`, nextStep(found, now, sells));
  return found;
}
const ownProduct = async (ctx, wanted, { live = false } = {}) => pickOwn((await ownRows(ctx)).filter(visible), wanted, { live, now: ctx.now(), sells: ctx.sells });
const address = value => {
  try { const url = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value); return url.hostname.replace(/^www\./, '').toLowerCase() + url.pathname.replace(/\/+$/, ''); } catch { return ''; }
};
export const sameAddress = (a, b) => Boolean(address(a)) && address(a) === address(b);

const SOURCES = {
  base: 'launch', bought: 'bought points', wallet_spend: 'wallet', daily_sub: 'daily plan', referral_visit: 'visitors', referral_buyer: 'buyers sent', feedback: 'reviews written',
  badge_bonus: 'badge', streak_bonus: 'discovery streak', upvote: 'upvotes',
};
/** The day so many days before this one, in UTC. */
export const dayBefore = (now, back) => new Date((Math.floor(now / 86400000) - back) * 86400000).toISOString().slice(0, 10);
export async function myStats(ctx, { product, days = 28 }) {
  const item = await ownProduct(ctx, product, { live: true }), db = ctx.db(), before = dayBefore(ctx.now(), days * 2 - 1);
  const [clicks, ledger, board] = await Promise.all([
    rows(db.from('digivated_v2_daily_clicks').select('click_date,clicks').eq('listing_id', item.id).gte('click_date', before).order('click_date').limit(400)),
    (async () => {
      const found = [];
      for (let from = 0; from < 5000; from += 1000) {
        const some = await rows(db.from('point_ledger').select('bucket,points,created_at').eq('listing_id', item.id).eq('is_revoked', false).gte('created_at', before + 'T00:00:00Z').order('created_at').range(from, from + 999));
        found.push(...some);
        if (some.length < 1000) break;
      }
      return found;
    })(), floor(ctx),
  ]);
  return statsOf(item, board.find(row => row.id === item.id) || item, { clicks, ledger, days, now: ctx.now() });
}
/** Two periods side by side, from the clicks of each day and every point the product got. */
export function statsOf(item, score, { clicks, ledger, days, now }) {
  const date = back => dayBefore(now, back), start = date(days - 1), before = date(days * 2 - 1);
  const byDay = new Map(clicks.map(row => [day(row.click_date), Number(row.clicks) || 0]));
  const sum = (from, to) => { let total = 0; for (let back = from; back <= to; back++) total += byDay.get(date(back)) || 0; return total; };
  const counted = ledger.filter(row => day(row.created_at) >= before), recent = counted.filter(row => day(row.created_at) >= start), count = list => list.reduce((total, row) => total + Number(row.points), 0);
  const sources = new Map();
  for (const row of recent) sources.set(row.bucket, (sources.get(row.bucket) || 0) + Number(row.points));
  return {
    product: { slug: item.slug, name: item.name, page_url: link('/p/' + item.slug) }, from: start, to: date(0),
    visits: { total: sum(0, days - 1), previous_total: sum(days, days * 2 - 1), by_day: Array.from({ length: days }, (_, index) => ({ date: date(days - 1 - index), visits: byDay.get(date(days - 1 - index)) || 0 })) },
    points: { gained: count(recent), previous_gained: count(counted) - count(recent), by_source: [...sources].filter(([, points]) => points).sort((a, b) => b[1] - a[1]).map(([bucket, points]) => ({ source: SOURCES[bucket] || bucket, points })) },
    now: { rank: Number(score.rank) || null, points: Number(score.total_points) || 0, points_today: Number(score.today_points) || 0, upvotes: Number(score.upvotes) || 0 },
    note: 'Visits are clicks from Digivated to the product’s website. They are counted from the day each product launched.',
  };
}

export async function myNotifications(ctx, { unread_only: unreadOnly = false, limit = 20 }) {
  const { listNotifications } = await import('../notifications.mjs');
  const { items, unread } = await listNotifications(ctx.redis(), ctx.user.id);
  return {
    unread, notifications: items.filter(item => !unreadOnly || item.unread).slice(0, limit).map(item => ({
      title: item.title, text: [[item.actor, item.count, item.verb, item.subject].filter(Boolean).join(' '), item.excerpt].filter(Boolean).join(': '), type: item.type, url: link(item.href), at: item.createdAt, unread: item.unread,
    })),
  };
}

/* ---------- Launching and editing ---------- */

export const websiteOf = value => urlField(/^https?:\/\//i.test(clean(value)) ? clean(value) : 'https://' + clean(value), { https: true });
export const unreadable = why => new ApiError(422, 'That website could not be read. ' + why, 'Check the address, or write the listing from what the maker says.');
async function openSite(ctx, url) {
  const { readProjectSite } = await import('../project-site.mjs');
  try { return await (ctx.deps.readSite || readProjectSite)(url); }
  // The reader's own sentences are written for people. A network error is not, so it gets one.
  catch (error) { throw unreadable(!error.code ? error.message : error.code === 'ENOTFOUND' ? 'There is nothing at that address.' : 'It did not answer.'); }
}

/** What a public page says about itself, ready to draft a listing from. */
export async function readWebsite(ctx, { url }) {
  await allow(ctx, 'read', 60, 'You have read 60 websites today, which is the daily limit.');
  const [{ html, url: final }, { readPage }, { siteExtras }] = await Promise.all([openSite(ctx, websiteOf(url)), import('../agent-tools.mjs'), import('../project-site.mjs')]);
  const page = readPage(html, final), extras = siteExtras(html, final);
  return {
    url: final, name: page.name, title: page.title, description: page.description, headings: page.headings, text: page.text,
    logo_candidates: extras.icons.filter(icon => !/\.ico(?:$|\?)/i.test(icon)), links: page.links.map(item => ({ title: item.text || item.url, url: item.url })),
  };
}

const LOGO_SIZE = 512, LOGO_BYTES = 300_000;
/** Turns a public image address into a stored-size logo. SVG and large pictures are redrawn as PNG or WebP. */
async function logoFrom(ctx, url) {
  const { readPublicImage } = await import('../project-site.mjs');
  const image = await (ctx.deps.readImage || readPublicImage)(url, { maxBytes: 3 * 1024 * 1024 });
  const { default: sharp } = await import('sharp');
  const drawing = sharp(Buffer.from(image.data, 'base64'), { limitInputPixels: 40_000_000, ...(/svg/.test(image.type) ? { density: 300 } : {}) }).rotate().resize(LOGO_SIZE, LOGO_SIZE, { fit: 'inside', withoutEnlargement: !/svg/.test(image.type) });
  const png = await drawing.clone().png().toBuffer();
  if (png.length <= LOGO_BYTES) return { bytes: png, type: 'image/png', ext: 'png' };
  return { bytes: await drawing.webp({ quality: 86 }).toBuffer(), type: 'image/webp', ext: 'webp' };
}
export const badLogo = () => new ApiError(422, 'That logo could not be used.', 'Send a public https address of a PNG, JPG, WebP or SVG under 3 MB.');
async function findLogo(ctx, website, given) {
  if (given) {
    try { return { image: await logoFrom(ctx, urlField(given, { https: true })), source: given }; } catch { throw badLogo(); }
  }
  const { siteExtras } = await import('../project-site.mjs');
  const { html, url } = await openSite(ctx, website);
  for (const icon of siteExtras(html, url).icons.filter(value => !/\.ico(?:$|\?)/i.test(value))) {
    try { return { image: await logoFrom(ctx, icon), source: icon }; } catch { /* The next one may work. */ }
  }
  throw new ApiError(422, 'No usable logo was found on the website.', 'Add logo_url with a public https address of a square PNG, JPG, WebP or SVG.');
}

const forget = ctx => { for (const key of ['floor', 'quote', 'live']) ctx.kept.delete(key); };
export const listingOf = item => ({
  slug: item.slug, name: item.name, tagline: item.tagline, description: clean(item.description), category: item.category_slug || item.category || 'other', website_url: item.url, logo_url: logoOf(item),
});

const page = slug => link('/p/' + slug);
/** The listing a launch asks for, and the maker's product that already has that name or website. */
export function launchFields(args, own) {
  const website = websiteOf(args.website), fields = listingFields({ name: args.name, tagline: args.tagline, description: args.description, category: args.category, url: website });
  return { website, fields, known: own.filter(visible).find(item => sameAddress(item.url, website) || item.name.toLowerCase() === fields.name.toLowerCase()) };
}
export const alreadyLive = (item, sells = true) => new ApiError(409, `${item.name} is already live at ${page(item.slug)}.`, item.is_paid || !sells ? 'update_product changes its tagline, description, category or logo.' : 'update_product changes its details. The instant plan keeps it up after its 30 free days.');
export const alreadyQueued = item => ({
  status: 'in_queue', product: listingOf(item), page_url: page(item.slug), goes_live_on: day(item.queue_release_date), checkout: null,
  next_step: `It is already in the queue and goes live on ${day(item.queue_release_date)}. Nothing was submitted again.`,
});
export const planIsFull = (sells = true) => new ApiError(409, 'This maker already has three active or queued projects, which is what the free plan includes.', sells ? 'Each additional project costs $5 once with Instant Launch included. Ask the maker, then use the instant plan.' : `How many projects an account can have is explained at ${link('/pricing')}`);
/** A listing that waits for its payment. Where nothing may be sold it is on hold, and only the website can move it on. */
export const held = (item, now, sells = true) => new ApiError(409, `${item.name} is ${sells ? 'waiting for its payment' : 'saved and on hold'}.`, nextStep(item, now, sells));
/** What the maker should hear next, in the same words after every launch. */
export const NEXT = {
  preview: ({ date, price }) => 'Nothing was submitted. If the maker agrees, call again without preview' + (date ? `. It would go live on ${date}.` : ` to get the $${price} payment link.`),
  queued: date => `It goes live on ${date}, just after midnight UTC.`,
  pay: 'Give the maker the payment link. It goes live as soon as Stripe confirms the payment.',
  stay: 'It is live already. Paying the link keeps it up for good and adds 10 points.',
  saved: price => `This listing is already saved. Call again without preview to get its $${price} payment link.`,
};
export async function launchProduct(ctx, args) {
  const db = ctx.db(), instant = args.plan === 'instant', own = await ownRows(ctx), { website, fields, known } = launchFields(args, own);
  if (known) {
    // Asking twice never lists a product twice. It returns the listing, or the payment link that is still missing.
    if (known.status === 'active' && (known.is_paid || !instant)) throw alreadyLive(known, ctx.sells);
    if (known.status === 'queued' && !instant) return alreadyQueued(known);
    if (!ctx.sells) throw held(known, ctx.now(), false);
    const waiting = { product: listingOf(known), page_url: page(known.slug), goes_live_on: known.status === 'queued' ? day(known.queue_release_date) : null };
    if (args.preview) return { status: 'preview', ...waiting, checkout: null, next_step: NEXT.saved(known.extra_project ? 5 : 1) };
    return { status: STATUS[known.status], ...waiting, checkout: await checkout(ctx, { item: 'instant_launch' }, known), next_step: known.status === 'active' ? NEXT.stay : NEXT.pay };
  }
  const extra = own.filter(item => item.status !== 'paused').length >= 3;
  if (extra && !instant) throw planIsFull(ctx.sells);
  const taken = await rows(db.from('listings').select('id').eq('slug', fields.slug).maybeSingle());
  if (taken) {
    fields.slug = `${fields.slug.slice(0, 56)}-${new URL(website).hostname.replace(/^www\./, '').split('.')[0].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'app'}`;
    if (await rows(db.from('listings').select('id').eq('slug', fields.slug).maybeSingle())) throw new ApiError(409, `The name ${fields.name} is already taken on Digivated.`, 'Choose a slightly different name.');
  }
  const quote = instant ? null : await rows(db.rpc('digivated_v2_launch_quote', { maker: ctx.user.id }));
  if (args.preview) {
    await allow(ctx, 'preview', 60, 'This account has previewed 60 launches today, which is the daily limit.');
    const { source } = await findLogo(ctx, website, args.logo_url);
    return {
      status: 'preview', product: { ...listingOf({ ...fields, category_slug: fields.category }), logo_url: source }, page_url: page(fields.slug), goes_live_on: quote ? day(quote.date) : null, checkout: null,
      next_step: NEXT.preview(instant ? { price: extra ? 5 : 1 } : { date: day(quote.date) }),
    };
  }
  await allow(ctx, 'launch', 10, 'This account has submitted ten products through AI apps today, which is the daily limit.');
  const { image } = await findLogo(ctx, website, args.logo_url);
  const { submitListing } = await import('../v2-api.mjs');
  const saved = await submitListing(db, ctx.user, fields, image, ctx.deps.launch);
  forget(ctx);
  const done = { product: listingOf(saved), page_url: page(saved.slug) }, profile = await readProfile(ctx).catch(() => ({}));
  const finish = profile.name && profile.hasLogo ? '' : ` Finish the maker’s profile too, so people see who made it: ${link('/welcome')}.`;
  if (saved.status === 'active') return { status: 'live', ...done, goes_live_on: null, checkout: null, next_step: 'It is live now.' + finish };
  if (!instant && saved.status === 'queued') return { status: 'in_queue', ...done, goes_live_on: day(saved.queue_release_date), checkout: null, next_step: NEXT.queued(day(saved.queue_release_date)) + finish };
  if (!ctx.sells) return { status: 'on_hold', ...done, goes_live_on: null, checkout: null, next_step: nextStep(saved, ctx.now(), false) };
  try {
    return { status: 'waiting_for_payment', ...done, goes_live_on: saved.status === 'queued' ? day(saved.queue_release_date) : null, checkout: await checkout(ctx, { item: 'instant_launch' }, saved), next_step: NEXT.pay + finish };
  } catch (error) {
    console.error('AI app launch saved without a payment link', error?.status || '');
    return { status: 'waiting_for_payment', ...done, goes_live_on: saved.status === 'queued' ? day(saved.queue_release_date) : null, checkout: null, next_step: 'The listing is saved, but the payment page did not open. Ask for the payment link again.' };
  }
}

/** The names of what was sent. An edit without any change is a mistake worth saying. */
export function changedIn(changes, hint = '') {
  const names = Object.keys(changes).filter(name => changes[name] !== undefined);
  if (!names.length) throw new ApiError(400, 'Say what to change.', hint);
  return names;
}
export const EDIT_HINT = 'Send at least one of tagline, description, category or logo_url.';
export async function updateProduct(ctx, { product, tagline, description, category, logo_url: logo }) {
  const changed = changedIn({ tagline, description, category, logo }, EDIT_HINT);
  const item = await ownProduct(ctx, product);
  if (item.status === 'paused') throw held(item, ctx.now(), ctx.sells);
  await allow(ctx, 'edit', 60, 'This account has made 60 edits through AI apps today, which is the daily limit.');
  let logoImage;
  if (logo) { const { image } = await findLogo(ctx, item.url, logo); logoImage = `data:${image.type};base64,${image.bytes.toString('base64')}`; }
  const { editListing } = await import('../v2-api.mjs');
  const { listing } = await editListing(ctx.db(), ctx.user, {
    edit: item.id, tagline: tagline ?? item.tagline, description: description ?? item.description ?? '', category: category ?? item.category_slug, logoImage,
  }, ctx.deps.launch?.store);
  forget(ctx);
  return { product: listingOf(listing), page_url: page(listing.slug), changed };
}

/* ---------- The badge ---------- */

export const BADGE_STYLES = FLOOR_BADGES.map(badge => badge.key);
export async function badgeCode(ctx, { product, style = 'rank', theme = 'light' }) {
  const item = await findProduct(ctx, product), choice = { style, dark: theme === 'dark' };
  const html = floorBadgeSnippet(item.slug, choice);
  return {
    product: { slug: item.slug, name: item.name }, style, theme, html, jsx: html.replace(/(<img\b[^>]*?)>/, '$1 />').replace(/height="(\d+)"/, 'height={$1}'),
    image_url: style === 'text' ? null : floorBadgeUrl(item.slug, choice), link_url: floorListingUrl(item.slug), points: 30,
    steps: ['Paste the code unchanged into a visible part of the product’s own website, such as the footer.', 'Keep it in the page’s original HTML, so it works without JavaScript, and publish.', 'Have it checked here or on the product’s Digivated page. The 30 points and a dofollow link start right away and stay while the badge does.'],
  };
}
export async function verifyBadge(ctx, { product, page_url: pageUrl }) {
  const item = await ownProduct(ctx, product, { live: true }), url = pageUrl ? websiteOf(pageUrl) : item.url.replace(/^http:/, 'https:');
  await allow(ctx, 'badge', 40, 'This account has checked badges 40 times today, which is the daily limit.');
  const { claimBadge } = await import('../v2-api.mjs');
  const { found } = await claimBadge(ctx.db(), ctx.user, { listing: item.id, url }, ctx.deps.checkBadge);
  if (found) forget(ctx);
  return badgeAnswer(item, url, found);
}
export const badgeAnswer = (item, url, found) => ({
  product: { slug: item.slug, name: item.name }, found: Boolean(found), page_checked: url, points_added: found && !item.badge_active ? 30 : 0,
  next_step: found ? 'Keep the badge up. Digivated checks it every day, and the points and the dofollow link stay while it does.' : `No link to ${floorListingUrl(item.slug)} was found in that page’s HTML. Make sure the change is published and the badge is in the original HTML, not added by JavaScript.`,
});

/* ---------- Paying ---------- */

const EVERY = { month: 'monthly', week: 'weekly' };
const GETS = {
  instant_launch: 'The product goes live as soon as the payment is confirmed, with 10 permanent points and a dofollow link, and stays live.',
  boost: 'Permanent points for the product, added as soon as the payment is confirmed.',
  wallet_topup: 'Points in the maker’s wallet, to use whenever they choose.',
  always_on_today: 'One point a day and a dofollow link for as long as it runs. It renews every month until it’s canceled, which the maker can do at any time in their dashboard: https://digivated.com/dashboard?tab=settings',
  sponsor_slot: 'A sponsor spot beside the leaderboard. It renews every week until it’s canceled, which the maker can do at any time in their dashboard: https://digivated.com/dashboard?tab=settings',
  streak_freeze: 'Keeps the Discovery Streak safe for 7 missed days.',
};
/** The same request always gives the same id, so a retry finds the payment page that is already open. */
export const uuidFrom = text => createHash('sha256').update(text).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-4$3-8$4-$5');

async function checkout(ctx, { item: kind, points, pack_usd: pack, dofollow = false }, product = null) {
  const [{ checkoutOffer, openCheckout, paymentConfig }, user] = await Promise.all([import('../v2-payments.mjs'), ctx.me()]);
  const once = ctx.requestKey ? uuidFrom(`${user.id}:${ctx.requestKey}`) : crypto.randomUUID();
  const offer = checkoutOffer({ kind, listing: product?.id, requestId: once, points, amount: pack === undefined ? undefined : pack * 100, dofollow });
  if (kind === 'instant_launch' && product.extra_project) offer.amount = 500;
  return checkoutAnswer(offer, product, await openCheckout({ config: ctx.deps.payments || paymentConfig(ctx.env), db: ctx.db(), user, offer, origin: SITE, request: ctx.deps.stripe }));
}
export const checkoutAnswer = (offer, product, { cents, interval, url, expiresAt }) => ({
  item: offer.mode, product: product ? { slug: product.slug, name: product.name } : null, price_usd: usd(cents), billing: EVERY[interval] || 'once',
  ...(offer.points ? { points: offer.points } : {}), you_get: GETS[offer.mode], url, expires_at: new Date(expiresAt).toISOString(),
});
/** Whether the item is for one product, once everything it needs was sent. */
export function forProduct({ item, points, pack_usd: pack }) {
  if (item === 'boost' && points === undefined) throw new ApiError(400, 'Say how many points.', 'Send points between 10 and 10,000. Each costs $0.10.');
  if (item === 'wallet_topup' && pack === undefined) throw new ApiError(400, 'Choose a wallet pack.', 'Send pack_usd as 2 for 20 points, 5 for 55 points or 10 for 120 points.');
  return !['wallet_topup', 'streak_freeze'].includes(item);
}
export async function createCheckout(ctx, args) {
  const product = forProduct(args) ? await ownProduct(ctx, args.product, { live: args.item !== 'instant_launch' }) : null;
  if (args.item === 'instant_launch' && product.is_paid) throw new ApiError(409, `${product.name} already has Instant Launch.`);
  await allow(ctx, 'checkout', 40, 'This account has opened 40 payment links through AI apps today, which is the daily limit.');
  return checkout(ctx, args, product);
}

/* ---------- The community ---------- */

const PROFILE_NAMES = { website_url: 'website', social_url: 'social', github_url: 'github', linkedin_url: 'linkedin' };
/** The changes someone sent, under the names a saved profile has. */
export const profileChanges = changes => Object.fromEntries(changedIn(changes).map(name => [PROFILE_NAMES[name] || name, changes[name]]));
export const profileAnswer = (profile, id) => ({
  name: profile.name, handle: profile.handle || null, headline: profile.headline || '', bio: profile.bio || '', location: profile.location || '', building: profile.building || '', skills: profile.skills || [],
  website_url: profile.website || null, social_url: profile.social || null, github_url: profile.github || null, linkedin_url: profile.linkedin || null, profile_url: profile.handle ? link('/@' + profile.handle) : link('/creator?id=' + id),
});
export async function updateProfile(ctx, given) {
  const changes = profileChanges(given);
  await allow(ctx, 'profile', 30, 'This profile has been changed 30 times through AI apps today, which is the daily limit.');
  const { editProfile } = await import('../creator-profile.mjs');
  const done = await editProfile(ctx.redis(), ctx.user.id, changes);
  if (done.error) throw new ApiError(done.status, done.error, done.status === 409 ? `The maker creates it at ${link('/welcome')}.` : '');
  return profileAnswer(done.profile, ctx.user.id);
}

export async function startThread(ctx, { forum, title, body = '' }) {
  if (!forumBySlug[forum]) throw new ApiError(400, 'Choose a forum.', 'One of: ' + Object.keys(forumBySlug).join(', ') + '.');
  const { createThread } = await import('../threads.mjs');
  const { thread } = await createThread(ctx.redis(), await ctx.me(), { forum, title, body }, ctx.now());
  ctx.kept.delete('threads');
  return threadAnswer(thread, thread.author.name);
}
export const threadAnswer = (thread, author) => ({ id: 'thread:' + thread.slug, title: thread.title, forum: thread.forum, author, page_url: link('/threads/' + thread.slug) });
export const replyAnswer = (entry, slug, title) => ({ id: entry.id, thread: title, author: entry.name, text: entry.body, page_url: `${link('/threads/' + slug)}#comment-${entry.id}` });
export const noThread = () => new ApiError(404, 'That thread does not exist or was removed.', 'Find it with list_threads or search.');
/** The slug in whatever names a thread: its address, its id or the slug itself. */
export function threadIn(value) {
  const slug = /\/threads\/([a-z0-9-]{1,100})/.exec(value)?.[1] || clean(value).replace(/^thread:/, '');
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) throw noThread();
  return slug;
}

export async function replyToThread(ctx, { thread, text, reply_to: parentId }) {
  const slug = threadIn(thread), redis = ctx.redis(), id = await redis(['GET', 'digivated:thread:slug:' + slug]);
  const { ensureIdentity, postComment, resolveSubject } = await import('../discussions.mjs');
  const subject = id ? await resolveSubject(redis, 'thread', id) : null;
  if (!subject) throw noThread();
  const account = await ctx.me();
  await allow(ctx, 'reply', 40, 'This account has posted 40 replies through AI apps today, which is the daily limit.');
  const entry = await postComment(redis, { subject, account, identity: await ensureIdentity(redis, account), body: text, parentId, now: ctx.now() });
  ctx.kept.delete('thread:' + slug);
  return replyAnswer(entry, slug, subject.title);
}

export { CATEGORIES };
