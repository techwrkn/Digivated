// The optional half of the launch flow, spread over the day for listings that are already live:
// good news when a listing is doing well, and a reminder when its free badge is missing.
// (Queued, live, payment and expiry notices are service updates in v2-notify.mjs.)
//
// A maker gets at most one of these every two days and one badge email a week, a badge is
// mentioned twice at most, and each milestone once. One click in the email, or the switch
// in Notification settings, turns them off.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { deliverEmail, renderEmail } from './email-layout.mjs';
import { isEmailSuppressed } from './email-suppression.mjs';
import { getNotificationPreferences, notifyWall, saveNotificationPreferences } from './notifications.mjs';
import { redisClient } from './submissions.mjs';
import { checkBadge } from './v2-badge.mjs';
import { accountMailer, notifyExpiring, ownerEmail, plural, referralTip, scorePanel } from './v2-notify.mjs';
import { rows } from './v2-store.mjs';

const SITE = 'https://digivated.com';
const DAY = 864e5;
const BADGE_POINTS = 30;
export const LAUNCH_MAIL = Object.freeze({ firstBadgeAfter: 3, lastBadgeAfter: 10, perDay: 10, noticesPerRun: 4, perEmail: 5 });
// Resend's free plan stops at 100 emails a day and 3,000 a month, sign-in codes included.
// Optional emails step aside well before that, so there is always room for the ones people wait for.
const FREE_PLAN = { day: 60, month: 2500 };
function nearFreePlanLimit(response) {
  const used = name => Number(response?.headers?.get?.(name)) || 0;
  const day = used('x-resend-daily-quota'); // Only sent on the free plan.
  return day >= FREE_PLAN.day || (day > 0 && used('x-resend-monthly-quota') >= FREE_PLAN.month);
}

const SENT = 'digivated:launch-mail:sent'; // Hash: listing id → what its maker has already been told.
export const quietKey = id => `digivated:launch-mail:quiet:${id}`;
export const badgeRestKey = id => `digivated:launch-mail:badge:${id}`;

const number = value => (Number(value) || 0).toLocaleString('en-US');
const short = (name, max = 40) => name.length <= max ? name : name.slice(0, max - 1).replace(/\s+\S*$/, '').replace(/[\s,:;|–—-]+$/, '') + '…';
const host = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'your site'; } };
const names = items => new Intl.ListFormat('en-US').format(items.map(item => item.name));
const page = item => `${SITE}/p/${item.slug}`;

/* ---------- What a listing has earned a note about ---------- */

const RANKS = [1, 3, 10];
const CLICKS = [1000, 500, 250, 100, 50, 25, 10];
const UPVOTES = [250, 100, 50, 25, 10, 5];
const reached = score => ({
  rank: score.total_points > 0 ? RANKS.find(step => score.rank <= step) || 0 : 0,
  clicks: CLICKS.find(step => score.outbound_clicks >= step) || 0,
  upvotes: UPVOTES.find(step => score.upvotes >= step) || 0,
});

/** The best thing that happened to a listing since its maker last heard from us, or null. */
export function goodNews(score, seen = {}) {
  if (!score) return null;
  const now = reached(score);
  if (now.rank && (!seen.rank || now.rank < seen.rank)) return { kind: 'rank', step: now.rank };
  if (now.clicks > (seen.clicks || 0)) return { kind: 'clicks', step: now.clicks };
  if (now.upvotes > (seen.upvotes || 0)) return { kind: 'upvotes', step: now.upvotes };
  return null;
}

/** The place a listing would hold right now with its 30 badge points. Older listings win ties, as on The Floor. */
export function placeWithBadge(board, score) {
  const points = score.total_points + BADGE_POINTS;
  const older = other => Date.parse(other.created_at) - Date.parse(score.created_at) || (other.id < score.id ? -1 : 1);
  return 1 + board.filter(other => other.id !== score.id
    && (other.total_points > points || (other.total_points === points && older(other) < 0))).length;
}

