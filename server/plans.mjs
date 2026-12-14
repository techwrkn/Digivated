// Which upload plan an account has. Free by default. A Stripe purchase made
// while signed in upgrades the account that bought it: Starter (3 projects) or
// Pro (unlimited). The sale is recorded by a signed Stripe webhook (see
// stripe-billing.mjs) and is bound to that account, so one purchase cannot
// upgrade anyone else.
import { stripePlanFor } from './stripe-billing.mjs';
import { planOf, planRank } from '../src/lib/plans.mjs';

const FRESH_MS = 5 * 60 * 1000;
const KEEP_SECONDS = 7 * 24 * 60 * 60;
export const accountPlanKey = id => `digivated:account-plan:${id}`;

// Returns { plan, checkFailed }. Uses a 5 minute cache; the webhook refreshes it
// the moment a purchase, refund or dispute lands. If storage can't be reached,
// falls back to the last known plan (kept 7 days), else free.
export async function resolvePlan({ account, redis, fresh = false, requireCurrent = false, env = process.env }) {
  // This is an owner-configured complimentary entitlement, not a Stripe purchase.
  // Match only the immutable account ID from verified authentication. Never cache
  // the grant as a paid plan, so removing the setting revokes it immediately.
  const complimentaryId = env.DIGIVATED_COMPLIMENTARY_PRO_ACCOUNT_ID;
  if (typeof complimentaryId === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(complimentaryId) &&
      account.id === complimentaryId) return { plan: 'member', checkFailed: false };
  // A future publication needs current entitlement. Storage errors must leave
  // the job pending for retry, never grant access from a stale cache.
  if (requireCurrent) return { plan: await stripePlanFor(redis, account.id), checkFailed: false };
  let cached = null;
  try { cached = JSON.parse(await redis(['GET', accountPlanKey(account.id)]) || 'null'); } catch { cached = null; }
  if (!fresh && cached?.plan && Date.now() - Number(cached.checkedAt) < FRESH_MS) return { plan: planOf(cached.plan).id, checkFailed: false };
  try {
    const plan = await stripePlanFor(redis, account.id);
    await redis(['SET', accountPlanKey(account.id), JSON.stringify({ plan, checkedAt: Date.now() }), 'EX', KEEP_SECONDS]);
    return { plan, checkFailed: false };
  } catch {
    return { plan: cached?.plan ? planOf(cached.plan).id : 'free', checkFailed: !cached?.plan };
  }
}

export const higherPlan = (a, b) => planRank(a) >= planRank(b) ? planOf(a).id : planOf(b).id;

// Projects this account has on the site now: waiting or live.
export async function plansUsage(redis, accountKey, accountId) {
  const ids = await redis(['ZRANGE', accountKey, 0, -1]);
  if (!Array.isArray(ids) || !ids.length) return 0;
  const rows = await redis(['MGET', ...ids.map(id => `digivated:submission:${id}`)]);
  return rows.reduce((count, raw) => {
    try {
      const row = JSON.parse(raw);
      const owned = !row.accountId || row.accountId === accountId;
      return owned && ['pending', 'approved', 'featured'].includes(row.status) ? count + 1 : count;
    } catch { return count; }
  }, 0);
}
