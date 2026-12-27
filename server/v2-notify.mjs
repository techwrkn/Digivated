// The Floor's service updates: one in-app notification and one email per
// event (queued, live, payment, expiring). Delivery is best effort and never
// fails the request, payment or cron job that triggered it.
import { renderEmail, sendEmail } from './email-layout.mjs';
import { notifyWall } from './notifications.mjs';
import { redisClient } from './submissions.mjs';

const SITE = 'https://digivated.com';
const footer = [
  { label: 'Your dashboard', href: SITE + '/dashboard' },
  { label: 'Notification settings', href: SITE + '/notifications#notification-preferences' },
];
const plural = (count, word) => `${(Number(count) || 0).toLocaleString('en-US')} ${word}${count === 1 ? '' : 's'}`;
const day = date => new Date(String(date).slice(0, 10) + 'T00:00:00Z')
  .toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
const page = listing => '/p/' + listing.slug;
const instantTip = { label: 'Want it live sooner?', note: 'Instant Launch skips the queue for $1 and adds 10 permanent points and a dofollow link.' };
const referralTip = 'Share your listing link. Each unique visitor it brings adds a point for 30 days.';

// Each builder returns the in-app line and the email for one event.
export const WALL_MESSAGES = {
  queued: ({ listing }) => ({
    key: 'queued:' + listing.id, verb: `is queued for ${day(listing.queue_release_date)}`, href: '/submit',
    subject: `${listing.name} is in the free queue`,
    title: 'You’re in the free queue',
    paragraphs: [`${listing.name} goes live on The Floor on ${day(listing.queue_release_date)} (UTC). Up to ten free launches are released each day in submission order, one per maker per day.`],
    list: [instantTip], cta: { label: 'Open your listings', href: SITE + '/submit' },
  }),
  live: ({ listing }) => ({
    key: 'live:' + listing.id, verb: 'is live on The Floor', href: page(listing) + '#share',
    subject: `${listing.name} is live on The Floor`,
    title: `${listing.name} is live`,
    paragraphs: [`${listing.name} is now ranked on The Floor. Every point counts toward its place today and all-time.`],
    list: listing.is_paid ? [] : [{ label: 'Free listing', note: 'Free listings stay up for 30 days. Instant Launch keeps yours permanently for $1.' }],
    cta: { label: 'Share your launch', href: SITE + page(listing) + '#share' }, after: [referralTip],
  }),
  expiring: ({ listing }) => ({
    key: 'expiring:' + listing.id, verb: 'leaves The Floor in 3 days', href: '/submit',
    subject: `${listing.name} leaves The Floor in 3 days`,
    title: 'Your free listing ends soon',
    paragraphs: [`${listing.name} is a free listing, so it comes off The Floor on ${day(listing.free_expires_at)} (UTC).`, 'Instant Launch keeps it on The Floor permanently for $1, with 10 permanent points and a dofollow link.'],
    cta: { label: 'Keep it for $1', href: SITE + '/submit' },
  }),
  payment: ({ listing, checkout }) => {
    const name = listing?.name || 'Your listing';
    const receipts = {
      instant_launch: { verb: 'is live with Instant Launch', title: 'Instant Launch confirmed', body: `${name} is live on The Floor with 10 permanent points and a dofollow link. It won’t expire.` },
      boost: { verb: `gained ${plural(checkout.points, 'point')}`, title: 'Your boost is live', body: `${plural(checkout.points, 'point')} were added to ${name}. They count toward its rank today and all-time.` },
      wallet_topup: { verb: `${plural(checkout.points, 'point')} added to your wallet`, title: 'Your wallet is topped up', body: `${plural(checkout.points, 'point')} are in your wallet. Spend them in one click to overtake the listing just above yours, from 1 point.` },
      always_on_today: { verb: 'is now Always on Today', title: 'Always on Today is on', body: `${name} gets 1 permanent point every day at 00:01 UTC, so it always appears on Today, with a dofollow link. It renews monthly until you cancel.` },
      sponsor_slot: { verb: 'has a sponsor slot', title: 'Your sponsor slot is booked', body: `${name} is in a sponsor slot above The Floor. It renews weekly until you cancel. Sponsors never change leaderboard ranks.` },
      streak_freeze: { verb: 'your Discovery Streak is frozen for 7 days', title: 'Streak freeze added', body: 'Your Discovery Streak is protected for the next 7 days.' },
    };
    const receipt = receipts[checkout.kind];
    if (!receipt) return null;
    const href = listing && ['instant_launch', 'boost', 'always_on_today', 'sponsor_slot'].includes(checkout.kind) ? page(listing) : '/dashboard';
    return {
      key: 'payment:' + checkout.id, verb: receipt.verb, href, name: checkout.kind === 'wallet_topup' || checkout.kind === 'streak_freeze' ? 'Payment received:' : name,
      subject: `${receipt.title}, $${(checkout.amount_cents / 100).toFixed(2)}`,
      title: receipt.title,
      paragraphs: [receipt.body, `We received $${(checkout.amount_cents / 100).toFixed(2)}. Stripe emails your receipt separately.`],
      cta: { label: href === '/dashboard' ? 'Open your dashboard' : 'View your listing', href: SITE + href },
    };
  },
};

