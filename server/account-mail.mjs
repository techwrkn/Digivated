import { freeLaunchTime } from '../src/lib/launch-calendar.mjs';
// Transactional emails to a project's owner: status changes (including going
// live from the weekly queue or Instant Publishing) and weekly podium places.
// Private review feedback is never put in an email; it stays behind sign-in.
import { createClient } from '@supabase/supabase-js';
import { renderEmail, sendEmail } from './email-layout.mjs';

const ACCOUNT = 'https://digivated.com/dashboard';
const footer = [{ label: 'Your projects', href: ACCOUNT }, { label: 'Notification settings', href: 'https://digivated.com/notifications#notification-preferences' }];
const listing = record => `https://digivated.com/projects/listing/${encodeURIComponent(record.id)}`;

const updates = {
  approved: record => ({
    subject: `${record.name || 'Your project'} is live on Digivated`,
    label: 'DIGIVATED / LIVE', title: 'Your project is live',
    paragraphs: [`${record.name || 'Your project'} is now public on Digivated.`, 'Share your listing with people who’d try it. Upvotes and comments help more people find it.'],
    cta: { label: 'View your listing', href: listing(record) },
    after: ['Your dashboard shows views, visits, upvotes and comments as they come in.'],
  }),
  featured: record => ({
    subject: `${record.name || 'Your project'} is featured on Digivated`,
    label: 'DIGIVATED / FEATURED', title: 'Your project is featured',
    paragraphs: [`${record.name || 'Your project'} now has a featured spot on the Digivated homepage.`],
    cta: { label: 'View your listing', href: listing(record) },
  }),
  rejected: record => ({
    subject: 'Your Digivated project has an update',
    label: 'DIGIVATED / REVIEW', title: 'Your project was reviewed',
    paragraphs: [`${record.name || 'Your project'} didn’t get approved this time. You can review your project and any notes in your dashboard.`],
    cta: { label: 'Open your projects', href: ACCOUNT },
  }),
  archived: record => ({
    subject: 'Your Digivated project has an update',
    label: 'DIGIVATED / UPDATE', title: 'Your project was archived',
    paragraphs: [`${record.name || 'Your project'} is no longer listed. Sign in for details.`],
    cta: { label: 'Open your projects', href: ACCOUNT },
  }),
  pending: record => ({
    subject: 'Your Digivated project has an update',
    label: 'DIGIVATED / REVIEW', title: 'Your project is back in review',
    paragraphs: [`${record.name || 'Your project'} is being reviewed again. We’ll email you when that’s done.`],
    cta: { label: 'Open your projects', href: ACCOUNT },
  }),
  feedback: record => ({
    subject: 'New private feedback on your Digivated project',
    label: 'DIGIVATED / FEEDBACK', title: 'You have new private feedback',
    paragraphs: [`The Digivated team left private feedback on ${record.name || 'your project'}. Sign in to read it.`],
    cta: { label: 'Read your feedback', href: ACCOUNT },
  }),
};

export function projectUpdate(previous, record) {
  if (!record?.accountId || !record.email || !previous) return null;
  const statusChanged = previous.status !== record.status;
  const feedbackChanged = (previous.reviewFeedback || '') !== (record.reviewFeedback || '');
  if (!statusChanged && !feedbackChanged) return null;
  const make = statusChanged ? (updates[record.status] || updates.pending) : updates.feedback;
  const { subject, ...content } = record.badgeHold && statusChanged && record.status === 'pending' ? {
    subject: 'Add your badge to restore your Digivated listing',
    label: 'DIGIVATED / LISTING', title: 'Your listing is paused',
    paragraphs: [
      `${record.name || 'Your project'} is off the public board because we couldn’t find its Digivated badge. Your project details and votes are saved.`,
      'Open Your Projects, copy the badge to the listed page on your website, publish your site, then choose Check my website to verify and restore your listing.',
    ],
    cta: { label: 'Open Your Projects', href: `${ACCOUNT}#project-${encodeURIComponent(record.id)}` },
  } : previous.badgeHold && statusChanged && ['approved','featured'].includes(record.status) ? {
    subject: 'Your Digivated listing is back online',
    label: 'DIGIVATED / LISTING', title: 'Badge verified',
    paragraphs: [`${record.name || 'Your project'} is back on Digivated with its original listing and votes.`, 'Keep the badge published on your project website.'],
    cta: { label: 'View your listing', href: listing(record) },
  } : make(record);
  return { to: record.email, subject, ...renderEmail({ ...content, preheader: content.paragraphs[0], footer }), idempotencyKey: `digivated-project-${record.id}-r${record.revision}`, flow: 'project' };
}

