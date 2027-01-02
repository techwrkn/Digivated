import { createHmac, timingSafeEqual } from 'node:crypto';
import { redisClient } from './submissions.mjs';
import { suppressEmail } from './email-suppression.mjs';

// Resend signs webhooks with the Svix scheme. The endpoint is disabled until
// RESEND_WEBHOOK_SECRET is set in Vercel and the webhook is enabled in Resend
// for email.bounced, email.complained and email.received. It fails closed on a missing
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

// Inbound mail to the two hello addresses is forwarded to Langston's Outlook
// with reply_to set to the original sender, so replies go straight to them.
// The webhook carries metadata only; body and attachments are fetched from
// the Receiving API, which needs a full-access key (RESEND_INBOUND_API_KEY,
// falling back to RESEND_API_KEY). Forwarding is idempotent per received
// email id in Redis, plus a Resend idempotency key on the send itself.
const FORWARD_TO = 'techwrk@outlook.com';
const FORWARD_FROM = {
  'hello@digivated.com': 'Digivated <hello@digivated.com>',
  'hello@indiepvp.com': 'IndiePvP <hello@indiepvp.com>',
};
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

const addressOf = value => {
  const match = String(value || '').match(/<([^<>\s]+@[^<>\s]+)>/) || String(value || '').match(/([^\s<>]+@[^\s<>]+)/);
  return match ? match[1].toLowerCase().replace(/[.,;]+$/, '') : '';
};
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,
  char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

async function resendJson(fetcher, key, path, init = {}) {
  const response = await fetcher(`https://api.resend.com${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`Resend ${path} ${response.status}`);
  return response.json();
}

async function forwardReceived(env, redis, fetcher, data) {
  const emailId = String(data?.email_id || data?.id || '');
  const deliveredTo = [...recipients(data), ...recipients({ to: data?.received_for })]
    .map(addressOf).find(address => FORWARD_FROM[address]);
  if (!emailId || !deliveredTo) return { forwarded: 0, skipped: 'not-hello' };
  const sender = addressOf(data?.from);
  // Loop protection: never forward our own outbound, the destination mailbox,
  // or anything already forwarded once.
  if (!sender || sender === FORWARD_TO || FORWARD_FROM[sender]) return { forwarded: 0, skipped: 'loop' };

  const key = env.RESEND_INBOUND_API_KEY || env.RESEND_API_KEY;
  if (!key) throw new Error('Inbound forwarding is not configured.');

  const claimKey = `digivated:resend:forward:${emailId}`;
  const claimed = await redis(['SET', claimKey, 'pending', 'NX', 'EX', '86400']);
  if (!claimed) return { forwarded: 0, skipped: 'duplicate' };
  try {
    const email = await resendJson(fetcher, key, `/emails/receiving/${encodeURIComponent(emailId)}`);
    const headers = email?.headers || {};
    const headerValue = name => {
      const entry = Object.entries(headers).find(([k]) => k.toLowerCase() === name);
      return entry ? String(entry[1] || '') : '';
    };
    if (headerValue('x-digivated-forwarded-from') || /auto-(replied|generated)/i.test(headerValue('auto-submitted'))) {
      await redis(['SET', claimKey, 'skipped', 'EX', '2592000']);
      return { forwarded: 0, skipped: 'loop' };
    }
    const from = addressOf(email?.from) || sender;
    const subject = String(email?.subject || data?.subject || '(no subject)').slice(0, 300);
    const note = `Forwarded from ${deliveredTo}. Original sender: ${email?.from || data?.from || sender}. Reply goes to the sender.`;
    const attachments = [];
    let total = 0;
    if (Array.isArray(email?.attachments) && email.attachments.length) {
      const list = await resendJson(fetcher, key,
        `/emails/receiving/${encodeURIComponent(emailId)}/attachments?limit=100`);
      for (const item of list?.data || []) {
        if (!item?.download_url || total + Number(item.size || 0) > MAX_ATTACHMENT_BYTES) continue;
        const file = await fetcher(item.download_url, { signal: AbortSignal.timeout(15000) });
        if (!file.ok) continue;
        const bytes = Buffer.from(await file.arrayBuffer());
        total += bytes.length;
        if (total > MAX_ATTACHMENT_BYTES) break;
        attachments.push({
          filename: String(item.filename || 'attachment').slice(0, 200),
          content: bytes.toString('base64'),
          ...(item.content_type ? { content_type: item.content_type } : {}),
          ...(item.content_id ? { content_id: item.content_id } : {}),
        });
      }
    }
    const messageId = String(email?.message_id || data?.message_id || '');
    await resendJson(fetcher, key, '/emails', {
      method: 'POST',
      headers: { 'Idempotency-Key': `inbound-forward-${emailId}` },
      body: JSON.stringify({
        from: FORWARD_FROM[deliveredTo],
        to: [FORWARD_TO],
        reply_to: from,
        subject,
        text: `${note}\n\n${email?.text || '(no plain text body)'}`,
        html: `<p style="color:#646b78;font:13px/1.5 sans-serif">${escapeHtml(note)}</p>${email?.html || `<pre>${escapeHtml(email?.text || '')}</pre>`}`,
        headers: {
          'X-Digivated-Forwarded-From': deliveredTo,
          ...(messageId ? { 'In-Reply-To': messageId, References: messageId } : {}),
        },
        tags: [{ name: 'flow', value: 'inbound-forward' }],
        ...(attachments.length ? { attachments } : {}),
      }),
    });
    await redis(['SET', claimKey, 'sent', 'EX', '2592000']);
    return { forwarded: 1, attachments: attachments.length };
  } catch (error) {
    // Release the claim so the provider retry can try again.
    try { await redis(['DEL', claimKey]); } catch { /* claim expires on its own */ }
    throw error;
  }
}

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
    if (type === 'email.received') {
      try {
        const redis = deps.redis || redisClient(env);
        const result = await forwardReceived(env, redis, deps.fetcher || fetch, event.data);
        console.info('Resend inbound forward', result);
        return send(200, { ok: true, ...result });
      } catch {
        return send(503, { error: 'Email webhook is temporarily unavailable.' });
      }
    }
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