async function ownerEmail(db, userId) {
  const { data, error } = await db.auth.admin.getUserById(userId);
  return !error && data?.user?.email_confirmed_at ? data.user.email : null;
}

export async function notifyWallEvent(db, event, context, deps = {}) {
  const message = WALL_MESSAGES[event]?.(context);
  const userId = context.listing?.user_id || context.checkout?.user_id;
  if (!message || !userId) return { notified: false, emailed: false };
  const env = deps.env || process.env;
  let notified = false, emailed = false, redisDown = false;
  try {
    const redis = deps.redis || redisClient();
    notified = await notifyWall(redis, { recipientId: userId, key: message.key, name: message.name || context.listing?.name, verb: message.verb, href: message.href });
  } catch (error) {
    redisDown = true;
    console.warn('Wall notification failed', { event, error: error?.message });
  }
  // The in-app marker makes each email go out once; without Redis, Resend's
  // idempotency key still stops a retry from sending twice.
  if (notified || redisDown) {
    try {
      // Account mail settings first; the signup sender is the backup, as for account emails.
      const mailEnv = env.RESEND_API_KEY && env.ACCOUNT_EMAIL_FROM ? env
        : { RESEND_API_KEY: env.SIGNUP_RESEND_API_KEY, ACCOUNT_EMAIL_FROM: env.SIGNUP_EMAIL_FROM };
      if (mailEnv.RESEND_API_KEY && mailEnv.ACCOUNT_EMAIL_FROM) {
        const to = await ownerEmail(db, userId);
        if (to) {
          const { subject, key, title, paragraphs, list, cta, after } = message;
          const { html, text } = renderEmail({ label: 'DIGIVATED / THE FLOOR', preheader: paragraphs[0], footer, title, paragraphs, list, cta, after, signature: event === 'payment' ? 'digivated' : true });
          emailed = await sendEmail(mailEnv, deps.fetcher || fetch, { to, subject, html, text, idempotencyKey: 'digivated-wall-' + key.replace(/:/g, '-'), flow: event === 'payment' ? 'receipt' : 'floor' });
        }
      }
    } catch (error) { console.warn('Wall email failed', { event, error: error?.message }); }
  }
  return { notified, emailed };
}

const LISTING = 'id,user_id,slug,name,is_paid,status,queue_release_date,free_expires_at';

// After a first payment (or a subscription's first invoice) is recorded.
export async function notifyPayment(db, checkoutId, deps) {
  try {
    const { data: checkout } = await db.from('digivated_v2_checkout').select('id,user_id,kind,points,amount_cents,listing_id').eq('id', checkoutId).maybeSingle();
    if (!checkout) return null;
    const { data: listing } = checkout.listing_id
      ? await db.from('listings').select(LISTING).eq('id', checkout.listing_id).maybeSingle()
      : { data: null };
    return await notifyWallEvent(db, 'payment', { checkout, listing }, deps);
  } catch (error) { console.warn('Wall payment notice failed', error?.message); return null; }
}

// After the daily queue release: include the previous UTC day for retries and manual releases.
export async function notifyReleased(db, deps, now = new Date()) {
  try {
    const midnight = new Date(+now - 864e5).toISOString().slice(0, 10) + 'T00:00:00Z';
    const { data } = await db.from('listings').select(LISTING).eq('status', 'active').eq('is_paid', false)
      .not('free_expires_at', 'is', null).gte('launched_at', midnight).order('launched_at', { ascending: false }).limit(50);
    for (const listing of data || []) await notifyWallEvent(db, 'live', { listing }, deps);
    return (data || []).length;
  } catch (error) { console.warn('Wall release notice failed', error?.message); return 0; }
}

// Once a day: free listings that will be removed in about 3 days. Listings
// kept by an active Always on Today subscription are not removed, so skip them.
export async function notifyExpiring(db, deps, now = new Date()) {
  try {
    const from = new Date(+now + 2 * 864e5).toISOString(), to = new Date(+now + 3 * 864e5).toISOString();
    const { data } = await db.from('listings').select(LISTING).eq('status', 'active').eq('is_paid', false)
      .is('legacy_ref', null).gte('free_expires_at', from).lt('free_expires_at', to).limit(50);
    const ids = (data || []).map(listing => listing.id);
    const { data: kept } = ids.length
      ? await db.from('daily_subscriptions').select('listing_id').in('listing_id', ids).in('status', ['active', 'trialing']).gt('current_period_end', now.toISOString())
      : { data: [] };
    const skip = new Set((kept || []).map(row => row.listing_id));
    const expiring = (data || []).filter(listing => !skip.has(listing.id));
    for (const listing of expiring) await notifyWallEvent(db, 'expiring', { listing }, deps);
    return expiring.length;
  } catch (error) { console.warn('Wall expiry notice failed', error?.message); return 0; }
}