// Emails only go to the account's confirmed address, and only if it still matches the project.
async function confirmedOwner(record, to, env, accountClient) {
  if (!accountClient && (!env.COMMUNITY_SUPABASE_URL || !env.COMMUNITY_SUPABASE_SECRET_KEY)) return null;
  const client = accountClient || createClient(env.COMMUNITY_SUPABASE_URL, env.COMMUNITY_SUPABASE_SECRET_KEY, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const { data, error } = await client.auth.admin.getUserById(record.accountId);
  return !error && data?.user?.email_confirmed_at && data.user.email?.trim().toLowerCase() === to.trim().toLowerCase();
}

export async function sendProjectUpdate(previous, record, env = process.env, fetcher = fetch, accountClient) {
  const update = projectUpdate(previous, record);
  if (!update) return 'skipped';
  if (!env.RESEND_API_KEY || !env.ACCOUNT_EMAIL_FROM) return 'unavailable';
  try {
    const owner = await confirmedOwner(record, update.to, env, accountClient);
    if (owner === null) return 'unavailable';
    if (!owner) return 'failed';
    return await sendEmail(env, fetcher, update) ? 'sent' : 'failed';
  } catch { return 'failed'; }
}

export function awardEmail(record, rank, weekStart) {
  if (!record?.accountId || !record.email || ![1, 2, 3].includes(rank)) return null;
  const week = new Date(weekStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const place = ['', '#1', '#2', '#3'][rank];
  return {
    to: record.email,
    subject: `${record.name || 'Your project'} placed ${place} this week on Digivated`,
    ...renderEmail({
      label: 'DIGIVATED / WEEKLY PODIUM', title: `You placed ${place} this week`,
      preheader: `${record.name || 'Your project'} finished ${place} in the week of ${week}.`,
      paragraphs: [`${record.name || 'Your project'} finished ${place} in Digivated’s launches for the week of ${week}. Nice work.`, 'Your dashboard has an award badge you can add to your site.'],
      cta: { label: 'Get your award badge', href: ACCOUNT },
      footer,
    }),
    idempotencyKey: `digivated-award-${record.id}-${new Date(weekStart).toISOString().slice(0, 10)}`, flow: 'award',
  };
}

export async function sendAwardEmail(record, rank, weekStart, env = process.env, fetcher = fetch, accountClient) {
  const message = awardEmail(record, rank, weekStart);
  if (!message) return 'skipped';
  if (!env.RESEND_API_KEY || !env.ACCOUNT_EMAIL_FROM) return 'unavailable';
  try {
    const owner = await confirmedOwner(record, message.to, env, accountClient);
    if (owner === null) return 'unavailable';
    if (!owner) return 'failed';
    return await sendEmail(env, fetcher, message) ? 'sent' : 'failed';
  } catch { return 'failed'; }
}

// Legacy launch bookings only. Current Floor listings do not require a badge.
// The badge is optional today and worth 30 points while it stays verified.
const launchDay = record => new Date(freeLaunchTime(record)).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'America/New_York' });
const badgeTip = {
  title: 'Using an AI website builder?',
  body: 'Paste your badge code and this prompt into your builder: “Add this exact link to the footer of the page I submitted. Keep the HTML unchanged and visible in the initial page HTML. Show me the edit before publishing.”',
};
const badgeWhen = record => freeLaunchTime(record) > Date.now() ? `is booked for ${launchDay(record)}` : 'is waiting to go live';
const badgeSteps = [
  { step: true, label: 'Open your project', note: 'Use the button below and copy the badge HTML for this project.' },
  { step: true, label: 'Add it to your site', note: 'Paste the code unchanged into a Custom HTML block in the visible footer of the page you submitted. Or use the AI prompt below.' },
  { step: true, label: 'Publish and check', note: 'Publish the page, then return to your project and select “Check my website”.' },
];
const badgeCheck = 'We check automatically every 5 minutes. If you just published the badge, you can leave the rest to us.';
const badgeMessages = {
  'owner-reminder': record => ({
    subject: 'A quick note about your Digivated badge',
    title: 'Add your Digivated badge',
    paragraphs: [
      `Hi, we couldn’t find the Digivated badge for ${record.name || 'your project'} on the page you submitted. Here’s how to finish setting up your listing.`,
    ],
    list: [
      { step: true, label: 'Copy your badge', note: 'Open your project below and copy its badge code.' },
      { step: true, label: 'Put it on your website', note: 'Paste the code into a Custom HTML block in the footer of the page you submitted. Publish the page.' },
      { step: true, label: 'Check the page', note: 'Go back to Digivated and choose “Check my website”. If you already added the badge, start here.' },
    ],
    cta: { label: 'Open your project', href: `${ACCOUNT}#project-${encodeURIComponent(record.id)}` },
    after: ['If you get stuck, reply to this email and tell us which website builder you use.'],
    callout: badgeTip,
  }),
  finish: record => ({
    subject: `One step left to launch ${record.name || 'your project'}`,
    label: 'DIGIVATED / LAUNCH', title: 'One last step for your free launch',
    paragraphs: [`We saved ${record.name || 'your project'}. We couldn’t find its badge on ${record.url || 'the submitted page'} yet. Here’s how to add it.`],
    list: badgeSteps,
    cta: { label: 'Open your badge', href: `${ACCOUNT}#project-${encodeURIComponent(record.id)}` },
    after: [badgeCheck], callout: badgeTip,
  }),
  nudge: record => ({
    subject: `One step left to launch ${record.name || 'your project'}`,
    label: 'DIGIVATED / LAUNCH', title: 'Add your badge to launch',
    paragraphs: [`${record.name || 'Your project'} ${badgeWhen(record)} under your original launch booking. That booking needs the Digivated badge on your site before it goes live. New Floor listings do not require a badge. It is optional and worth 30 points while verified.`],
    list: badgeSteps,
    cta: { label: 'Open your badge', href: `${ACCOUNT}#project-${encodeURIComponent(record.id)}` },
    after: [badgeCheck], callout: badgeTip,
  }),
  'last-call': record => ({
    subject: `${record.name || 'Your project'} launches ${launchDay(record)}. Your badge is still missing`,
    label: 'DIGIVATED / LAST CALL', title: 'Your launch is almost here',
    paragraphs: [`${record.name || 'Your project'} launches ${launchDay(record)}, and the badge is still missing on ${record.url}.`],
    list: badgeSteps,
    cta: { label: 'Add your badge now', href: `${ACCOUNT}#project-${encodeURIComponent(record.id)}` },
    after: [badgeCheck], callout: badgeTip,
  }),
  verified: record => ({
    subject: `Badge found. ${record.name || 'Your project'} launches ${launchDay(record)}`,
    label: 'DIGIVATED / LAUNCH', title: 'You’re all set',
    paragraphs: [`We found the Digivated badge on your site, so your original launch booking for ${record.name || 'your project'} is locked in for ${launchDay(record)} at 9:00 AM Eastern.`, 'Keep your badge visible so visitors can find your listing. New Floor listings use the daily queue just after midnight UTC, and the badge there is optional for 30 points.'],
    cta: { label: 'Open your dashboard', href: ACCOUNT },
  }),
};
export function badgeEmail(record, stage) {
  if (!record?.accountId || !record.email || !badgeMessages[stage] || !record.launch?.scheduledAt) return null;
  const { subject, ...content } = badgeMessages[stage](record);
  return { to: record.email, subject, ...renderEmail({ ...content, preheader: content.paragraphs[0], footer }), idempotencyKey: `digivated-badge-${stage}-${record.id}`, flow: 'badge',
    ...(stage === 'owner-reminder' ? { replyTo: 'techwrk@outlook.com' } : {}) };
}
export async function sendBadgeEmail(record, stage, env = process.env, fetcher = fetch, accountClient) {
  const message = badgeEmail(record, stage);
  if (!message) return 'skipped';
  const mailEnv = stage !== 'verified' && env.SIGNUP_RESEND_API_KEY && env.SIGNUP_EMAIL_FROM
    ? { RESEND_API_KEY: env.SIGNUP_RESEND_API_KEY, ACCOUNT_EMAIL_FROM: env.SIGNUP_EMAIL_FROM }
    : env;
  if (!mailEnv.RESEND_API_KEY || !mailEnv.ACCOUNT_EMAIL_FROM) return 'unavailable';
  try {
    const owner = await confirmedOwner(record, message.to, env, accountClient);
    if (owner === null) return 'unavailable';
    if (!owner) return 'failed';
    return await sendEmail(mailEnv, fetcher, message) ? 'sent' : 'failed';
  } catch { return 'failed'; }
}