/** Which of a maker's listings are due a badge reminder: 'first' ones go before 'last' ones. */
export function badgeDue(listings, sent, now = Date.now()) {
  const waiting = listings.filter(item => !item.badge_active && Date.parse(item.launched_at) <= now - LAUNCH_MAIL.firstBadgeAfter * DAY
    // A free listing in its last days gets the expiry notices instead.
    && (item.is_paid || item.legacy_ref || !item.free_expires_at || Date.parse(item.free_expires_at) > now + 8 * DAY));
  const first = waiting.filter(item => !sent.get(item.id)?.badge);
  if (first.length) return { stage: 'first', items: first.slice(0, LAUNCH_MAIL.perEmail) };
  const last = waiting.filter(item => sent.get(item.id).badge === 1 && sent.get(item.id).badgeAt <= now - LAUNCH_MAIL.lastBadgeAfter * DAY);
  return last.length ? { stage: 'last', items: last.slice(0, LAUNCH_MAIL.perEmail) } : null;
}

/* ---------- The emails ---------- */

const badgePicture = { src: SITE + '/email/badge.png', width: 143, height: 30, alt: 'A Digivated badge' };
const badgeSteps = item => [
  { step: true, label: 'Copy your badge', note: `Open ${item ? 'your' : 'each'} listing while signed in and pick the style you like.`, picture: badgePicture },
  { step: true, label: `Paste it into ${item ? host(item.url) : 'your site'}`, note: 'It’s one line of HTML. The footer is a good spot.' },
  { step: true, label: 'Choose Verify', note: 'Publish your page, then verify it on your listing.' },
];
const builderTip = { title: 'Built with an AI website builder?', body: 'Paste your badge code into the chat and say: “Add this exact link to the footer of my home page. Keep the HTML unchanged and visible in the page source.”' };

// What the badge would change today: one listing gets a card, several share a table.
function badgeFigures(items) {
  const place = rank => `#${number(rank)}${items.length === 1 ? ' all-time' : ''}`;
  const cells = ({ score, withBadge }) => [
    { label: 'Now', value: plural(score.total_points, 'point'), note: place(score.rank) },
    { label: 'With your badge', value: plural(score.total_points + BADGE_POINTS, 'point'), note: place(withBadge), accent: true },
  ];
  const scored = items.filter(item => item.score);
  if (!scored.length) return {};
  if (items.length === 1) return { panel: { cells: cells(scored[0]) } };
  return { compare: { columns: ['Now', 'With your badge'], rows: scored.map(item => ({ title: item.name, href: page(item) + '#badge', cells: cells(item) })) } };
}

function badgeMail(stage, items) {
  const [item] = items, several = items.length > 1;
  const figures = badgeFigures(items);
  const cta = several ? { label: 'Open your dashboard', href: SITE + '/dashboard' } : { label: 'Get your badge', href: page(item) + '#badge' };
  const list = badgeSteps(several ? null : item);
  const why = `The points arrive right away, count toward ${several ? 'each listing’s' : 'your'} place today and all-time, and stay for as long as the badge does. Visitors who click it land on your listing, where they can upvote it and leave a review.`;
  if (stage === 'found') return {
    subject: several ? 'We found your badges. Verify them for 30 points each' : `We found ${short(item.name)}’s badge. Verify it for 30 points`,
    title: several ? 'Your badges are up' : 'Your badge is up',
    paragraphs: [several
      ? `We spotted the Digivated badges for ${names(items)}. One step is left: open each listing and choose Verify, and it gets its 30 bonus points right away.`
      : `We spotted the Digivated badge on ${host(item.url)}. One step is left: open your listing and choose Verify, and ${item.name} gets its 30 bonus points right away.`],
    ...figures, cta: several ? cta : { ...cta, label: 'Verify your badge' },
    verb: 'has its badge up. Verify it for 30 points',
  };
  if (stage === 'last') return {
    subject: several ? 'Your listings still have 30 free points waiting' : `${short(item.name)} still has 30 free points waiting`,
    title: 'Your free points are still here',
    paragraphs: [several
      ? `We still couldn’t find the Digivated badges for ${names(items)}. Each one is free, and gives its listing 30 bonus points.`
      : `We still couldn’t find ${item.name}’s Digivated badge on ${host(item.url)}. It’s free, it’s one line of HTML, and it gives your listing 30 bonus points.`],
    ...figures, list, cta, after: [why, `This is the last reminder we’ll send about ${several ? 'these badges' : 'this badge'}.`], callout: builderTip,
    verb: 'still has 30 free points waiting',
  };
  return {
    subject: several ? `30 free points for each of your ${items.length} products` : `30 free points for ${short(item.name)}`,
    title: several ? 'Pick up 30 free points each' : 'Pick up 30 free points',
    paragraphs: [several
      ? `${names(items)} are live on The Floor, but we couldn’t find their Digivated badges yet. Each badge gives its listing 30 bonus points, free. That’s worth as much as 30 upvotes.`
      : `${item.name} is live on The Floor, but we couldn’t find its Digivated badge on ${host(item.url)} yet. Add it and your listing gets 30 bonus points, free. That’s worth as much as 30 upvotes.`],
    ...figures, list, cta, after: [why], callout: builderTip,
    verb: 'can pick up 30 free points with its badge',
  };
}

