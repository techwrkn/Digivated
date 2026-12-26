import { createHmac, timingSafeEqual } from 'node:crypto';
import { redisClient } from './submissions.mjs';
import { suppressEmail } from './email-suppression.mjs';

// Resend signs webhooks with the Svix scheme. The endpoint is disabled until
// RESEND_WEBHOOK_SECRET is set in Vercel and the webhook is enabled in Resend
// for email.bounced and email.complained only. It fails closed on a missing
// secret, stale timestamp or bad signature.
const MAX_BODY = 64 * 1024;
const TOLERANCE_SECONDS = 5 * 60;

function validSignature(secret, id, timestamp, raw, header) {
  if (!secret || !id || !timestamp || !header) return false;
  const seconds = Number(timestamp);
  if (!Number.isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > TOLERANCE_SECONDS) return false;
  const key = secret.startsWith('whsec_')
    ? Buffer.from(secret.slice('whsec_'.length), 'base64')
    : Buffer.from(secret);
  if (!key.length) return false;
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${raw}`).digest('base64');
  return String(header).split(' ').some(part => {
    const signature = part.startsWith('v1,') ? part.slice(3) : '';
    return signature.length === expected.length
      && timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  });
}

async function rawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (typeof req.body === 'string') return req.body;
  if (req.body && typeof req.body === 'object') return null; // signature needs raw bytes
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('body too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const recipients = data => {
  const to = Array.isArray(data?.to) ? data.to : [data?.to];
  return to.filter(value => typeof value === 'string' && value.includes('@'));
};

export function makeResendWebhookHandler(deps = {}) {
  return async (req, res) => {
    const env = deps.env || process.env;
    const send = (status, data) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(data));
    };
    if (req.method !== 'POST') return send(405, { error: 'Method not allowed.' });
    if (!env.RESEND_WEBHOOK_SECRET || !env.SUBMISSIONS_REDIS_REST_TOKEN) {
      return send(503, { error: 'Email webhook is not configured.' });
    }
    let raw;
    try { raw = await rawBody(req); } catch { return send(400, { error: 'Invalid webhook.' }); }
    if (!raw || raw.length > MAX_BODY) return send(400, { error: 'Invalid webhook.' });
    const headers = req.headers || {};
    if (!validSignature(env.RESEND_WEBHOOK_SECRET, headers['svix-id'], headers['svix-timestamp'], raw, headers['svix-signature'])) {
      return send(401, { error: 'Invalid signature.' });
    }
    let event;
    try { event = JSON.parse(raw); } catch { return send(400, { error: 'Invalid webhook.' }); }

    const type = event?.type;
    const bounceType = String(event?.data?.bounce?.type || '').toLowerCase();
    const hardBounce = type === 'email.bounced' && ['permanent', 'hard'].includes(bounceType);
    const complaint = type === 'email.complained';
    // Soft and transient bounces never suppress anything, so signup codes and
    // password resets keep working for a temporarily unreachable mailbox.
    if (!hardBounce && !complaint) return send(200, { ok: true, suppressed: 0 });

    try {
      const redis = deps.redis || redisClient(env);
      let suppressed = 0;
      for (const email of recipients(event.data)) {
        if (await suppressEmail(redis, email, env.SUBMISSIONS_REDIS_REST_TOKEN, complaint ? 'complaint' : 'hard-bounce')) suppressed++;
      }
      console.info('Resend suppression recorded', { type, suppressed });
      return send(200, { ok: true, suppressed });
    } catch {
      return send(503, { error: 'Email webhook is temporarily unavailable.' });
    }
  };
}

export default makeResendWebhookHandler();
