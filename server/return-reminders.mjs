import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { DEFAULT_REPLY_TO, renderEmail, resendTags } from './email-layout.mjs';
import { isEmailSuppressed } from './email-suppression.mjs';
import { redisClient } from './submissions.mjs';

const DELAY = 14 * 86_400_000;
const PENDING = 'digivated:reminder:pending';
const preferenceKey = id => `digivated:reminder:preference:${id}`;
const accountId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const authorized = (actual, expected) => typeof actual === 'string' && Buffer.byteLength(actual) === Buffer.byteLength(expected)
  && timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
const sign = (id, consent, secret) => createHmac('sha256', secret).update(`return-reminder:${id}:${consent}`).digest('hex');

function mailer(env) {
  return env.SIGNUP_RESEND_API_KEY && env.SIGNUP_EMAIL_FROM
    ? { key: env.SIGNUP_RESEND_API_KEY, from: env.SIGNUP_EMAIL_FROM }
    : { key: env.RESEND_API_KEY, from: env.WEEKLY_EMAIL_FROM || env.ACCOUNT_EMAIL_FROM };
}

export function remindersAvailable(env) {
  const { key, from } = mailer(env);
  return Boolean(key && from && env.CRON_SECRET && env.WEEKLY_EMAIL_POSTAL_ADDRESS
    && env.SUBMISSIONS_REDIS_REST_TOKEN);
}

const OPT_IN = `
if redis.call('EXISTS',KEYS[1]) == 1 then return 0 end
redis.call('SET',KEYS[1],ARGV[1])
redis.call('ZADD',KEYS[2],ARGV[2],ARGV[3])
return 1`;

const STOP = `
local raw = redis.call('GET',KEYS[1])
if not raw then return 0 end
if ARGV[2] ~= '' and raw ~= ARGV[2] then return 0 end
redis.call('DEL',KEYS[1])
redis.call('ZREM',KEYS[2],ARGV[1])
return 1`;

// A delivery attempt consumes the opt-in. Concurrent runs and uncertain
// provider responses must not send the same reminder twice.
const CLAIM = `
local score = redis.call('ZSCORE',KEYS[2],ARGV[1])
if not score or tonumber(score) > tonumber(ARGV[3]) then return 0 end
if redis.call('GET',KEYS[1]) ~= ARGV[2] then return 0 end
redis.call('DEL',KEYS[1])
redis.call('ZREM',KEYS[2],ARGV[1])
return 1`;

export const readReminder = (redis, id) => redis(['GET', preferenceKey(id)]);
export const clearReminder = (redis, id, expected = '') => redis(['EVAL', STOP, 2, preferenceKey(id), PENDING, id, expected]);

export async function enableReminder(redis, account, now = Date.now()) {
  const record = JSON.stringify({ consent: randomUUID(), email: account.email, consentedAt: new Date(now).toISOString() });
  await redis(['EVAL', OPT_IN, 2, preferenceKey(account.id), PENDING, record, now + DELAY, account.id]);
}

const ACTIVITY = `
local raw = redis.call('GET',KEYS[1])
if not raw then return 0 end
if cjson.decode(raw).email ~= ARGV[2] then
  redis.call('DEL',KEYS[1])
  redis.call('ZREM',KEYS[2],ARGV[1])
  return 0
end
return redis.call('ZADD',KEYS[2],'XX','GT',ARGV[3],ARGV[1])`;

export function noteReminderActivity(redis, account, now = Date.now()) {
  // A visit never subscribes anyone. Changing your email cancels the old consent.
  return redis(['EVAL', ACTIVITY, 2, preferenceKey(account.id), PENDING, account.id, account.email, now + DELAY]);
}

export function validReminderUnsubscribe(params, secret) {
  const id = params.get('id'), consent = params.get('consent');
  if (!accountId.test(id || '') || !accountId.test(consent || '')) return false;
  return authorized(params.get('signature'), sign(id, consent, secret));
}

export async function unsubscribeReminder(redis, params) {
  const id = params.get('id');
  const raw = await readReminder(redis, id);
  if (raw && JSON.parse(raw).consent === params.get('consent')) await clearReminder(redis, id, raw);
}

export function makeReturnReminderHandler(deps = {}) {
  return async (req, res) => {
    const env = deps.env || process.env;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const send = (status, data) => { res.statusCode = status; res.end(JSON.stringify(data)); };
    if (req.method !== 'GET' || !env.CRON_SECRET || !authorized(req.headers.authorization, `Bearer ${env.CRON_SECRET}`)) return send(401, { error: 'Unauthorized.' });
    if (!remindersAvailable(env)) return send(200, { sent: 0, reason: 'not configured' });
    try {
      const redis = deps.redis || redisClient(env);
      const now = (deps.now || Date.now)();
      const ids = await redis(['ZRANGEBYSCORE', PENDING, 0, now, 'LIMIT', 0, 5]);
      if (!ids.length) return send(200, { sent: 0, failed: 0 });
      const { key, from } = mailer(env);
      let sent = 0, failed = 0;
      for (const id of ids) {
        try {
          const raw = await readReminder(redis, id);
          if (!raw) continue;
          const { email, consent } = JSON.parse(raw);
          if (await isEmailSuppressed(redis, email, env.SUBMISSIONS_REDIS_REST_TOKEN)) {
            await clearReminder(redis, id, raw); continue;
          }
          if (!await redis(['EVAL', CLAIM, 2, preferenceKey(id), PENDING, id, raw, now])) continue;
          const unsubscribe = `https://digivated.com/api/return-emails?action=reminder-unsubscribe&id=${id}&consent=${consent}&signature=${sign(id, consent, env.SUBMISSIONS_REDIS_REST_TOKEN)}`;
          const message = renderEmail({
            label: 'DIGIVATED / COMMUNITY',
            title: 'See what makers are building',
            preheader: 'Find something new from independent makers.',
            paragraphs: ['It’s been a little while. If you’re curious what indie makers have been building, come take a look.'],
            cta: { label: 'See The Floor', href: 'https://digivated.com/' },
            footer: ['You asked for a reminder after time away from Digivated.', env.WEEKLY_EMAIL_POSTAL_ADDRESS, { label: 'Unsubscribe from reminders', href: unsubscribe }],
          });
          const response = await (deps.fetcher || fetch)('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `return-reminder-${consent}` },
            body: JSON.stringify({
              from, to: [email], subject: 'See what’s new on Digivated', reply_to: DEFAULT_REPLY_TO, tags: resendTags('reminder'), ...message,
              headers: { 'List-Unsubscribe': `<${unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
            }),
            signal: AbortSignal.timeout(8000), redirect: 'error',
          });
          if (!response.ok) throw new Error('Email provider rejected the reminder.');
          sent++;
        } catch { failed++; }
      }
      return send(failed ? 502 : 200, { sent, failed });
    } catch {
      return send(503, { error: 'Return reminders are temporarily unavailable.' });
    }
  };
}
