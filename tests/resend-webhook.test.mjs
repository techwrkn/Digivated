import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { makeResendWebhookHandler } from '../server/resend-webhook.mjs';
import { deliverEmail, sendEmail } from '../server/email-layout.mjs';

const secret = 'whsec_' + Buffer.from('test-signing-key').toString('base64');
const env = { RESEND_WEBHOOK_SECRET: secret, SUBMISSIONS_REDIS_REST_TOKEN: 'redis-secret' };

function request(event, signed = true) {
  const raw = JSON.stringify(event);
  const id = 'msg_1';
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', Buffer.from('test-signing-key'))
    .update(`${id}.${timestamp}.${raw}`).digest('base64');
  return {
    method: 'POST',
    body: raw,
    headers: signed
      ? { 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': `v1,${signature}` }
      : {},
  };
}
const response = () => ({
  headers: {},
  setHeader(name, value) { this.headers[name] = value; },
  end(body) { this.body = JSON.parse(body); },
});

test('Resend webhook fails closed without secret or signature', async () => {
  const event = { type: 'email.complained', data: { to: ['maker@example.com'] } };
  let res = response();
  await makeResendWebhookHandler({ env: {}, redis: async () => 1 })(request(event), res);
  assert.equal(res.statusCode, 503);
  res = response();
  await makeResendWebhookHandler({ env, redis: async () => 1 })(request(event, false), res);
  assert.equal(res.statusCode, 401);
});

test('hard bounce and complaint suppress, soft bounce does not', async () => {
  const commands = [];
  const redis = async command => { commands.push(command); return 1; };
  const handler = makeResendWebhookHandler({ env, redis });

  let res = response();
  await handler(request({ type: 'email.bounced', data: { to: ['maker@example.com'], bounce: { type: 'Transient' } } }), res);
  assert.deepEqual(res.body, { ok: true, suppressed: 0 });
  assert.equal(commands.length, 0);

  res = response();
  await handler(request({ type: 'email.bounced', data: { to: ['maker@example.com'], bounce: { type: 'Permanent' } } }), res);
  assert.deepEqual(res.body, { ok: true, suppressed: 1 });
  assert.match(commands[0][1], /^digivated:email:suppressed:/);
  assert.equal(commands[0][2], 'hard-bounce');
  assert.doesNotMatch(JSON.stringify(commands), /maker@example\.com/);

  commands.length = 0;
  res = response();
  await handler(request({ type: 'email.complained', data: { to: ['maker@example.com'] } }), res);
  assert.deepEqual(res.body, { ok: true, suppressed: 1 });
  assert.equal(commands[0][2], 'complaint');
});

test('fallback retry is auth only and keeps idempotency, reply to and tags', async () => {
  const calls = [];
  const mailEnv = {
    RESEND_API_KEY: 'primary', ACCOUNT_EMAIL_FROM: 'Digivated <updates@example.com>',
    SIGNUP_RESEND_API_KEY: 'fallback', SIGNUP_EMAIL_FROM: 'Digivated <accounts@example.com>',
  };
  const message = { to: 'maker@example.com', subject: 'Hi', html: '<p>Hi</p>', text: 'Hi', idempotencyKey: 'same-key', flow: 'floor' };
  assert.equal(await sendEmail(mailEnv, async (_url, init) => {
    calls.push(init);
    return { ok: calls.length > 1, status: calls.length > 1 ? 200 : 403 };
  }, message), true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].headers['Idempotency-Key'], 'same-key');
  assert.equal(calls[1].headers['Idempotency-Key'], 'same-key');
  assert.equal(JSON.parse(calls[1].body).reply_to, 'techwrk@outlook.com');
  assert.deepEqual(JSON.parse(calls[1].body).tags, [{ name: 'flow', value: 'floor' }]);

  calls.length = 0;
  assert.equal(await sendEmail(mailEnv, async (_url, init) => {
    calls.push(init);
    return { ok: false, status: 422 };
  }, message), false);
  assert.equal(calls.length, 1);
});

test('only an address the provider can never accept counts as refused', async () => {
  const env = { RESEND_API_KEY: 'key', ACCOUNT_EMAIL_FROM: 'Digivated <accounts@digivated.com>' };
  const message = { to: 'maker@example.com', subject: 'Hi', html: '<p>Hi</p>', text: 'Hi' };
  const answer = (status, body) => deliverEmail(env, async () => new Response(JSON.stringify(body), { status }), message);
  assert.equal(await answer(200, { id: '1' }), 'sent');
  assert.equal(await answer(422, { name: 'validation_error', message: 'Invalid `to` field. Please use our testing email address instead of domains like `example.com`.' }), 'refused');
  assert.equal(await answer(422, { name: 'validation_error', message: 'Invalid `from` field.' }), 'failed');
  assert.equal(await answer(429, { name: 'rate_limit_exceeded', message: 'Too many requests' }), 'failed');
  assert.equal(await answer(500, {}), 'failed');
});
