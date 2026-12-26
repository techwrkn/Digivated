import { createHmac } from 'node:crypto';
import { emailSubscriberId, stopWeeklyEmail } from './weekly-subscriptions.mjs';

export const suppressionKey = (email, secret) =>
  'digivated:email:suppressed:' + createHmac('sha256', secret)
    .update(`email-suppression:${String(email).trim().toLowerCase()}`).digest('hex');

export async function isEmailSuppressed(redis, email, secret) {
  if (!redis || !email || !secret) return false;
  return Boolean(await redis(['GET', suppressionKey(email, secret)]));
}

export async function suppressEmail(redis, email, secret, reason) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized || !secret) return false;
  await redis(['SET', suppressionKey(normalized, secret), reason]);
  // Guest weekly subscriptions are keyed by the same mailbox hash. Account
  // subscriptions stay stored, but digest, reminder and activity checks all
  // consult the suppression key before sending.
  const emailId = emailSubscriberId(normalized, secret);
  await stopWeeklyEmail(redis, emailId, emailId);
  return true;
}
