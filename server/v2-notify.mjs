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
export const plural = (count, word) => `${(Number(count) || 0).toLocaleString('en-US')} ${word}${count === 1 ? '' : 's'}`;
const day = date => new Date(String(date).slice(0, 10) + 'T00:00:00Z')
  .toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
const page = listing => '/p/' + listing.slug;
const instantTip = { label: 'Want it live sooner?', note: 'Instant Launch skips the queue for $1 and adds 10 permanent points and a dofollow link.' };
export const referralTip = 'Share your listing link. Each unique visitor it brings adds a point for 30 days.';
const badgeTip = { label: 'Pick up 30 free points', note: 'Put your badge on your site. It’s free, and your listing keeps the points and a dofollow link for as long as the badge stays up.' };

// How a listing is doing, for the emails that have something to show.
export const scorePanel = score => !score || !(score.total_points > 0) ? null : { cells: [
  { label: 'Place', value: '#' + Number(score.rank).toLocaleString('en-US') },
  { label: 'Points', value: Number(score.total_points).toLocaleString('en-US') },
  ...(score.upvotes > 0 ? [{ label: 'Upvotes', value: Number(score.upvotes).toLocaleString('en-US') }] : []),
  ...(score.outbound_clicks > 0 ? [{ label: 'Clicks', value: Number(score.outbound_clicks).toLocaleString('en-US') }] : []),
] };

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
    list: [...(listing.badge_active ? [] : [{ ...badgeTip, href: SITE + page(listing) + '#badge' }]),
      ...(listing.is_paid ? [] : [{ label: 'Free listing', note: 'Free listings stay up for 30 days. Instant Launch keeps yours permanently for $1.' }])],
    cta: { label: 'Share your launch', href: SITE + page(listing) + '#share' }, after: [referralTip],
  }),
  expiring: ({ listing, last = false, score }) => ({
    key: `expiring_${last ? 'last' : 'week'}:${listing.id}`, verb: last ? 'has one day left on The Floor' : 'leaves The Floor in a week', href: '/submit',
    subject: last ? `Tomorrow is ${listing.name}’s last day on The Floor` : `One week left for ${listing.name} on The Floor`,
    title: last ? 'Tomorrow is your last day' : 'Your free listing ends in a week',
    paragraphs: [`Free listings stay up for 30 days, so ${listing.name} comes off The Floor on ${day(listing.free_expires_at)} (UTC).${last ? ' This is the last reminder.' : ''}`,
      `Want to keep it${score?.total_points > 0 ? ' and everything it has earned' : ''}? Instant Launch makes it permanent for $1, with 10 permanent points and a dofollow link.`],
    panel: scorePanel(score), cta: { label: 'Keep it for $1', href: SITE + '/submit' },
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
      subject: `Digivated · ${receipt.title}, $${(checkout.amount_cents / 100).toFixed(2)}`,
      title: receipt.title,
      paragraphs: [receipt.body, `Paid $${(checkout.amount_cents / 100).toFixed(2)} USD. ${['always_on_today', 'sponsor_slot'].includes(checkout.kind) ? 'Manage renewal in your Digivated dashboard.' : 'This is a one-time payment.'}`],
      cta: { label: href === '/dashboard' ? 'Open your dashboard' : 'View your listing', href: SITE + href },
    };
  },
};

// Account mail settings first; the signup sender is the backup, as for account emails.
export function accountMailer(env) {
  const mailEnv = env.RESEND_API_KEY && env.ACCOUNT_EMAIL_FROM ? env
    : { RESEND_API_KEY: env.SIGNUP_RESEND_API_KEY, ACCOUNT_EMAIL_FROM: env.SIGNUP_EMAIL_FROM };
  return mailEnv.RESEND_API_KEY && mailEnv.ACCOUNT_EMAIL_FROM ? mailEnv : null;
}

export async function ownerEmail(db, userId) {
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
      const mailEnv = accountMailer(env);
      if (mailEnv) {
        const to = await ownerEmail(db, userId);
        if (to) {
          const { subject, key, title, paragraphs, panel, list, cta, after } = message;
          const { html, text } = renderEmail({ label: 'DIGIVATED / THE FLOOR', preheader: paragraphs[0], footer, title, paragraphs, panel, list, cta, after, signature: event === 'payment' ? 'digivated' : true });
          emailed = await sendEmail(mailEnv, deps.fetcher || fetch, { to, subject, html, text, idempotencyKey: 'digivated-wall-' + key.replace(/:/g, '-'), flow: event === 'payment' ? 'receipt' : 'floor' });
        }
      }
    } catch (error) { console.warn('Wall email failed', { event, error: error?.message }); }
  }
  return { notified, emailed };
}

const LISTING = 'id,user_id,slug,name,is_paid,status,queue_release_date,free_expires_at,badge_active';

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

// Free listings a week from the end, then again the day before the last one. Each notice goes out
// once; with a limit, a run sends that many and the next run of the day picks up the rest.
// Listings kept by an active Always on Today subscription are not removed, so skip them.
// Returns the makers who were told, so nothing optional reaches them the same day.
export async function notifyExpiring(db, deps, now = new Date(), scores = new Map()) {
  try {
    const between = async (from, to) => (await db.from('listings').select(LISTING).eq('status', 'active').eq('is_paid', false)
      .is('legacy_ref', null).gte('free_expires_at', new Date(+now + from * 864e5).toISOString()).lt('free_expires_at', new Date(+now + to * 864e5).toISOString()).limit(50)).data || [];
    const ending = [...(await between(1, 2)).map(listing => ({ listing, last: true })), ...(await between(6, 7)).map(listing => ({ listing }))];
    const ids = ending.map(({ listing }) => listing.id);
    const { data: kept } = ids.length
      ? await db.from('daily_subscriptions').select('listing_id').in('listing_id', ids).in('status', ['active', 'trialing']).gt('current_period_end', now.toISOString())
      : { data: [] };
    const skip = new Set((kept || []).map(row => row.listing_id));
    const expiring = ending.filter(({ listing }) => !skip.has(listing.id));
    let left = deps.limit ?? Infinity;
    for (const { listing, last } of expiring) {
      if (left <= 0) break;
      const { notified, emailed } = await notifyWallEvent(db, 'expiring', { listing, last, score: scores.get(listing.id) }, deps);
      if (notified || emailed) left--;
    }
    return expiring.map(({ listing }) => listing.user_id);
  } catch (error) { console.warn('Wall expiry notice failed', error?.message); return []; }
}
