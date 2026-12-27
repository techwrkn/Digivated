import { badgePicker } from './badge-picker.js';
import { cardIconMarkup } from '../lib/card-icons.mjs';
// Shared, plain-language status model for a creator's project.
// Used by Your Projects (dashboard) and the submission success screen.

const DAY = 86400000;
export const formatDate = value => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-US', { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '';
};
// The server supplies the scheduled date at 9:00 AM Eastern.
export const localLaunchTime = value => {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return '';
  return new Date(time).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};
export const daysUntil = (value, now = Date.now()) => {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  return Math.ceil((time - now) / DAY);
};
const relativeDays = days => days === null ? '' : days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
const domain = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'your website'; } };

// Returns { key, label, tone, steps:[{label, state:'done'|'current'|'todo'|'stopped', detail}] }
export function projectStage(item, now = Date.now()) {
  const launch = item.launch?.kind === 'free' || item.launch?.scheduledAt ? item.launch : null;
  const live = ['approved', 'featured'].includes(item.status);
  const saved = { label: 'Saved', state: 'done', detail: formatDate(item.date) };
  if (item.status === 'rejected') return { key: 'rejected', label: 'Not selected', tone: 'bad', steps: [{ ...saved, label: 'Submitted' }, { label: 'Reviewed', state: 'stopped', detail: 'Not selected this time' }] };
  if (item.status === 'archived') return { key: 'archived', label: 'Archived', tone: 'muted', steps: [{ ...saved, label: 'Submitted' }, { label: 'Archived', state: 'stopped' }] };
  if (item.awaitingInstantPayment) return { key: 'payment', label: 'Payment needed', tone: 'warn', steps: [saved, { label: 'Payment', state: 'current', detail: 'Finish checkout' }, { label: 'Live', state: 'todo' }] };
  if (launch) {
    const verified = !!(launch.badgeVerifiedAt || launch.ownerApprovedAt || launch.planApprovedAt);
    // A product shared by someone who didn't make it has no badge step: Digivated reviews it instead.
    const shared = item.shared === true && !launch.planApprovedAt;
    const when = launch.scheduledAt ? formatDate(launch.scheduledAt) : '';
    const days = daysUntil(launch.scheduledAt, now);
    const steps = [
      saved,
      { label: launch.planApprovedAt ? 'Plan verified' : launch.ownerApprovedAt ? (shared ? 'Reviewed' : 'Owner approved') : shared ? 'In review' : 'Badge verified', state: verified || live ? 'done' : 'current', detail: verified ? formatDate(launch.badgeVerifiedAt || launch.ownerApprovedAt || launch.planApprovedAt) : live ? '' : shared ? 'Quick check by Digivated' : 'Action needed' },
      { label: launch.instant ? 'Publishing' : 'Launch day', state: live ? 'done' : verified ? 'current' : 'todo', detail: launch.instant ? 'Instant' : when ? `${when} at 9:00 AM Eastern${!live && days > 0 ? `, ${relativeDays(days)}` : ''}` : '' },
      { label: 'Live', state: live ? 'done' : 'todo', detail: live ? 'On Digivated' : '' },
    ];
    if (live) return { key: 'live', label: item.status === 'featured' ? 'Pro' : 'Live', tone: 'ok', steps };
    if (!verified && shared) return { key: 'review', label: 'In review', tone: 'info', steps };
    return verified ? { key: 'scheduled', label: launch.instant ? 'Publishing' : 'Scheduled', tone: 'info', steps } : { key: 'badge', label: 'Action needed', tone: 'warn', steps };
  }
  const steps = [{ ...saved, label: 'Submitted' }, { label: 'In review', state: live ? 'done' : 'current' }, { label: 'Live', state: live ? 'done' : 'todo' }];
  if (live) return { key: 'live', label: item.status === 'featured' ? 'Pro' : 'Live', tone: 'ok', steps };
  return { key: 'review', label: 'In review', tone: 'info', steps };
}

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  for (const child of children.flat()) if (child !== null && child !== undefined && child !== false) node.append(child);
  return node;
};

export function trackerElement(stage) {
  const list = el('ol', { className: 'fl-tracker' });
  list.setAttribute('aria-label', 'Launch progress');
  for (const step of stage.steps) {
    // Marks are icons now: a check when done, a soft pulse for the current step.
    const markNode = el('span', { className: 'fl-step-mark' });
    markNode.innerHTML = step.state === 'done' ? cardIconMarkup('check') : step.state === 'stopped' ? cardIconMarkup('close') : step.state === 'current' ? '<i></i>' : '';
    const item = el('li', { className: `fl-step is-${step.state}` },
      markNode,
      el('span', { className: 'fl-step-copy' }, el('strong', { textContent: step.label }), step.detail ? el('small', { textContent: step.detail }) : null));
    item.firstChild.setAttribute('aria-hidden', 'true');
    if (step.state === 'current') item.setAttribute('aria-current', 'step');
    item.append(el('span', { className: 'sr-only', textContent: { done: ' (done)', current: ' (current step)', todo: ' (not started)', stopped: ' (stopped)' }[step.state] }));
    list.append(item);
  }
  return list;
}

