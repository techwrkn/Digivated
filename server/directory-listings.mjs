// Owner-listed directories for /directories.
//
// Two ways in, both automated:
// - Free while any official Digivated badge is live on the owner's site with a
//   followed link (no nofollow, ugc or sponsored). A daily recheck suspends
//   the listing after three straight failures; it returns when the badge does.
// - $10 once through Stripe Checkout for a permanent followed listing with no
//   badge. Activation happens only in the signed webhook, idempotently.
//
// The 33 editorial entries in src/data/directories.mjs stay untouched. Owner
// listings live in Redis beside the other Digivated records and merge into the
// public list as "Owner listed" with no invented Domain Rating.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { directories } from '../src/data/directories.mjs';
import { redisClient } from './submissions.mjs';
import { readProjectSite, readPublicImage, siteDetails, siteExtras } from './project-site.mjs';
import { logoImage, storeLogo, LISTING_BODY_LIMIT } from './v2-logo.mjs';
import { v2db } from './v2-store.mjs';
import { paymentConfig, stripe } from './v2-payments.mjs';
import { cardGuardFields, guardCheckoutCreation, rememberCheckoutSession } from './checkout-guard.mjs';

export const DIRECTORY_PRICE_CENTS = 1000;
export const DIRECTORY_CATEGORIES = ['Launch', 'AI', 'SaaS', 'Developer', 'Design', 'Marketing', 'Other'];
const STATUSES = ['pending_badge', 'pending_payment', 'active_badge', 'active_paid', 'suspended_badge', 'suspended_payment', 'spam', 'rejected'];
const recordKey = id => `digivated:directory-listing:${id}`;
const domainKey = domain => `digivated:directory-listing:domain:${domain}`;
const slugKey = slug => `digivated:directory-listing:slug:${slug}`;
const auditKey = id => `digivated:directory-listing:audit:${id}`;
const visibilityKey = id => `digivated:directory-listing:hidden:${id}`;
const ACTIVE_KEY = 'digivated:directory-listing:active';
const ALL_KEY = 'digivated:directory-listing:all';
const intentKey = intent => `digivated:directory-listing:intent:${intent}`;
const sessionKey = session => `digivated:directory-listing:session:${session}`;

export class DirectoryListingError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new DirectoryListingError(status, message); };

export const slugify = value => String(value || '').toLowerCase().normalize('NFKD')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
export const domainOf = value => {
  try { return new URL(value).hostname.replace(/^www\./i, '').toLowerCase(); } catch { return ''; }
};
const httpsUrl = (value, label, { optional = false } = {}) => {
  if (!value && optional) return '';
  let url;
  try { url = new URL(String(value || '')); } catch { fail(400, `Enter a valid ${label}.`); }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')
    || !url.hostname.includes('.') || String(value).length > 500) fail(400, `Enter a public HTTPS ${label}.`);
  url.hash = '';
  return url.href;
};
const text = (value, label, max, min = 1) => {
  const out = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (out.length < min || out.length > max) fail(400, `Check the ${label} length.`);
  return out;
};

