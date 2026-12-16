import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOGO_MAX_BYTES, logoImage, storeLogo } from '../server/v2-logo.mjs';

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(12)]);
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);
const data = (type, bytes) => `data:image/${type};base64,` + bytes.toString('base64');

test('logo uploads accept only real PNG, JPEG and WebP files under the size limit', () => {
  assert.deepEqual([logoImage(data('png', png)).ext, logoImage(data('jpeg', jpeg)).ext, logoImage(data('webp', webp)).ext], ['png', 'jpg', 'webp']);
  assert.throws(() => logoImage(undefined), /Add your logo/);
  assert.throws(() => logoImage('https://example.com/logo.png'), /Add your logo/);
  assert.throws(() => logoImage(data('svg+xml', Buffer.from('<svg/>'))), /Add your logo/);
  assert.throws(() => logoImage(data('png', jpeg)), /valid image/);
  assert.throws(() => logoImage(data('png', Buffer.from('<script>alert(1)</script>'))), /valid image/);
  const big = Buffer.concat([png, Buffer.alloc(LOGO_MAX_BYTES)]);
  assert.throws(() => logoImage(data('png', big)), error => error.status === 413);
});

test('stored logos get a random public name and upload failures are reported', async () => {
  const calls = [];
  const db = ok => ({ storage: { from: bucket => ({
    upload: async (path, bytes, options) => { calls.push({ bucket, path, options }); return { error: ok ? null : { statusCode: '500' } }; },
    getPublicUrl: path => ({ data: { publicUrl: 'https://x.supabase.co/storage/v1/object/public/' + bucket + '/' + path } }),
  }) } });
  const url = await storeLogo(db(true), logoImage(data('webp', webp)));
  assert.match(url, /^https:\/\/x\.supabase\.co\/storage\/v1\/object\/public\/wall-logos\/[0-9a-f-]{36}\.webp$/);
  assert.equal(calls[0].options.contentType, 'image/webp');
  assert.equal(calls[0].options.upsert, false);
  await assert.rejects(storeLogo(db(false), logoImage(data('png', png))), error => error.status === 503);
});
