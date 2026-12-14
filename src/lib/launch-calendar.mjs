const DAY = 86_400_000;
// Owner exceptions are recorded separately from a badge actually found on a site.
export const freeLaunchApproved = record => record?.launch?.kind === 'free' && !!(record.launch.badgeVerifiedAt || record.launch.ownerApprovedAt || record.launch.planApprovedAt);
const easternDate = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric' });
const easternHour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' });

function easternLaunchTime(utcDay) {
  // At 14:00 UTC the local hour is either 09:00 or 10:00.
  const candidate = utcDay + 14 * 3_600_000;
  return candidate - (Number(easternHour.format(candidate)) - 9) * 3_600_000;
}

export function nextFreeLaunch(now = Date.now()) {
  const parts = Object.fromEntries(easternDate.formatToParts(now).map(({ type, value }) => [type, Number(value)]));
  const today = Date.UTC(parts.year, parts.month - 1, parts.day);
  const first = easternLaunchTime(today);
  return new Date(first > now ? first : easternLaunchTime(today + DAY)).toISOString();
}

// Keep a short list for older clients. The calendar accepts any future day.
export const FREE_LAUNCH_CHOICES = 8;
export function freeLaunchOptions(now = Date.now(), count = FREE_LAUNCH_CHOICES) {
  const first = Date.parse(nextFreeLaunch(now).slice(0, 10));
  return Array.from({ length: count }, (_, index) =>
    new Date(easternLaunchTime(first + index * DAY)).toISOString());
}

export function freeLaunchAtDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return null;
  const day = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const check = new Date(day);
  if (check.toISOString().slice(0, 10) !== value) return null;
  return new Date(easternLaunchTime(day)).toISOString();
}
export const freeLaunchDateInput = time => new Date(time).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

export const skippedNovemberBatch = Date.UTC(2026, 10, 30);
export const novemberBatchTime = easternLaunchTime(Date.UTC(2026, 10, 23));

export function freeLaunchTime(record) {
  const date = Date.parse(record.launch?.scheduledAt);
  if (!Number.isFinite(date) || record.launch?.kind !== 'free' || record.launch.instant) return date;
  if (date === skippedNovemberBatch) {
    const saved = Date.parse(record.date);
    // The previous booking rule put the Nov 16–22 cohort a week too late.
    if (saved >= Date.UTC(2026, 10, 16) && saved < Date.UTC(2026, 10, 23)) return novemberBatchTime;
  }
  // Midnight UTC was a legacy calendar-date marker, never the intended publish time.
  return date % DAY === 0 && new Date(date).getUTCDay() === 1 ? easternLaunchTime(date) : date;
}

export function freeLaunchSchedule(record) {
  const time = freeLaunchTime(record);
  return Number.isFinite(time) ? { scheduledAt: new Date(time).toISOString(), scheduledTimestamp: time } : {};
}

export const freeLaunchDay = value => new Date(value).toLocaleDateString('en-US', {
  weekday: 'short', month: 'short', day: 'numeric', timeZone: 'America/New_York',
});
export function launchTimestamp(project) {
  // Only legacy records without publication metadata fall back to submission.
  return Date.parse(project.publishedAt || project.date);
}
// A launch week still starts Monday 00:00 UTC (that is where launches are dated), but the
// board only hands over to the next week at Monday 9 AM Eastern, when the free launch
// goes live. Until then the week that is ending stays current, so lists never empty out
// on Sunday evening (7 PM Eastern).
function launchWeekMonday(now) {
  const date = new Date(now);
  let monday = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - ((date.getUTCDay() + 6) % 7) * DAY;
  if (easternLaunchTime(monday) > now) monday -= 7 * DAY;
  return monday;
}
export function launchBounds(batch, now = Date.now()) {
  const monday = launchWeekMonday(now);
  const start = monday - (batch === 'previous' ? 7 * DAY : 0);
  // The current week stays open until the hand-over, so launches published in the hold window count.
  return { start, end: batch === 'previous' ? monday : easternLaunchTime(monday + 7 * DAY) };
}
export function inLaunchBatch(project, batch, now = Date.now()) {
  if (!['current','previous'].includes(batch)) return true;
  const launched = launchTimestamp(project);
  const {start,end} = launchBounds(batch,now);
  return Number.isFinite(launched) && launched >= start && launched < end && launched <= now;
}
export function readRankingPeriod(value,batch) {
  return ['daily','weekly','monthly','all'].includes(value) ? value : batch === 'current' ? 'weekly' : batch === 'previous' ? 'all' : 'daily';
}
export function launchBatchLabel(batch,now=Date.now()) {
  const {start}=launchBounds(batch,now);
  const format=value=>new Date(value).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
  return `${batch==='previous'?'Last week’s':'This week’s'} launches · ${format(start)} – ${format(start+6*DAY)} (UTC)`;
}


export function rankingPeriodStarts(now) {
  const date = new Date(now);
  const day = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return [day, launchBounds('current', now).start, Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)];
}

// Fair start ends 24 hours after Monday’s Eastern launch. Until then,
// this week's launches show in an hourly-shuffled order
// with upvote counts hidden, so an early burst can't lock in the top spots.
export function fairStart(now = Date.now()) {
  const { start } = launchBounds('current', now);
  const launch = easternLaunchTime(start);
  const endsAt = launch + DAY;
  return { active: now >= launch && now < endsAt, endsAt };
}
// Same order for everyone within an hour; it rotates every hour.
export function fairOrder(id, now = Date.now()) {
  let hash = 2166136261;
  for (const ch of `${Math.floor(now / 3_600_000)}:${id}`) { hash ^= ch.codePointAt(0); hash = Math.imul(hash, 16777619) >>> 0; }
  return hash;
}
