// One tap for networks we ask ourselves, without Supabase: go there, say yes, come back to /connect with a one-time code.
// We swap it for a short pass, read the public name once, and keep neither. Each needs its app's ID and secret in Vercel
// (docs/sign-in-options.md), except Bluesky, which knows an app by the public file at BLUESKY_APP.
import { createHash, createPrivateKey, generateKeyPairSync, randomBytes, randomUUID, sign, timingSafeEqual } from 'node:crypto';
import { ONE_TAP, ONE_TAP_WITH_KEY, networkName, socialLink } from '../src/lib/profile-networks.mjs';

export const RETURN_TO = 'https://digivated.com/connect';
export const BLUESKY_APP = 'https://digivated.com/oauth/bluesky.json';
const BLUESKY = 'https://bsky.social';
const pendingKey = id => `digivated:creator:connect:${id}`;
const PENDING_SECONDS = 900;
const random = () => randomBytes(32).toString('base64url');
const sha256 = text => createHash('sha256').update(text).digest('base64url');

/** An answer worth showing the person as it is. */
export class ConnectError extends Error {}

/** `read` gets a call that already carries the pass, and answers with the public name or { url, name }. */
const PROVIDERS = {
  twitch: {
    authorize: 'https://id.twitch.tv/oauth2/authorize', token: 'https://id.twitch.tv/oauth2/token', scope: '',
    read: async (get, app) => (await get('https://api.twitch.tv/helix/users', { headers: { 'Client-Id': app.id } })).data?.[0]?.login,
  },
  dribbble: {
    authorize: 'https://dribbble.com/oauth/authorize', token: 'https://dribbble.com/oauth/token', scope: 'public',
    read: async get => (await get('https://api.dribbble.com/v2/user')).login,
  },
  producthunt: {
    authorize: 'https://api.producthunt.com/v2/oauth/authorize', token: 'https://api.producthunt.com/v2/oauth/token', scope: 'public private',
    read: async get => (await get('https://api.producthunt.com/v2/api/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{viewer{user{username}}}' }) })).data?.viewer?.user?.username,
  },
  youtube: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', scope: 'https://www.googleapis.com/auth/youtube.readonly', pkce: true,
    // Someone signed in to several Google accounts picks the one with their channel.
    extra: { prompt: 'select_account' },
    read: async get => {
      const channel = (await get('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true')).items?.[0];
      if (!channel) throw new ConnectError('That Google account has no YouTube channel. Pick another one, or type your name.');
      if (channel.snippet?.customUrl) return channel.snippet.customUrl;
      return /^UC[\w-]{22}$/.test(channel.id) ? { url: `https://youtube.com/channel/${channel.id}`, name: String(channel.snippet?.title || 'YouTube').slice(0, 40) } : '';
    },
  },
  tiktok: {
    authorize: 'https://www.tiktok.com/v2/auth/authorize/', token: 'https://open.tiktokapis.com/v2/oauth/token/', scope: 'user.info.basic,user.info.profile', idName: 'client_key',
    read: async get => (await get('https://open.tiktokapis.com/v2/user/info/?fields=open_id,username')).data?.user?.username,
  },
  threads: {
    authorize: 'https://threads.com/oauth/authorize', token: 'https://graph.threads.com/oauth/access_token', scope: 'threads_basic',
    read: async get => (await get('https://graph.threads.com/v1.0/me?fields=username')).username,
  },
  instagram: {
    authorize: 'https://www.instagram.com/oauth/authorize', token: 'https://api.instagram.com/oauth/access_token', scope: 'instagram_business_basic',
    read: async get => (await get('https://graph.instagram.com/me?fields=username')).username,
  },
};

const appFor = (network, env) => {
  const name = `SOCIAL_${network.toUpperCase()}`, id = env[`${name}_ID`], secret = env[`${name}_SECRET`];
  return id && secret ? { id, secret } : null;
};
/** Whether this file, not Supabase, asks the network. */
export const asksItself = network => network === 'bluesky' || Object.hasOwn(PROVIDERS, network);
/** The networks that link in one tap right now. The rest take a typed name. */
export const oneTapNow = env => [...ONE_TAP, ...ONE_TAP_WITH_KEY.filter(network => appFor(network, env))];

async function call(fetcher, url, options = {}) {
  const response = await fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(8000), ...options, headers: { Accept: 'application/json', ...options.headers } });
  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, body, nonce: response.headers.get('dpop-nonce') };
}
async function must(fetcher, url, options) {
  const { ok, body } = await call(fetcher, url, options);
  if (!ok) throw Error('The network refused');
  return body;
}

