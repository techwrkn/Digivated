// Total registered makers for the homepage avatar strip.
//
// A registered maker is a confirmed Digivated account. Counting accounts,
// not listings, includes makers whose only listing is queued, paused or
// archived and makers who signed up without launching yet. Guest profiles
// made for external launches have no account, so they never count. Internal,
// test and app-reviewer sample accounts are excluded, and accounts are
// deduplicated by id and by email.
import { TECHWRK_ID } from './techwrk.mjs';

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const INTERNAL_EMAILS = new Set([
  'techwrk@outlook.com',
  'digivatedbiz@gmail.com',
]);
const TEST_LOCAL = /^(test|testing|qa|demo|sample|example)([._+-].*)?$/i;
const TEST_DOMAIN = /^(example\.(com|org|net)|test\..*|.*\.test|mailinator\.com)$/i;

function isInternalOrTest(user, email) {
  if (user.id === TECHWRK_ID) return true;
  if (user.app_metadata?.sample_data === true) return true;
  if (!email) return false;
  if (INTERNAL_EMAILS.has(email)) return true;
  const [local, domain] = email.split('@');
  if (domain === 'digivated.com') return true;
  if (local.startsWith('langston')) return true;
  return TEST_LOCAL.test(local) || TEST_DOMAIN.test(domain || '');
}

export function countRegisteredMakers(users, now = Date.now()) {
  const ids = new Set();
  const emails = new Set();
  let count = 0;
  for (const user of users || []) {
    if (!user || !UUID.test(user.id || '')) continue;
    if (user.is_anonymous || user.deleted_at) continue;
    if (user.banned_until && Date.parse(user.banned_until) > now) continue;
    if (!user.email_confirmed_at && !user.phone_confirmed_at) continue;
    const email = String(user.email || '').trim().toLowerCase();
    if (isInternalOrTest(user, email)) continue;
    if (ids.has(user.id) || (email && emails.has(email))) continue;
    ids.add(user.id);
    if (email) emails.add(email);
    count++;
  }
  return count;
}

let cached = { at: 0, count: null };

// Aggregate only. The account list itself never leaves the server.
export async function registeredMakerCount(db, now = Date.now()) {
  if (cached.count !== null && now - cached.at < 10 * 60 * 1000) return cached.count;
  const users = [];
  for (let page = 1; page <= 100; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error || !Array.isArray(data?.users)) throw new Error('Registered maker count unavailable.');
    users.push(...data.users);
    if (data.users.length < 1000) break;
  }
  cached = { at: now, count: countRegisteredMakers(users, now) };
  return cached.count;
}
