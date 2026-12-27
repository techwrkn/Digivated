import test from 'node:test';
import assert from 'node:assert/strict';
import { linkFromIdentity } from '../server/creator-connect.mjs';
import { makeCreatorProfileHandler } from '../server/creator-profile.mjs';
import { ONE_TAP, SOCIALS, dropSocial, prefixOf, putSocial, readSocials, socialLink, socialName } from '../src/lib/profile-networks.mjs';
import { brands } from '../src/lib/social-brands.mjs';

const ana = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const env = { COMMUNITY_SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co', COMMUNITY_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' };
const now = () => new Date().toISOString();
const profileKey = `digivated:creator:profile:${ana}`, connectedKey = `digivated:creator:connected:${ana}`;
const github = { provider: 'github', identity_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', created_at: now(), identity_data: { user_name: 'ana-dev', email: 'other@example.com', email_verified: true } };
const email = { provider: 'email', identity_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', created_at: '2026-01-01T00:00:00Z', identity_data: { email: 'ana@example.com' } };

function setup({ profile, connected, identities = [email], userId = ana } = {}) {
  const data = new Map(), calls = [];
  if (profile) data.set(profileKey, JSON.stringify(profile));
  if (connected) data.set(connectedKey, JSON.stringify(connected));
  const redis = async ([op, key, value]) => {
    if (op === 'GET') return data.get(key) ?? null;
    if (op === 'SET') { data.set(key, value); return 'OK'; }
    if (op === 'MGET' || op === 'ZREVRANGE' || op === 'SMEMBERS') return [];
    if (op === 'SCARD' || op === 'SISMEMBER' || op === 'ZADD') return 0;
    throw Error('Unexpected command ' + op);
  };
  const fetcher = async (url, options = {}) => { calls.push([options.method || 'GET', new URL(url).pathname]); return Response.json({ id: userId, identities }); };
  const handler = makeCreatorProfileHandler({ redis, env, fetcher, verifyAccount: async () => ({ id: ana, email: 'ana@example.com' }) });
  const send = async (method, query, body) => {
    const res = { headers: {}, setHeader() {}, end(text) { this.body = text; } };
    await handler({ method, url: '/api/creator-profile' + query, body, headers: { authorization: 'Bearer test', origin: 'https://digivated.com', 'content-type': 'application/json' } }, res);
    return { status: res.statusCode, json: JSON.parse(res.body) };
  };
  return { send, calls, saved: () => JSON.parse(data.get(profileKey) || 'null'), proof: () => JSON.parse(data.get(connectedKey) || 'null') };
}

test('every network takes a name or an address, and nothing else', () => {
  for (const network of SOCIALS) {
    assert.ok(brands[network], network);
    if (network === 'discord') continue;
    const link = socialLink(network, '@ada');
    assert.match(link, /^https:\/\//, network);
    assert.equal(socialLink(network, link + '?utm_source=x#top'), link, network);
    if (network !== 'linkedin') assert.equal(socialLink(network, prefixOf(network) + 'ada'), link, network);
    assert.ok(socialName(link).endsWith('ada'), network);
    for (const bad of ['', 'two words', 'javascript:alert(1)', 'https://evil.example/ada', `https://${brands[network].hosts[0]}.evil.example/ada`, `https://user:pass@${brands[network].hosts[0]}/ada`]) assert.equal(socialLink(network, bad), '', `${network}: ${bad}`);
  }
  assert.equal(socialLink('discord', 'discord.gg/makers'), 'https://discord.gg/makers');
  assert.equal(socialLink('discord', '@ada'), '');
  assert.equal(socialLink('linkedin', 'linkedin.com/in/ada'), 'https://www.linkedin.com/in/ada');
  assert.equal(socialLink('linkedin', 'uk.linkedin.com/in/ada-l/'), 'https://uk.linkedin.com/in/ada-l/');
});

test('setting one network leaves every other link in place', () => {
  const before = { social: 'https://threads.net/@ana', github: '', linkedin: '', socialLinks: ['https://instagram.com/ana'] };
  const withX = putSocial(before, 'x', 'https://x.com/ana');
  assert.deepEqual(withX, { social: 'https://x.com/ana', github: '', linkedin: '', socialLinks: ['https://threads.net/@ana', 'https://instagram.com/ana'] });
  assert.deepEqual(putSocial(withX, 'instagram', 'https://instagram.com/new').socialLinks, ['https://threads.net/@ana', 'https://instagram.com/new']);
  assert.equal(putSocial(withX, 'x').social, '');
  // A main link that is not a network cannot move into the network links, so X joins those instead.
  assert.deepEqual(putSocial({ social: 'https://ana.example/' }, 'x', 'https://x.com/ana'), { social: 'https://ana.example/', github: '', linkedin: '', socialLinks: ['https://x.com/ana'] });
});

test('older profiles keep second accounts and other sites, and any of them can be removed', () => {
  const profile = { social: 'https://ana.substack.com/', github: 'https://github.com/ana', socialLinks: ['https://x.com/ana', 'https://x.com/studio'] };
  const { byNetwork, extra } = readSocials(profile);
  assert.deepEqual(byNetwork, { github: 'https://github.com/ana', x: 'https://x.com/ana' });
  assert.deepEqual(extra, ['https://ana.substack.com/', 'https://x.com/studio']);
  assert.deepEqual(dropSocial(profile, 'https://ana.substack.com/').social, '');
  assert.deepEqual(dropSocial(profile, 'https://x.com/studio').socialLinks, ['https://x.com/ana']);
});

test('the public link comes from what the network said, never from odd names', () => {
  assert.deepEqual(ONE_TAP, ['x', 'github', 'discord', 'bluesky']);
  assert.deepEqual(linkFromIdentity('x', { identity_data: { preferred_username: 'ana_b' } }), { url: 'https://x.com/ana_b', name: '@ana_b' });
  assert.deepEqual(linkFromIdentity('discord', { identity_data: { provider_id: '123456789012345678', name: 'ana#0' } }), { url: 'https://discord.com/users/123456789012345678', name: 'ana' });
  for (const name of ['', '../admin', 'a b', 'x'.repeat(60)]) { assert.equal(linkFromIdentity('x', { identity_data: { user_name: name } }), null); assert.equal(linkFromIdentity('github', { identity_data: { user_name: name } }), null); }
  assert.equal(linkFromIdentity('discord', { identity_data: { provider_id: 'abc' } }), null);
});

test('the first tap sends someone to the network; coming back puts the link on the profile', async () => {
  const first = setup({ profile: { name: 'Ana', bio: 'Hi', socialLinks: [] } });
  assert.deepEqual((await first.send('POST', '?action=connect', { network: 'github' })).json, { start: true });
  assert.equal(first.saved().github, undefined);

  const back = setup({ profile: { name: 'Ana', bio: 'Hi', socialLinks: ['https://instagram.com/ana'] }, identities: [email, github] });
  const { status, json } = await back.send('POST', '?action=connect', { network: 'github', returned: true });
  assert.equal(status, 200);
  assert.equal(json.name, '@ana-dev');
  assert.equal(json.profile.github, 'https://github.com/ana-dev');
  assert.equal(back.saved().bio, 'Hi');
  assert.deepEqual(back.saved().socialLinks, ['https://instagram.com/ana']);
  // The identity was only needed to prove the link, so it never becomes a second way to sign in.
  assert.deepEqual(back.calls.at(-1), ['DELETE', '/auth/v1/user/identities/' + github.identity_id]);
});

test('a sign-in someone already uses is never removed', async () => {
  const own = { ...github, identity_data: { ...github.identity_data, email: 'Ana@example.com' } };
  for (const [identities, body] of [[[email, own], { returned: true }], [[github], { returned: true }], [[email, github], {}], [[email, { ...github, created_at: '2026-01-01T00:00:00Z' }], { returned: true }]]) {
    const room = setup({ profile: { name: 'Ana' }, identities });
    assert.equal((await room.send('POST', '?action=connect', { network: 'github', ...body })).status, 200);
    assert.ok(!room.calls.some(([method]) => method === 'DELETE'));
  }
});

test('nothing is linked without proof for this very account', async () => {
  const other = setup({ profile: { name: 'Ana' }, identities: [github], userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' });
  assert.equal((await other.send('POST', '?action=connect', { network: 'github', returned: true })).status, 401);
  const none = setup({ profile: { name: 'Ana' } });
  assert.equal((await none.send('POST', '?action=connect', { network: 'github', returned: true })).status, 409);
  assert.equal((await none.send('POST', '?action=connect', { network: 'instagram' })).status, 400);
  assert.equal(none.proof(), null);
});

test('before a first save the link waits, then a new profile starts with it', async () => {
  const room = setup({ identities: [email, github] });
  const { json } = await room.send('POST', '?action=connect', { network: 'github', returned: true });
  assert.equal(json.profile, null);
  assert.equal(room.saved(), null);
  const mine = await room.send('GET', '');
  assert.deepEqual(mine.json.connected, { github: { url: 'https://github.com/ana-dev', name: '@ana-dev' } });
});

test('the tick shows only while the profile shows the proven link, and removing it forgets the proof', async () => {
  const connected = { github: { url: 'https://github.com/ana-dev', name: '@ana-dev', at: now() } };
  const room = setup({ profile: { name: 'Ana', github: 'https://github.com/ana-dev', public: true }, connected });
  assert.deepEqual((await room.send('GET', '?id=' + ana)).json.profile.connected, { github: { url: 'https://github.com/ana-dev', name: '@ana-dev' } });
  await room.send('POST', '?action=social', { network: 'github', value: 'someone' });
  assert.equal((await room.send('GET', '?id=' + ana)).json.profile.connected, undefined);
  await room.send('POST', '?action=social', { network: 'github', value: 'ana-dev' });
  await room.send('POST', '?action=social', { remove: 'https://github.com/ana-dev' });
  assert.equal(room.saved().github, '');
  assert.deepEqual(room.proof(), {});
});

test('a typed name saves itself; a wrong one changes nothing', async () => {
  const room = setup({ profile: { name: 'Ana', social: 'https://x.com/ana' } });
  assert.deepEqual((await room.send('POST', '?action=social', { network: 'youtube', value: '@anab' })).json.profile.socialLinks, ['https://youtube.com/@anab']);
  const bad = await room.send('POST', '?action=social', { network: 'youtube', value: 'https://evil.example/a' });
  assert.equal(bad.status, 400);
  assert.match(bad.json.error, /YouTube/);
  assert.equal(room.saved().social, 'https://x.com/ana');
});