// The badge "next step" panel: copy, add to site, check.
export function badgeSteps(item, { onVerify } = {}) {
  const site = domain(item.url);
  const panel = el('div', { className: 'fl-next account-launch' });
  const status = el('p', { className: 'fl-status', role: 'status' });
  status.setAttribute('data-badge-status', '');
  status.setAttribute('aria-live', 'polite');
  const picker = badgePicker(item.id, { label: `Badge styles for ${item.name}` });
  const verify = el('button', { type: 'button', className: 'button primary fl-btn-primary', textContent: 'Check my website' });
  verify.setAttribute('data-verify-badge', item.id);
  verify.onclick = async () => {
    if (!onVerify) return;
    verify.disabled = true; verify.textContent = 'Checking your website…'; status.dataset.tone = ''; status.textContent = `Looking for your badge on ${site}. This can take up to 30 seconds.`;
    try { await onVerify(item, status); }
    catch (error) { status.dataset.tone = 'error'; status.textContent = error.message || 'Verification failed. Try again.'; }
    finally { verify.disabled = false; verify.textContent = 'Check my website'; }
  };
  const days = daysUntil(item.launch.scheduledAt);
  const heading = el('div', { className: 'fl-next-head' }, el('span', { className: 'fl-next-icon' }), el('h4', { textContent: `Next: add your badge to ${site}` }));
  heading.firstChild.innerHTML = cardIconMarkup('sparkle');
  const guide = el('ol', { className: 'fl-next-steps' },
    el('li', {}, el('b', { textContent: '1' }), el('span', {}, el('strong', { textContent: 'Copy the code' }), el('small', { textContent: 'Pick a style below.' }))),
    el('li', {}, el('b', { textContent: '2' }), el('span', {}, el('strong', { textContent: 'Paste and publish' }), el('small', { textContent: `In the footer of ${site}.` }))),
    el('li', {}, el('b', { textContent: '3' }), el('span', {}, el('strong', { textContent: 'Check your site' }), el('small', { textContent: 'Choose “Check my website”.' }))));
  panel.append(
    heading,
    el('p', { className: 'fl-next-lede', textContent: item.awaitingBadgeRestore ? 'Your listing is paused. Publish your badge and check your site to restore it.' : 'Check now or leave it to us. We check automatically every 5 minutes.' }),
    guide,
    picker,
    el('div', { className: 'fl-actions' }, verify),
    status,
    el('p', { className: 'fl-hint', textContent: item.awaitingBadgeRestore ? 'Your original listing, votes, and feedback are saved.' : item.launch.instant ? 'Your project goes live as soon as we verify your badge.' : days !== null && days > 0 ? `Add your badge before ${formatDate(item.launch.scheduledAt)}.` : 'We’ll publish as soon as we find your badge.' }),
    el('details', { className: 'fl-help' }, el('summary', { textContent: 'Badge not found? Common fixes' }),
      el('ul', {},
        el('li', { textContent: `Add it to the exact page you submitted (${item.url}), not a different page or subdomain.` }),
        el('li', { textContent: 'Make sure the change is published. Open your site in a private window to confirm the link is there.' }),
        el('li', { textContent: 'Paste the code exactly as copied. Don’t put it inside a comment, script, or hidden element.' }),
        el('li', { textContent: 'Using Cloudflare or bot protection? Allow the “Digivated project verifier” user agent so we can read your page.' }),
        el('li', { textContent: 'Built with React, Vite, Lovable or Bolt? Paste the badge into index.html, inside <body>. We can’t see links added by JavaScript.' }),
        el('li', { textContent: 'Still stuck? Use Report a bug or contact Digivated and include your project URL.' }))),
  );
  return panel;
}

// After the badge step: keep the embed code one click away (switch styles, re-add
// after a redesign, or add one to a paid launch). Cards render on first open.
export function badgeLater(item, stage) {
  if (!['scheduled', 'live', 'review'].includes(stage.key)) return null;
  if (item.shared) return null; // badges are for makers, not for products someone shared
  const copy = stage.key === 'scheduled' && !item.launch?.planApprovedAt
    ? 'Keep your badge on your site.'
    : stage.key === 'live' ? 'Your badge links to your listing. Change the style anytime.'
    : 'Add a link to your listing.';
  const body = el('div', { className: 'fl-badge-later-body' }, el('p', { className: 'fl-hint', textContent: copy }));
  const details = el('details', { className: 'fl-badge-later' }, el('summary', {}, el('span', { textContent: 'Your badge' }), el('small', { textContent: 'Get the embed code' })), body);
  details.setAttribute('data-badge-later', item.id);
  details.addEventListener('toggle', () => {
    if (!details.open) return;
    // Under a product on The Floor, the badge is that product's: its page and its live rank.
    const { slug = '', rank = '' } = details.closest('[data-listing]')?.dataset || {};
    const badge = slug + ' ' + rank;
    if (body.dataset.badge === badge) return;
    body.dataset.badge = badge;
    body.querySelector('[data-badge-picker]')?.remove();
    body.append(badgePicker(item.id, { label: `Badge styles for ${item.name}`, slug, rank: Number(rank) || null }));
  });
  return details;
}

export function nextStepCopy(stage, item) {
  if (stage.key === 'scheduled') {
    if (item.launch.instant) return 'Badge verified. We’re publishing your project.';
    const date = item.launch.scheduledAt;
    const hint = item.launch.planApprovedAt || item.launch.ownerApprovedAt || item.shared ? '' : ' Keep your badge on your site.';
    return `Goes live ${formatDate(date)} at 9:00 AM Eastern (${localLaunchTime(date)} your time).${hint}`;
  }
  if (stage.key === 'review') return item.shared ? 'Thanks for sharing it. We take a quick look at shared products before they go live, and we’ll let you know.' : 'Your submission is waiting for review. We’ll notify you when it’s published.';
  if (stage.key === 'rejected') return 'This project wasn’t selected. Review the feedback below. You can submit an improved version later.';
  if (stage.key === 'archived') return 'This project is archived and no longer listed.';
  return '';
}
