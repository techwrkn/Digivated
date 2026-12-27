import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { connectSocial, readConnected } from '../server/creator-connect.mjs';
import { BLUESKY_APP, RETURN_TO, oneTapNow } from '../server/social-oauth.mjs';
import { ONE_TAP_WITH_KEY } from '../src/lib/profile-networks.mjs';

const account = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'ana@example.com' };
const profileKey = `digivated:creator:profile:${account.id}`;
const keys = Object.fromEntries(ONE_TAP_WITH_KEY.flatMap(network => [[`SOCIAL_${network.toUpperCase()}_ID`, network + '-id'], [`SOCIAL_${network.toUpperCase()}_SECRET`, network + '-secret']]));
const did = 'did:plc:abcdefghijklmnopqrstuvwx';

function room(answers, { env = keys } = {}) {
  const data = new Map([[profileKey, JSON.stringify({ name: 'Ana', bio: 'Hi' })]]), asked = [], expiries = [];
  const redis = async ([op, key, value, flag, seconds]) => {
    if (op === 'GET') return data.get(key) ?? null;
    if (op === 'DEL') return Number(data.delete(key));
    if (op === 'SET') { data.set(key, value); if (flag === 'EX') expiries.push(seconds); return 'OK'; }
    throw Error('Unexpected command ' + op);
  };
  const fetcher = async (url, options) => {
    const body = options.body?.startsWith?.('{') ? JSON.parse(options.body) : Object.fromEntries(new URLSearchParams(options.body || ''));
    asked.push({ url: String(url), headers: options.headers, body });
    const answer = answers(String(url), { ...options, form: body });
    return answer instanceof Response ? answer : Response.json(answer);
  };
  const send = (body, who = account) => connectSocial({ redis, account: who, body, authorization: 'Bearer test', env, fetcher });
  return { data, asked, expiries, redis, send, profile: () => JSON.parse(data.get(profileKey)) };
}
const parts = url => { const at = new URL(url); return { at: at.origin + at.pathname, ...Object.fromEntries(at.searchParams) }; };

const NAMES = {
  twitch: [{ data: [{ login: 'anadev' }] }, 'https://twitch.tv/anadev', '@anadev'],
  dribbble: [{ login: 'anadev' }, 'https://dribbble.com/anadev', '@anadev'],
  producthunt: [{ data: { viewer: { user: { username: 'anadev' } } } }, 'https://producthunt.com/@anadev', '@anadev'],
  youtube: [{ items: [{ id: 'UC' + 'a'.repeat(22), snippet: { customUrl: '@anadev', title: 'Ana' } }] }, 'https://youtube.com/@anadev', '@anadev'],
  tiktok: [{ data: { user: { username: 'ana.dev' } } }, 'https://tiktok.com/@ana.dev', '@ana.dev'],
  threads: [{ username: 'ana.dev' }, 'https://threads.net/@ana.dev', '@ana.dev'],
  instagram: [{ username: 'ana.dev' }, 'https://instagram.com/ana.dev', '@ana.dev'],
};

test('a network is one tap only once its app has both keys', () => {
  assert.deepEqual(oneTapNow({}), ['x', 'github', 'discord', 'bluesky']);
  assert.deepEqual(oneTapNow({ SOCIAL_TWITCH_ID: 'a' }), ['x', 'github', 'discord', 'bluesky']);
  assert.deepEqual(oneTapNow({ SOCIAL_TWITCH_ID: 'a', SOCIAL_TWITCH_SECRET: 'b' }), ['x', 'github', 'discord', 'bluesky', 'twitch']);
  assert.deepEqual(Object.keys(NAMES).sort(), [...ONE_TAP_WITH_KEY].sort());
});

for (const [network, [answer, url, name]] of Object.entries(NAMES)) test(`${network}: there, yes, back, and it is on the profile`, async () => {
  const here = room((at, options) => /token/.test(at) && options.form.grant_type ? { access_token: 'pass' } : answer);
  const start = await here.send({ network, back: 'creator' });
  assert.equal(start.body.start, true);
  const out = parts(start.body.url);
  assert.equal(out.client_id || out.client_key, network + '-id');
  assert.equal(out.redirect_uri, RETURN_TO);
  assert.equal(out.response_type, 'code');
  assert.match(out.state, new RegExp(`^${network}\\.creator\\.[\\w-]{43}$`));
  assert.ok(!start.body.url.includes('secret'));
  assert.deepEqual(here.expiries, [900]);

  const back = await here.send({ network, returned: true, grant: 'one-time', state: out.state });
  assert.equal(back.code, 200, JSON.stringify(back.body));
  assert.equal(back.body.name, name);
  assert.ok(here.profile().socialLinks.includes(url));
  assert.equal(here.profile().bio, 'Hi');
  assert.deepEqual(await readConnected(here.redis, account.id), { [network]: { url, name } });
  assert.equal(here.asked[0].body.client_secret, network + '-secret');
  assert.equal(here.asked[0].body.code, 'one-time');
  assert.equal(here.asked.at(-1).headers.Authorization, 'Bearer pass');
  // Nothing that could act as the person is kept.
  assert.ok(![...here.data.values()].join().includes('pass'));

  // The same way back works once.
  assert.equal((await here.send({ network, returned: true, grant: 'one-time', state: out.state })).code, 409);
});