function goodMail({ kind, step }, item, total) {
  const { score } = item, name = short(item.name);
  const words = {
    rank: step === 1 ? { subject: `${name} is #1 on The Floor`, title: 'You’re #1 on The Floor', body: `${item.name} is at the top of The Floor, ahead of every other product on it. Congratulations.`, verb: 'is #1 on The Floor' }
      : { subject: `${name} is in the top ${step} on The Floor`, title: `You’re in the top ${step}`, body: `${item.name} is now #${number(score.rank)} all-time out of ${number(total)} products on The Floor. Congratulations.`, verb: `is in the top ${step} on The Floor` },
    clicks: { subject: `${name} passed ${number(step)} clicks from Digivated`, title: `${number(step)} clicks and counting`, body: `Digivated has now sent ${plural(score.outbound_clicks, 'click')} to ${host(item.url)}. People are finding ${item.name}.`, verb: `passed ${number(step)} clicks` },
    upvotes: { subject: `${name} passed ${number(step)} upvotes`, title: `${number(step)} upvotes and counting`, body: `${item.name} now has ${plural(score.upvotes, 'upvote')} on The Floor. People like what you made.`, verb: `passed ${number(step)} upvotes` },
  }[kind];
  return {
    subject: words.subject, title: words.title, verb: words.verb,
    paragraphs: [words.body],
    panel: scorePanel(score), cta: { label: 'Share your launch', href: page(item) + '#share' },
    after: [referralTip, ...(item.badge_active ? [] : ['Your badge would add 30 more points, free. You’ll find it on your listing.'])],
  };
}

