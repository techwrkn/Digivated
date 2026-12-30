import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { countRegisteredMakers, registeredMakerCount } from '../server/registered-makers.mjs';
import { TECHWRK_ID } from '../server/techwrk.mjs';

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const maker = (n, extra = {}) => ({
  id: id(n),
  email: `maker${n}@realproduct.com`,
  email_confirmed_at: '2026-12-01T00:00:00Z',
  ...extra,
});

test('counts confirmed accounts once, signup only included', () => {
  const users = [
    maker(1), // active listing owner
    maker(2), // queued only
    maker(3), // paused only
    maker(4), // archived only
    maker(5), // signed up, never launched
    maker(5), // duplicate id
    maker(6, { email: 'MAKER1@realproduct.com' }), // duplicate email
    maker(7, { email_confirmed_at: null }), // unconfirmed
    maker(8, { is_anonymous: true }),
    maker(9, { deleted_at: '2026-12-02T00:00:00Z' }),
    maker(10, { banned_until: '2999-01-01T00:00:00Z' }),
  ];
  assert.equal(countRegisteredMakers(users), 5);
});

test('excludes internal, test and sample accounts', () => {
  const users = [
    maker(1),
    maker(2, { id: TECHWRK_ID }),
    maker(3, { email: 'digivatedbiz@gmail.com' }),
    maker(4, { email: 'someone@digivated.com' }),
    maker(5, { email: 'test@example.com' }),
    maker(6, { email: 'qa@realproduct.com' }),
    maker(7, { app_metadata: { sample_data: true } }),
  ];
  assert.equal(countRegisteredMakers(users), 1);
});

test('pages through every account and caches the aggregate', async () => {
  let calls = 0;
  const db = { auth: { admin: { listUsers: async ({ page, perPage }) => {
    calls++;
    const start = (page - 1) * perPage;
    const users = Array.from({ length: Math.max(0, Math.min(perPage, 1501 - start)) }, (_, i) => maker(start + i + 1));
    return { data: { users }, error: null };
  } } } };
  assert.equal(await registeredMakerCount(db, 1000), 1501);
  assert.equal(calls, 2);
  assert.equal(await registeredMakerCount(db, 2000), 1501);
  assert.equal(calls, 2);
});

test('homepage strip says Trusted by with a dynamic floor', async () => {
  const [index, wall] = await Promise.all([
    readFile(new URL('../src/pages/index.astro', import.meta.url), 'utf8'),
    readFile(new URL('../src/scripts/v2-wall.js', import.meta.url), 'utf8'),
  ]);
  assert.match(index, /Trusted by /);
  assert.doesNotMatch(index, /Join <\/span><strong>/);
  assert.match(wall, /Math\.floor\(total \/ 10\) \* 10/);
  assert.match(wall, /stats\.registered_makers/);
});