// Spam and quality gate. Deliberately plain: no invented scores, every rule
// explainable to the owner who trips it.
export function validateDirectoryListing(body = {}) {
  if (body.company) fail(400, 'Please use the listing form.');
  const name = text(body.name, 'directory name', 70, 2);
  const url = httpsUrl(body.url, 'directory URL');
  const domain = domainOf(url);
  if (domain === 'digivated.com' || domain.endsWith('.digivated.com')) fail(400, 'Digivated is already listed.');
  const submitUrl = httpsUrl(body.submitUrl || url, 'submission URL');
  if (domainOf(submitUrl) !== domain) fail(400, 'The submission page must be on the same domain as the directory.');
  const badgeUrl = httpsUrl(body.badgeUrl || url, 'badge page URL');
  if (domainOf(badgeUrl) !== domain) fail(400, 'The badge page must be on the same domain as the directory.');
  const description = text(body.description, 'description', 280, 30);
  if ((description.match(/https?:\/\//gi) || []).length > 1) fail(400, 'Keep the description to one link at most.');
  if (/(casino|porn|adult|viagra|crypto giveaway|free money|backlink farm|buy backlinks)/i.test(`${name} ${description}`)) {
    fail(400, 'This directory cannot be listed.');
  }
  const category = DIRECTORY_CATEGORIES.includes(body.category) ? body.category : 'Launch';
  const plan = body.plan === 'paid' ? 'paid' : 'free_badge';
  const tagline = body.tagline ? text(body.tagline, 'tagline', 90) : '';
  const email = text(body.email, 'email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.');
  const logo = '';
  const slug = slugify(body.slug || name);
  if (!slug || ['submit', 'tracker', 'guides', 'owner', 'all', 'free', 'dofollow', 'instant', 'ai', 'saas', 'new', 'leaderboard'].includes(slug)) {
    fail(400, 'Choose a different directory name.');
  }
  if (directories.some(d => d.domain === domain || d.slug === slug)) {
    fail(409, 'This directory is already in the verified list. Use claim or correct on its page.');
  }
  return { name, slug, url, domain, submitUrl, badgeUrl, description, tagline, category, plan, email, logo };
}

// Any official badge counts: a visible anchor to Digivated directories (or the
// owner profile) carrying our marker or logo, with a followed rel.
export function badgeSnippets(listing) {
  const href = `https://digivated.com/directories/owner/${listing.slug}`;
  const marker = `data-digivated-directory="${listing.id}"`;
  return {
    text: `<a href="${href}" ${marker}>Listed on Digivated</a>`,
    light: `<a href="${href}" ${marker} style="display:inline-flex;align-items:center;gap:8px;padding:8px 12px;border:1px solid #d8dce6;border-radius:10px;background:#fff;color:#111;font:600 14px/1.2 system-ui,sans-serif;text-decoration:none"><img src="https://digivated.com/digivated-icon-192.png" alt="" width="20" height="20">Listed on Digivated</a>`,
    dark: `<a href="${href}" ${marker} style="display:inline-flex;align-items:center;gap:8px;padding:8px 12px;border-radius:10px;background:#111;color:#fff;font:600 14px/1.2 system-ui,sans-serif;text-decoration:none"><img src="https://digivated.com/digivated-icon-192.png" alt="" width="20" height="20">Listed on Digivated</a>`,
  };
}

const decode = s => String(s || '').replace(/&(?:amp|quot|apos|lt|gt|#39);/g, m => ({ '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>', '&#39;': "'" }[m]));
const attributes = tag => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
  .map(m => [m[1].toLowerCase(), decode(m[2] ?? m[3] ?? m[4])]));

export function inspectDirectoryBadge(html, listing) {
  const source = String(html || '').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|textarea|template)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  let sawDigivated = false;
  let sawBadRel = false;
  let sawHidden = false;
  for (const match of source.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)) {
    const tag = match[0].slice(0, match[0].indexOf('>') + 1);
    const a = attributes(tag);
    let target;
    try { target = new URL(a.href || ''); } catch { continue; }
    if (!/^(?:www\.)?digivated\.com$/i.test(target.hostname)) continue;
    const officialPath = target.pathname === '/directories' || target.pathname === '/directories/'
      || target.pathname === `/directories/owner/${listing.slug}` || target.pathname === `/directories/${listing.slug}`;
    if (!officialPath) continue;
    sawDigivated = true;
    const marker = a['data-digivated-directory'];
    const hasLogo = /digivated\.com\/[^"']*(?:icon|badge|logo)/i.test(match[1]);
    const hasText = /digivated/i.test(match[1].replace(/<[^>]*>/g, ' '));
    if (marker && marker !== listing.id) continue;
    if (!marker && !hasLogo && !hasText) continue;
    const rel = String(a.rel || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (rel.some(token => ['nofollow', 'ugc', 'sponsored'].includes(token))) { sawBadRel = true; continue; }
    const unquoted = tag.replace(/"[^"]*"|'[^']*'/g, '');
    const hidden = /(?:\s)(?:hidden|inert)(?:\s|=|>)/i.test(unquoted)
      || /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse))/i.test(a.style || '');
    if (hidden) { sawHidden = true; continue; }
    return { ok: true, rel: rel.join(' '), href: target.href };
  }
  const problem = sawBadRel
    ? 'Your badge link carries nofollow, ugc or sponsored. Remove that rel value so the link is followed, then verify again.'
    : sawHidden ? 'Your badge looks hidden. Make it visible on the page, then verify again.'
    : sawDigivated ? 'We found a Digivated link, but not an official directory badge. Copy a snippet from this page.'
    : 'Badge not found on that page. Paste a snippet into your footer or homepage, publish, then verify again.';
  return { ok: false, problem };
}

const hashToken = token => createHash('sha256').update(String(token)).digest('hex');
const sameHash = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length
  && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const parse = raw => { try { return typeof raw === 'string' ? JSON.parse(raw) : null; } catch { return null; } };

async function audit(redis, id, event, detail = {}) {
  await redis(['RPUSH', auditKey(id), JSON.stringify({ at: new Date().toISOString(), event, ...detail })]);
  await redis(['LTRIM', auditKey(id), '-200', '-1']);
}
async function save(redis, listing) {
  listing.updatedAt = new Date().toISOString();
  await redis(['SET', recordKey(listing.id), JSON.stringify(listing)]);
  const active = listing.status.startsWith('active_');
  await redis([active ? 'SADD' : 'SREM', ACTIVE_KEY, listing.id]);
  return listing;
}
export async function getDirectoryListing(redis, id) {
  if (!/^[a-f0-9-]{36}$/i.test(id || '')) return null;
  return parse(await redis(['GET', recordKey(id)]));
}
function requireToken(listing, token) {
  if (!listing) fail(404, 'Listing not found.');
  if (!token || !sameHash(hashToken(token), listing.tokenHash || '')) fail(403, 'Use the manage token from when this listing was created.');
}

const CREATE_LUA = `
if redis.call('EXISTS', KEYS[2]) == 1 then return 'domain' end
if redis.call('EXISTS', KEYS[3]) == 1 then return 'slug' end
redis.call('SET', KEYS[1], ARGV[1])
redis.call('SET', KEYS[2], ARGV[2])
redis.call('SET', KEYS[3], ARGV[2])
redis.call('SADD', KEYS[4], ARGV[2])
return 'ok'`;

export function directoryAutofillFromHtml(html, pageUrl) {
  const base = siteDetails(html), extra = siteExtras(html, pageUrl);
  const plain = value => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const links = [...String(html).matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map(m => { try { return { href: new URL(m[1], pageUrl), label: plain(m[2]) }; } catch { return null; } }).filter(Boolean)
    .filter(x => x.href.protocol === 'https:' && domainOf(x.href.href) === domainOf(pageUrl));
  const submit = links.find(x => /(submit|launch|add.*(product|startup|site)|list.*(product|startup))/i.test(x.href.pathname + ' ' + x.label));
  const haystack = `${base.name} ${base.description} ${plain(html).slice(0, 4000)}`.toLowerCase();
  const category = /\bai\b|artificial intelligence/.test(haystack) ? 'AI'
    : /developer|api|open source|github/.test(haystack) ? 'Developer'
    : /saas|software as a service/.test(haystack) ? 'SaaS'
    : /design|figma|ui\b|ux\b/.test(haystack) ? 'Design'
    : /marketing|seo|growth/.test(haystack) ? 'Marketing' : 'Launch';
  const description = plain(base.description).slice(0, 280);
  return { name: (extra.name || base.name).slice(0, 70), tagline: description.split(/[.!?]/)[0].slice(0, 90),
    description, category, submitUrl: submit?.href.href || '', icons: extra.icons };
}
export async function autofillDirectory(url, { readSite = readProjectSite, readImage = readPublicImage } = {}) {
  const clean = httpsUrl(url, 'directory URL');
  const page = await readSite(clean);
  const found = directoryAutofillFromHtml(page.html, page.url || clean);
  let logo = '';
  for (const icon of found.icons) {
    try { const image = await readImage(icon); logo = `data:${image.type};base64,${image.data}`; break; } catch {}
  }
  const { icons, ...rest } = found;
  return { ...rest, url: page.url || clean, badgeUrl: page.url || clean, logo };
}
export async function createDirectoryListing(redis, body, { now = new Date(), env = process.env, store = storeLogo, db } = {}) {
  const fields = validateDirectoryListing(body);
  if (body.logoImage) {
    try { fields.logo = await store(db || v2db(env), logoImage(body.logoImage)); }
    catch (error) { fail(error.status || 400, error.message || 'That logo could not be uploaded.'); }
  }
  const id = randomUUID();
  const token = randomBytes(24).toString('base64url');
  const listing = {
    id, ...fields, status: fields.plan === 'paid' ? 'pending_payment' : 'pending_badge', source: 'owner',
    tokenHash: hashToken(token), badgeFailures: 0,
    badgeVerifiedAt: null, badgeCheckedAt: null, badgeRel: null,
    stripeProductId: null, stripePriceId: null, stripeSessionId: null,
    stripePaymentIntentId: null, stripeCustomerId: null, paidAt: null,
    checkoutAttempts: 0, createdAt: now.toISOString(), updatedAt: now.toISOString(),
  };
  const result = await redis(['EVAL', CREATE_LUA, '4', recordKey(id), domainKey(fields.domain), slugKey(fields.slug), ALL_KEY, JSON.stringify(listing), id]);
  if (result === 'domain') fail(409, 'A listing for this domain already exists.');
  if (result === 'slug') fail(409, 'A listing with this name already exists.');
  await audit(redis, id, 'created', { domain: fields.domain });
  return { listing, token, snippets: badgeSnippets(listing) };
}

export async function verifyDirectoryBadge(redis, id, token, { readSite = readProjectSite } = {}) {
  const listing = await getDirectoryListing(redis, id);
  requireToken(listing, token);
  if (listing.status === 'spam' || listing.status === 'rejected') fail(403, 'This listing cannot be verified.');
  let page;
  try { page = await readSite(listing.badgeUrl); }
  catch (error) { fail(422, error.message || 'Your badge page could not be checked.'); }
  const result = inspectDirectoryBadge(page.html, listing);
  listing.badgeCheckedAt = new Date().toISOString();
  if (!result.ok) {
    await save(redis, listing);
    await audit(redis, id, 'badge_check_failed', { problem: result.problem });
    return { ok: false, problem: result.problem, listing: publicDirectoryListing(listing) };
  }
  listing.badgeVerifiedAt = listing.badgeCheckedAt;
  listing.badgeRel = result.rel;
  listing.badgeFailures = 0;
  if (listing.status !== 'active_paid') listing.status = 'active_badge';
  await save(redis, listing);
  await audit(redis, id, 'badge_verified', { rel: result.rel, href: result.href });
  return { ok: true, listing: publicDirectoryListing(listing) };
}

export function directoryPriceId(env = process.env) {
  const id = env.STRIPE_PRICE_DIRECTORY_LISTING || '';
  return /^price_[A-Za-z0-9]{8,80}$/.test(id) ? id : '';
}

export async function createDirectoryCheckout(redis, id, token, { env = process.env, origin = 'https://digivated.com', request = stripe } = {}) {
  const listing = await getDirectoryListing(redis, id);
  requireToken(listing, token);
  if (listing.status === 'active_paid') fail(409, 'This listing is already permanent.');
  if (listing.status === 'spam' || listing.status === 'rejected') fail(403, 'This listing cannot be paid for.');
  const price = directoryPriceId(env);
  if (!price) fail(503, 'Directory checkout is being connected.');
  const config = paymentConfig(env);
  try {
    await guardCheckoutCreation(redis, { accountId: listing.id, email: listing.email });
  } catch (error) {
    fail(error.status || 429, error.message);
  }
  listing.checkoutAttempts = Number(listing.checkoutAttempts || 0) + 1;
  if (listing.status === 'pending_badge') listing.status = 'pending_payment';
  await save(redis, listing);
  const session = await request(config, '/checkout/sessions', {
    idempotency: `digivated-directory:${listing.id}:${listing.checkoutAttempts}`,
    form: {
      mode: 'payment',
      client_reference_id: listing.id,
      customer_email: listing.email,
      ...cardGuardFields('Permanent directory listing with a dofollow link. One-time payment.'),
      'payment_method_types[0]': 'card',
      'payment_method_types[1]': 'link',
      'payment_method_types[2]': 'cashapp',
      'line_items[0][price]': price,
      'line_items[0][quantity]': '1',
      'metadata[site]': 'digivated',
      'metadata[kind]': 'directory_listing',
      'metadata[directory_listing_id]': listing.id,
      'payment_intent_data[metadata][site]': 'digivated',
      'payment_intent_data[metadata][kind]': 'directory_listing',
      'payment_intent_data[metadata][directory_listing_id]': listing.id,
      'payment_intent_data[description]': `Digivated permanent directory listing for ${listing.domain}`,
      customer_creation: 'always',
      allow_promotion_codes: 'false',
      success_url: `${origin}/directories/submit?listing=${listing.id}&paid=1`,
      cancel_url: `${origin}/directories/submit?listing=${listing.id}`,
    },
  });
  if (!session?.id || !session?.url || new URL(session.url).origin !== 'https://checkout.stripe.com') {
    fail(503, 'Checkout is temporarily unavailable. Please try again shortly.');
  }
  await rememberCheckoutSession(redis, listing.id, { accountId: listing.id, email: listing.email, sessionId: session.id });
  listing.stripeSessionId = session.id;
  listing.stripePriceId = price;
  await save(redis, listing);
  await redis(['SET', sessionKey(session.id), listing.id]);
  await audit(redis, id, 'checkout_created', { session: session.id, price });
  return { url: session.url, amountCents: DIRECTORY_PRICE_CENTS };
}

export const isDirectoryListingEvent = event => {
  const object = event?.data?.object;
  return object?.metadata?.site === 'digivated' && object?.metadata?.kind === 'directory_listing'
    && /^[a-f0-9-]{36}$/i.test(object?.metadata?.directory_listing_id || '');
};

// Signed-webhook application. Every branch is idempotent: Stripe retries and
// duplicate deliveries land on the same record without double activation.
export async function applyDirectoryListingEvent(event, redis) {
  const object = event?.data?.object;
  if (event?.type === 'checkout.session.completed' || event?.type === 'checkout.session.async_payment_succeeded') {
    if (!isDirectoryListingEvent(event)) return { handled: false };
    if (object.mode !== 'payment' || object.payment_status !== 'paid'
      || object.currency !== 'usd' || object.amount_total !== DIRECTORY_PRICE_CENTS
      || object.client_reference_id !== object.metadata.directory_listing_id) return { handled: false };
    const listing = await getDirectoryListing(redis, object.metadata.directory_listing_id);
    if (!listing) return { handled: false };
    const already = listing.status === 'active_paid' && listing.stripeSessionId === object.id;
    listing.status = 'active_paid';
    listing.stripeSessionId = object.id;
    listing.stripePaymentIntentId = typeof object.payment_intent === 'string' ? object.payment_intent : listing.stripePaymentIntentId;
    listing.stripeCustomerId = typeof object.customer === 'string' ? object.customer : listing.stripeCustomerId;
    listing.paidAt = listing.paidAt || new Date().toISOString();
    await save(redis, listing);
    await redis(['SET', sessionKey(object.id), listing.id]);
    if (listing.stripePaymentIntentId) await redis(['SET', intentKey(listing.stripePaymentIntentId), listing.id]);
    if (!already) await audit(redis, listing.id, 'paid_activated', { session: object.id, intent: listing.stripePaymentIntentId });
    return { handled: true, granted: true, duplicate: already };
  }
  if (['charge.refunded', 'charge.dispute.created', 'charge.dispute.closed'].includes(event?.type)) {
    const intent = object?.payment_intent;
    if (typeof intent !== 'string') return { handled: false };
    const id = await redis(['GET', intentKey(intent)]);
    if (!id) return { handled: false };
    const listing = await getDirectoryListing(redis, id);
    if (!listing) return { handled: false };
    if (event.type === 'charge.dispute.closed' && object.status === 'won') {
      listing.status = 'active_paid';
    } else if (event.type !== 'charge.refunded' || object.refunded || object.amount_refunded >= DIRECTORY_PRICE_CENTS) {
      listing.status = 'suspended_payment';
    } else return { handled: false };
    await save(redis, listing);
    await audit(redis, id, event.type, { intent });
    return { handled: true };
  }
  return { handled: false };
}

// Daily recheck for badge listings. Paid listings are permanent and skipped.
export async function recheckDirectoryBadges(redis, { readSite = readProjectSite, limit = 100 } = {}) {
  const ids = await redis(['SMEMBERS', ACTIVE_KEY]);
  let checked = 0, suspended = 0;
  for (const id of (Array.isArray(ids) ? ids : []).slice(0, limit)) {
    const listing = await getDirectoryListing(redis, id);
    if (!listing || listing.status !== 'active_badge') continue;
    checked++;
    let ok = false;
    try {
      const page = await readSite(listing.badgeUrl);
      const result = inspectDirectoryBadge(page.html, listing);
      ok = result.ok;
      if (ok) listing.badgeRel = result.rel;
    } catch { ok = false; }
    listing.badgeCheckedAt = new Date().toISOString();
    if (ok) {
      listing.badgeVerifiedAt = listing.badgeCheckedAt;
      listing.badgeFailures = 0;
    } else {
      listing.badgeFailures = Number(listing.badgeFailures || 0) + 1;
      if (listing.badgeFailures >= 3) { listing.status = 'suspended_badge'; suspended++; }
    }
    await save(redis, listing);
    await audit(redis, id, ok ? 'badge_recheck_ok' : 'badge_recheck_failed', { failures: listing.badgeFailures });
  }
  return { checked, suspended };
}

export function publicDirectoryListing(listing) {
  if (!listing) return null;
  const price = listing.plan === 'paid' || listing.status === 'active_paid' ? '$10 once' : 'Free';
  return {
    id: listing.id, name: listing.name, slug: listing.slug, path: `/directories/owner/${listing.slug}`,
    url: listing.submitUrl, domain: listing.domain, focus: listing.category,
    description: listing.description, advice: listing.tagline || listing.description, tagline: listing.tagline || '', plan: listing.plan || 'free_badge', logo: listing.logo || '',
    price, dr: null, follow: listing.status === 'active_paid' ? 'Permanent followed listing' : 'Followed while badge is live',
    timing: 'Owner listed', source: listing.url, instant: '', evidence: null,
    ownerListed: true, verified: listing.status.startsWith('active_'),
    badgeVerifiedAt: listing.badgeVerifiedAt, paid: listing.status === 'active_paid',
    status: listing.status, createdAt: listing.createdAt, updatedAt: listing.updatedAt,
  };
}

export async function directoryIsHidden(redis, id) {
  return Boolean(await redis(['GET', visibilityKey(id)]));
}

export async function setDirectoryVisibility(redis, id, hidden) {
  if (typeof hidden !== 'boolean') fail(400, 'Choose whether to hide the directory.');
  const listing = await getDirectoryListing(redis, id);
  if (!listing) fail(404, 'Listing not found.');
  if (hidden) await redis(['SET', visibilityKey(id), '1']);
  else await redis(['DEL', visibilityKey(id)]);
  return { hidden };
}

export async function listActiveDirectoryListings(redis) {
  const ids = await redis(['SMEMBERS', ACTIVE_KEY]);
  if (!Array.isArray(ids) || !ids.length) return [];
  const raws = await redis(['MGET', ...ids.map(recordKey)]);
  const visibility = await redis(['MGET', ...ids.map(visibilityKey)]);
  return (Array.isArray(raws) ? raws : []).map(parse).filter((listing, index) => listing?.status.startsWith('active_') && !visibility[index])
    .map(publicDirectoryListing)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export async function adminDirectoryListings(redis, { status = '', includeVisibility = false } = {}) {
  const ids = await redis(['SMEMBERS', ALL_KEY]);
  if (!Array.isArray(ids) || !ids.length) return [];
  const raws = await redis(['MGET', ...ids.map(recordKey)]);
  const visibility = includeVisibility ? await redis(['MGET', ...ids.map(visibilityKey)]) : [];
  return (Array.isArray(raws) ? raws : []).map((raw, index) => {
    const listing = parse(raw);
    if (listing && includeVisibility) listing.hidden = Boolean(visibility[index]);
    return listing;
  }).filter(Boolean)
    .filter(l => !status || l.status === status)
    .map(({ tokenHash, ...rest }) => rest)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export async function adminSetDirectoryStatus(redis, id, status) {
  if (!STATUSES.includes(status)) fail(400, 'Choose a valid status.');
  const listing = await getDirectoryListing(redis, id);
  if (!listing) fail(404, 'Listing not found.');
  listing.status = status;
  await save(redis, listing);
  await audit(redis, id, 'admin_status', { status });
  return publicDirectoryListing(listing);
}

const json = (res, status, payload) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(payload));
};
async function bodyOf(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += Buffer.byteLength(chunk);
    if (size > LISTING_BODY_LIMIT) fail(413, 'Too large.');
    chunks.push(Buffer.from(chunk));
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { fail(400, 'Send JSON.'); }
}
async function rateLimit(redis, req, kind = 'create', max = 10) {
  const ip = String(req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown').slice(0, 64);
  const bucket = createHash('sha256').update(`${kind}:${ip}:${new Date().toISOString().slice(0, 10)}`).digest('hex');
  const key = `digivated:directory-listing:rate:${bucket}`;
  const count = Number(await redis(['INCR', key]));
  if (count === 1) await redis(['EXPIRE', key, 86400]);
  if (count > max) fail(429, 'Too many tries today. Try again tomorrow.');
}

export function makeDirectoryListingsHandler(deps = {}) {
  return async (req, res) => {
    try {
      const env = deps.env || process.env;
      const redis = deps.redis || redisClient(env);
      const url = new URL(req.url, 'https://digivated.com');
      const action = url.searchParams.get('action') || '';
      if (req.method === 'GET' && !action) {
        res.setHeader('Cache-Control', 'public, no-cache');
        return json(res, 200, { listings: await listActiveDirectoryListings(redis) });
      }
      if (req.method === 'GET' && action === 'admin') {
        const secret = env.DIRECTORY_ADMIN_TOKEN || env.CRON_SECRET || '';
        if (!secret || req.headers.authorization !== `Bearer ${secret}`) fail(401, 'Unauthorized.');
        return json(res, 200, { listings: await adminDirectoryListings(redis, { status: url.searchParams.get('status') || '' }) });
      }
      if (req.method !== 'POST') fail(405, 'Method not allowed.');
      const origin = env.SUBMISSIONS_ORIGIN || 'https://digivated.com';
      const preview = env.VERCEL_ENV === 'preview' && env.VERCEL_URL ? `https://${env.VERCEL_URL}` : '';
      if ((req.headers.origin !== origin && req.headers.origin !== preview) || req.headers['sec-fetch-site'] === 'cross-site') {
        fail(403, 'Open Digivated to continue.');
      }
      const body = await bodyOf(req);
      if (action === 'autofill') {
        await rateLimit(redis, req, 'autofill', 30);
        try { return json(res, 200, await autofillDirectory(body.url, deps)); }
        catch (error) { fail(422, error.message || 'That site could not be read. Fill the form yourself.'); }
      }
      if (action === 'create') {
        await rateLimit(redis, req);
        const { listing, token, snippets } = await createDirectoryListing(redis, body, { env, store: deps.storeLogo, db: deps.db });
        return json(res, 201, { listing: publicDirectoryListing(listing), token, snippets, priceCents: DIRECTORY_PRICE_CENTS });
      }
      if (action === 'verify') return json(res, 200, await verifyDirectoryBadge(redis, body.id, body.token, deps));
      if (action === 'checkout') {
        return json(res, 200, await createDirectoryCheckout(redis, body.id, body.token, { env, origin: preview || origin, request: deps.stripeRequest || stripe }));
      }
      if (action === 'admin-status') {
        const secret = env.DIRECTORY_ADMIN_TOKEN || env.CRON_SECRET || '';
        if (!secret || req.headers.authorization !== `Bearer ${secret}`) fail(401, 'Unauthorized.');
        return json(res, 200, { listing: await adminSetDirectoryStatus(redis, body.id, body.status) });
      }
      fail(400, 'Choose an action.');
    } catch (error) {
      const status = error instanceof DirectoryListingError ? error.status : 503;
      if (status === 503) console.warn('Directory listings unavailable', error.name || '');
      return json(res, status, { error: status === 503 ? 'Directory listings are temporarily unavailable.' : error.message });
    }
  };
}

export function makeDirectoryCronHandler(deps = {}) {
  return async (req, res) => {
    const env = deps.env || process.env;
    const secret = env.CRON_SECRET || '';
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) return json(res, 401, { error: 'Unauthorized.' });
    try {
      const redis = deps.redis || redisClient(env);
      return json(res, 200, await recheckDirectoryBadges(redis, deps));
    } catch {
      return json(res, 500, { error: 'Temporary failure.' });
    }
  };
}