test('a way back that did not start here, or belongs to someone else, links nothing', async () => {
  const here = room(() => ({ access_token: 'pass', data: [{ login: 'mallory' }] }));
  assert.equal((await here.send({ network: 'twitch', returned: true, grant: 'code', state: 'twitch.dashboard.guess' })).code, 409);
  const { body } = await here.send({ network: 'twitch' }), { state } = parts(body.url);
  assert.equal((await here.send({ network: 'twitch', returned: true, grant: 'code', state }, { ...account, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' })).code, 409);
  assert.equal((await here.send({ network: 'dribbble', returned: true, grant: 'code', state })).code, 409);
  assert.deepEqual(here.asked, []);
  assert.equal(here.profile().socialLinks, undefined);
});

test('without keys, or when a network answers oddly, the tile falls back to typing', async () => {
  assert.equal((await room(() => ({}), { env: {} }).send({ network: 'twitch' })).code, 400);
  assert.equal((await room(() => ({})).send({ network: 'linkedin' })).code, 400);
  for (const answer of [{ data: [{ login: '../admin' }] }, { data: [] }, new Response('no', { status: 500 })]) {
    const here = room(at => at.includes('oauth2/token') ? { access_token: 'pass' } : answer);
    const { state } = parts((await here.send({ network: 'twitch' })).body.url);
    const back = await here.send({ network: 'twitch', returned: true, grant: 'code', state });
    assert.ok([409, 503].includes(back.code));
    assert.match(back.body.error, /Twitch did not finish/);
    assert.equal(here.profile().socialLinks, undefined);
  }
  const noChannel = room(at => at.includes('/token') ? { access_token: 'pass' } : { items: [] });
  const { state } = parts((await noChannel.send({ network: 'youtube' })).body.url);
  assert.match((await noChannel.send({ network: 'youtube', returned: true, grant: 'code', state })).body.error, /no YouTube channel/);
});

/** Stands in for Bluesky, and is as strict as its rules: a signed request with the number it gave out. */
function bluesky({ sub = did, home = 'https://morel.us-east.host.bsky.network', servers = ['https://bsky.social'], handle = 'ana.bsky.social' } = {}) {
  let challenge = '', thumb = '';
  const proof = (at, headers) => {
    const [head, body, mark] = headers.DPoP.split('.'), read = part => JSON.parse(Buffer.from(part, 'base64url'));
    const { typ, alg, jwk } = read(head), claims = read(body);
    assert.deepEqual([typ, alg, claims.htm, claims.htu], ['dpop+jwt', 'ES256', 'POST', at]);
    assert.equal(jwk.d, undefined, 'the private key never leaves');
    assert.ok(verify('sha256', Buffer.from(head + '.' + body), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(mark, 'base64url')));
    if (thumb) assert.equal(thumb, jwk.x); thumb = jwk.x;
    return claims.nonce === 'n1' ? null : Response.json({ error: 'use_dpop_nonce' }, { status: 400, headers: { 'DPoP-Nonce': 'n1' } });
  };
  return (at, { headers, form }) => {
    if (at === 'https://bsky.social/oauth/par') {
      const again = proof(at, headers); if (again) return again;
      assert.deepEqual([form.client_id, form.redirect_uri, form.scope, form.response_type, form.code_challenge_method], [BLUESKY_APP, RETURN_TO, 'atproto', 'code', 'S256']);
      challenge = form.code_challenge;
      return Response.json({ request_uri: 'urn:ietf:params:oauth:request_uri:req-1', expires_in: 299 }, { status: 201 });
    }
    if (at === 'https://bsky.social/oauth/token') {
      const again = proof(at, headers); if (again) return again;
      assert.equal(createHash('sha256').update(form.code_verifier).digest('base64url'), challenge);
      return { access_token: 'pass', token_type: 'DPoP', scope: 'atproto', sub };
    }
    if (at === 'https://plc.directory/' + did) return { id: did, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: home }] };
    if (at === home + '/.well-known/oauth-protected-resource') return { authorization_servers: servers };
    if (at === 'https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=' + did) return { did, handle };
    throw Error('Unexpected address ' + at);
  };
}
async function blueskyVisit(options, issuer = 'https://bsky.social') {
  const here = room(bluesky(options), { env: {} });
  const { body } = await here.send({ network: 'bluesky' });
  assert.deepEqual(parts(body.url), { at: 'https://bsky.social/oauth/authorize', client_id: BLUESKY_APP, request_uri: 'urn:ietf:params:oauth:request_uri:req-1' });
  const { state } = JSON.parse(here.data.get(`digivated:creator:connect:${account.id}`));
  return { here, back: await here.send({ network: 'bluesky', returned: true, grant: 'code', state, issuer }) };
}

test('bluesky links with no keys at all', async () => {
  const { here, back } = await blueskyVisit();
  assert.equal(back.body.name, '@ana.bsky.social');
  assert.deepEqual(here.profile().socialLinks, ['https://bsky.app/profile/ana.bsky.social']);
});

test('bluesky: only its own sign-in may speak for an account', async () => {
  for (const [options, issuer] of [[{}, 'https://evil.example'], [{ servers: ['https://evil.example'] }], [{ home: 'https://evil.example' }], [{ home: 'http://127.0.0.1' }], [{ home: 'https://evilhost.bsky.network.example' }], [{ sub: 'did:web:evil.example' }], [{ handle: 'handle.invalid' }]]) {
    const { here, back } = await blueskyVisit(options, issuer);
    assert.notEqual(back.code, 200, JSON.stringify(options));
    assert.equal(here.profile().socialLinks, undefined);
  }
});

test('the public file Bluesky reads says the same as the code', () => {
  const file = JSON.parse(readFileSync(new URL('../public/oauth/bluesky.json', import.meta.url)));
  assert.equal(file.client_id, BLUESKY_APP);
  assert.deepEqual(file.redirect_uris, [RETURN_TO]);
  assert.equal(file.scope, 'atproto');
  assert.equal(file.dpop_bound_access_tokens, true);
});