/** One finished email: { subject, html, text, headers, verb }. */
export function launchMail(kind, { items, news, total = 0, unsubscribe, address }) {
  const { subject, verb, ...content } = kind === 'good' ? goodMail(news, items[0], total) : badgeMail(kind, items);
  return {
    subject, verb,
    ...renderEmail({
      label: 'DIGIVATED / THE FLOOR', preheader: content.paragraphs[0], ...content,
      footer: [`You’re getting this because ${items.length > 1 ? 'your products are' : `${short(items[0].name, 60)} is`} listed on Digivated.\n${address}\n`, { label: 'Unsubscribe from launch tips', href: unsubscribe }],
    }),
    headers: { 'List-Unsubscribe': `<${unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

/* ---------- Unsubscribe ---------- */

const ACCOUNT = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const sign = (id, secret) => createHmac('sha256', secret).update(`launch-mail:${id}`).digest('hex');
export const launchMailUnsubscribeUrl = (id, secret) => `${SITE}/api/return-emails?action=launch-unsubscribe&id=${id}&signature=${sign(id, secret)}`;
export function validLaunchMailUnsubscribe(params, secret) {
  const id = params.get('id') || '', given = Buffer.from(params.get('signature') || '');
  if (!ACCOUNT.test(id)) return false;
  const expected = Buffer.from(sign(id, secret));
  return given.length === expected.length && timingSafeEqual(given, expected);
}
export async function unsubscribeLaunchMail(redis, id) {
  const current = await getNotificationPreferences(redis, id);
  if (current.tips) await saveNotificationPreferences(redis, id, { ...current, tips: false });
}

/* ---------- The run ---------- */

async function wholeBoard(db) {
  const board = [];
  for (let offset = 0; offset < 6000; offset += 60) {
    const part = await rows(db.rpc('digivated_v2_board', { mode: 'all', category: null, product_slug: null, page_offset: offset }));
    board.push(...part);
    if (part.length < 60) break;
  }
  return board.map(row => ({ ...row, ...Object.fromEntries(['rank', 'total_points', 'upvotes', 'outbound_clicks'].map(key => [key, Number(row[key]) || 0])) }));
}

async function alreadySent(redis, listings) {
  const saved = listings.length ? await redis(['HMGET', SENT, ...listings.map(item => item.id)]) : [];
  if (!Array.isArray(saved) || saved.length !== listings.length) throw new Error('Incomplete launch mail records');
  return new Map(listings.map((item, index) => [item.id, saved[index] ? JSON.parse(saved[index]) : {}]));
}

// A lookup or a claim that fails must never send: the maker is simply picked up by the next run.
async function mailMaker({ redis, db, env, fetcher, board, sent, now, findBadge, mailer, dayKey }, userId, listings) {
  const secret = env.SUBMISSIONS_REDIS_REST_TOKEN;
  const best = listings.map(item => ({ item, news: goodNews(item.score, sent.get(item.id)) })).filter(entry => entry.news)
    .sort((a, b) => a.item.score.rank - b.item.score.rank)[0];
  let due = best ? null : badgeDue(listings, sent, now);
  if (!best && !due) return 'nothing';
  const preferences = await getNotificationPreferences(redis, userId);
  if (!preferences.enabled || !preferences.tips) return 'off';
  if (due && await redis(['EXISTS', badgeRestKey(userId)])) return 'resting';
  const to = await ownerEmail(db, userId);
  if (!to || await isEmailSuppressed(redis, to, secret)) return 'unreachable';
  if (due) {
    // Never ask for a badge that is already there. If it only needs the last click, say so instead.
    const found = await Promise.all(due.items.map(item => findBadge(item.badge_url || item.url, item.slug, item.legacy_ref, item.url)));
    if (found.some(Boolean)) due = { stage: 'found', items: due.items.filter((_, index) => found[index]) };
  }
  if (await redis(['SET', quietKey(userId), '1', 'NX', 'EX', 2 * 86400 - 3600]) !== 'OK') return 'resting';
  const today = Number(await redis(['INCR', dayKey]));
  if (today === 1) await redis(['EXPIRE', dayKey, 2 * 86400]);
  if (today > LAUNCH_MAIL.perDay) { await redis(['DEL', quietKey(userId)]); return 'limited'; }

  const kind = best ? 'good' : due.stage, items = best ? [best.item] : due.items;
  const after = item => {
    const before = sent.get(item.id);
    if (!best) return { ...before, badge: (before.badge || 0) + 1, badgeAt: now, at: now };
    const { rank, clicks, upvotes } = reached(item.score);
    // The best place ever told, so slipping and climbing back is not news twice.
    return { ...before, at: now, rank: rank && before.rank ? Math.min(rank, before.rank) : rank || before.rank || 0, clicks: Math.max(clicks, before.clicks || 0), upvotes: Math.max(upvotes, before.upvotes || 0) };
  };
  // Written before sending, so a timeout can never turn into the same email twice.
  await redis(['HSET', SENT, ...items.flatMap(item => [item.id, JSON.stringify(after(item))])]);
  if (due) await redis(['SET', badgeRestKey(userId), '1', 'EX', 7 * 86400 - 3600]);
  const { verb, ...message } = launchMail(kind, {
    items: items.map(item => ({ ...item, withBadge: item.score && placeWithBadge(board, item.score) })),
    news: best?.news, total: board.length, unsubscribe: launchMailUnsubscribeUrl(userId, secret), address: env.WEEKLY_EMAIL_POSTAL_ADDRESS,
  });
  const outcome = await deliverEmail(mailer, fetcher, { ...message, to, idempotencyKey: `digivated-launch-${kind}-${items[0].id}-${new Date(now).toISOString().slice(0, 10)}`, flow: kind === 'good' ? 'milestone' : 'badge-reminder' });
  if (outcome === 'refused') return 'refused'; // This address can never work, so what was written above stands.
  if (outcome !== 'sent') {
    // The provider said no, so nothing went out. Forget this attempt and try again tomorrow, after everyone else's turn.
    await redis(['HSET', SENT, ...items.flatMap(item => [item.id, JSON.stringify(sent.get(item.id))])]);
    await redis(['SET', quietKey(userId), '1', 'EX', 20 * 3600]);
    if (due) await redis(['DEL', badgeRestKey(userId)]);
    return 'failed';
  }
  for (const item of items) {
    const key = kind === 'good' ? `good_${best.news.kind}_${best.news.step}:${item.id}` : `badge_${kind}:${item.id}`;
    await notifyWall(redis, { recipientId: userId, key, name: item.name, verb, href: `/p/${item.slug}#${kind === 'good' ? 'share' : 'badge'}` }).catch(() => false);
  }
  return kind;
}

/** Once an hour through the day: a few expiry notices first, then at most one optional email. */
export async function runLaunchMail(db, deps = {}) {
  const env = deps.env || process.env, now = deps.now || Date.now(), today = new Date(now).toISOString().slice(0, 10);
  const redis = deps.redis || redisClient(env);
  let nearLimit = false;
  const fetcher = async (...request) => {
    const response = await (deps.fetcher || fetch)(...request);
    nearLimit ||= nearFreePlanLimit(response);
    return response;
  };
  // Expiry notices matter most, so they go out even when the board can't be read.
  // Every run of a day looks at the same window, so a notice is never missed or repeated.
  const board = await wholeBoard(db).catch(error => { console.warn('Launch mail board failed', { error: error?.message }); return null; });
  const scores = new Map((board || []).map(row => [row.id, row]));
  const told = await notifyExpiring(db, { env, redis, fetcher, limit: LAUNCH_MAIL.noticesPerRun }, new Date(today + 'T14:00:00Z'), scores);
  const result = { expiring: told.length };
  if (!board) return { ...result, reason: 'board unavailable' };
  const mailer = accountMailer(env);
  if (!mailer || !env.WEEKLY_EMAIL_POSTAL_ADDRESS || !env.SUBMISSIONS_REDIS_REST_TOKEN) return { ...result, reason: 'not configured' };
  const dayKey = `digivated:launch-mail:day:${today}`;
  const enough = () => redis(['SET', dayKey, String(LAUNCH_MAIL.perDay), 'EX', 2 * 86400]);
  if (nearLimit) await enough();
  if (Number(await redis(['GET', dayKey])) >= LAUNCH_MAIL.perDay) return { ...result, reason: 'enough for today' };

  const live = (await rows(db.from('listings')
    .select('id,user_id,slug,name,url,legacy_ref,is_paid,launched_at,free_expires_at,badge_url,badge_active')
    .eq('status', 'active').order('launched_at').limit(1000))).map(item => ({ ...item, score: scores.get(item.id) }));
  const sent = await alreadySent(redis, live);
  const makers = new Map();
  for (const item of live) if (item.user_id && !told.includes(item.user_id)) makers.set(item.user_id, [...(makers.get(item.user_id) || []), item]);
  // Makers we have never written to come first, then whoever has waited longest, so everyone gets a turn.
  const last = ([, items]) => Math.max(...items.map(item => { const before = sent.get(item.id); return before.at || (Object.keys(before).length ? 1 : 0); }));
  const queue = [...makers].sort((a, b) => last(a) - last(b));

  const context = { redis, db, env, fetcher, board, sent, now, mailer, dayKey, findBadge: deps.findBadge || checkBadge };
  const started = Date.now();
  for (const maker of queue) {
    if (Date.now() - started > 80_000) break;
    const outcome = await mailMaker(context, ...maker).catch(error => { console.warn('Launch mail failed', { error: error?.message }); return 'error'; });
    result[outcome] = (result[outcome] || 0) + 1;
    // One email per run. A maker whose lookup broke doesn't hold up the next one, unless it keeps happening.
    if (outcome === 'error' ? result.error >= 3 : !['nothing', 'off', 'resting', 'unreachable'].includes(outcome)) break;
  }
  if (nearLimit) await enough();
  return result;
}