/* ---------- Bluesky: every request is signed with a key made for this one visit ---------- */
function signed(key, url, nonce) {
  const { kty, crv, x, y } = key;
  const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const text = part({ typ: 'dpop+jwt', alg: 'ES256', jwk: { kty, crv, x, y } }) + '.' + part({ jti: randomUUID(), htm: 'POST', htu: url, iat: Math.floor(Date.now() / 1000), ...(nonce ? { nonce } : {}) });
  return text + '.' + sign('sha256', Buffer.from(text), { key: createPrivateKey({ key, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }).toString('base64url');
}
async function blueskyPost(fetcher, key, path, fields) {
  const url = BLUESKY + path;
  const send = nonce => call(fetcher, url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', DPoP: signed(key, url, nonce) }, body: new URLSearchParams({ client_id: BLUESKY_APP, ...fields }).toString() });
  let answer = await send();
  // The first try is always sent back with a number to include.
  if (!answer.ok && answer.body.error === 'use_dpop_nonce' && answer.nonce) answer = await send(answer.nonce);
  if (!answer.ok) throw Error('Bluesky refused');
  return answer.body;
}
/** The handle behind an account ID, once we know Bluesky's own sign-in speaks for that account. */
async function blueskyName(fetcher, did) {
  if (!/^did:plc:[a-z2-7]{24}$/.test(did)) return '';
  const record = await must(fetcher, `https://plc.directory/${did}`);
  const home = new URL((record.service || []).find(item => /#atproto_pds$/.test(item?.id))?.serviceEndpoint);
  if (record.id !== did || home.protocol !== 'https:' || home.port || !(home.hostname === 'bsky.social' || home.hostname.endsWith('.host.bsky.network'))) return '';
  const { authorization_servers: servers } = await must(fetcher, `${home.origin}/.well-known/oauth-protected-resource`);
  if (!Array.isArray(servers) || !servers.includes(BLUESKY)) return '';
  const { handle } = await must(fetcher, `https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${did}`);
  return handle === 'handle.invalid' ? '' : handle;
}

/** The address that opens the network, with what we need for the way back kept for 15 minutes under this account. */
export async function startOAuth({ redis, account, network, back, env, fetcher }) {
  // The state brings the network and the page to return to back with it. The random part is what is checked.
  const state = [network, back === 'creator' ? 'creator' : 'dashboard', random()].join('.'), verifier = random();
  const pkce = { code_challenge: sha256(verifier), code_challenge_method: 'S256' };
  const keep = extra => redis(['SET', pendingKey(account.id), JSON.stringify({ network, state, verifier, ...extra }), 'EX', PENDING_SECONDS]);
  if (network === 'bluesky') {
    const key = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
    const { request_uri: request } = await blueskyPost(fetcher, key, '/oauth/par', { response_type: 'code', redirect_uri: RETURN_TO, scope: 'atproto', state, ...pkce });
    if (!request) throw Error('Bluesky refused');
    await keep({ key });
    return `${BLUESKY}/oauth/authorize?${new URLSearchParams({ client_id: BLUESKY_APP, request_uri: request })}`;
  }
  const provider = PROVIDERS[network], app = appFor(network, env);
  if (!app) return '';
  await keep();
  return `${provider.authorize}?${new URLSearchParams({ [provider.idName || 'client_id']: app.id, redirect_uri: RETURN_TO, response_type: 'code', scope: provider.scope, state, ...(provider.pkce ? pkce : {}), ...provider.extra })}`;
}

/** Back with a code: the public link and name, or null when the network did not give one we can use. */
export async function finishOAuth({ redis, account, network, grant, state, issuer, env, fetcher }) {
  const raw = await redis(['GET', pendingKey(account.id)]);
  if (raw) await redis(['DEL', pendingKey(account.id)]);
  const kept = raw ? JSON.parse(raw) : {}, given = Buffer.from(String(state || '')), wanted = Buffer.from(String(kept.state || ''));
  // Only the account that set out can come back, once, with what it left with.
  if (!grant || typeof grant !== 'string' || grant.length > 4096 || !wanted.length || kept.network !== network || given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;
  let found;
  if (network === 'bluesky') {
    if (issuer !== BLUESKY) return null;
    const pass = await blueskyPost(fetcher, kept.key, '/oauth/token', { grant_type: 'authorization_code', code: grant, redirect_uri: RETURN_TO, code_verifier: kept.verifier });
    if (!String(pass.scope || '').split(' ').includes('atproto')) return null;
    found = await blueskyName(fetcher, String(pass.sub || ''));
  } else {
    const provider = PROVIDERS[network], app = appFor(network, env);
    if (!app) return null;
    const answer = await must(fetcher, provider.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ [provider.idName || 'client_id']: app.id, client_secret: app.secret, code: grant, grant_type: 'authorization_code', redirect_uri: RETURN_TO, ...(provider.pkce ? { code_verifier: kept.verifier } : {}) }).toString() });
    const pass = answer.access_token || answer.data?.[0]?.access_token;
    if (!pass) return null;
    found = await provider.read((url, options = {}) => must(fetcher, url, { ...options, headers: { Authorization: `Bearer ${pass}`, ...options.headers } }), app);
  }
  if (found?.url) return found;
  const name = String(found || '').replace(/^@/, '');
  const url = /^[\w.-]{1,100}$/.test(name) ? socialLink(network, name) : '';
  return url ? { url, name: '@' + name } : null;
}

export const didNotFinish = network => `${networkName(network)} did not finish. Try once more, or type your name.`;
