// Resend's free plan stops at 100 emails a day and 3,000 a month for the whole account, sign-in
// codes included. Optional emails (launch tips, the weekly roundup) step aside well before that
// and carry on another day, so there is always room for the ones people are waiting for.
const FREE_PLAN = { day: 60, month: 2500 };
const pausedKey = now => `digivated:email:optional-paused:${new Date(now).toISOString().slice(0, 10)}`;

/** Whether optional emails are done for this UTC day, which is also the day Resend counts by. */
export const optionalEmailsPaused = async (redis, now) => Boolean(await redis(['GET', pausedKey(now)]));

/** Reads the usage Resend reports with every answer, and pauses optional emails when it is time. */
export async function pauseNearFreePlanLimit(redis, response, now) {
  const used = name => Number(response?.headers?.get?.(name)) || 0;
  const day = used('x-resend-daily-quota'); // Only sent on the free plan, so a paid plan never pauses.
  if (!day || (day < FREE_PLAN.day && used('x-resend-monthly-quota') < FREE_PLAN.month)) return false;
  // The email itself has already been answered, so a failure here must not look like a failed send.
  await redis(['SET', pausedKey(now), '1', 'EX', 2 * 86400]).catch(() => null);
  return true;
}
