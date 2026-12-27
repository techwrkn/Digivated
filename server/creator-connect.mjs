// Links a social account to a creator profile. The person signs in at the network, and the network, not the person,
// tells us the public name. X, GitHub and Discord go through Supabase identity linking, the others through
// social-oauth.mjs. It never becomes a way to log in.
import { memberConfig } from './member-community.mjs';
import { ConnectError, asksItself, didNotFinish, finishOAuth, oneTapNow, startOAuth } from './social-oauth.mjs';
import { MAX_LINKS, ONE_TAP, ONE_TAP_WITH_KEY, SOCIALS, dropSocial, networkName, putSocial, socialLink } from '../src/lib/profile-networks.mjs';

const profileKey = id => `digivated:creator:profile:${id}`;
export const connectedKey = id => `digivated:creator:connected:${id}`;
const FRESH_MS = 15 * 60_000;
const parse = value => { try { return JSON.parse(value) || {}; } catch { return {}; } };

/** The public link and name in what a network told Supabase about someone, or null. */
export function linkFromIdentity(network, identity) {
  const data = identity?.identity_data || {};
  if (network === 'discord') {
    const id = String(data.provider_id || data.sub || identity?.id || '');
    const name = String(data.full_name || data.name || '').replace(/#0$/, '').trim().slice(0, 40);
    return /^\d{15,22}$/.test(id) ? { url: `https://discord.com/users/${id}`, name: name || 'Discord' } : null;
  }
  const name = String(data.user_name || data.preferred_username || '').trim();
  const url = (network === 'x' ? /^\w{1,15}$/ : /^[a-z\d][a-z\d-]{0,38}$/i).test(name) ? socialLink(network, name) : '';
  return url ? { url, name: '@' + name } : null;
}

/** Links proven by signing in there. Kept beside the profile, so saving the profile never loses them. */
export async function readConnected(redis, id) {
  const saved = parse(await redis(['GET', connectedKey(id)]).catch(() => null));
  return Object.fromEntries([...ONE_TAP, ...ONE_TAP_WITH_KEY].filter(network => saved[network]?.url).map(network => [network, { url: String(saved[network].url), name: String(saved[network].name || '') }]));
}

/** The proven links a public profile still shows. Changing a link by hand takes its tick away. */
export const shownConnected = (connected, profile) => {
  const shown = new Set([profile?.social, profile?.github, ...(Array.isArray(profile?.socialLinks) ? profile.socialLinks : [])]);
  return Object.fromEntries(Object.entries(connected).filter(([, item]) => shown.has(item.url)));
};

/** Adds proven links to a profile that is being made for the first time. */
export const withConnected = (profile, connected) => Object.entries(connected).reduce((all, [network, item]) => ({ ...all, ...putSocial(all, network, item.url) }), profile);

async function writeLinks(redis, id, change) {
  const before = parse(await redis(['GET', profileKey(id)]));
  // Before a first save there is no profile to change. The form shows the link and saves it with the rest.
  if (!before.name) return { profile: null };
  const fields = change(before);
  if (fields.socialLinks.length > MAX_LINKS) return { error: 'Your profile is full. Remove a link before adding another.' };
  await redis(['SET', profileKey(id), JSON.stringify({ ...before, ...fields, updatedAt: new Date().toISOString() })]);
  return { profile: fields };
}

async function forget(redis, id, keep) {
  const saved = parse(await redis(['GET', connectedKey(id)]));
  const next = Object.fromEntries(Object.entries(saved).filter(([network, item]) => keep(network, item)));
  if (Object.keys(next).length !== Object.keys(saved).length) await redis(['SET', connectedKey(id), JSON.stringify(next)]);
}

/** POST ?action=social { network, value } puts a typed name or address on the profile. { remove: url } takes one link off. */
export async function setSocial({ redis, account, body }) {
  if (typeof body?.remove === 'string') {
    const href = body.remove.slice(0, 300);
    await forget(redis, account.id, (network, item) => item.url !== href);
    const done = await writeLinks(redis, account.id, before => dropSocial(before, href));
    return { code: 200, body: { ...done, connected: await readConnected(redis, account.id) } };
  }
  const network = String(body?.network || '');
  if (!SOCIALS.includes(network)) return { code: 400, body: { error: 'Choose a network.' } };
  const url = socialLink(network, body?.value);
  if (!url) return { code: 400, body: { error: `That doesn’t look like a ${networkName(network)} name or link.` } };
  const done = await writeLinks(redis, account.id, before => putSocial(before, network, url));
  return done.error ? { code: 400, body: done } : { code: 200, body: { ...done, url, connected: await readConnected(redis, account.id) } };
}

/**
 * POST ?action=connect { network, back, returned, grant, state, issuer }
 * Answers with the link once it is proven, or { start: true } when the person still has to go there: to `url`, or
 * through Supabase when there is none. `returned` is set by /connect, right after they came back.
 */
export async function connectSocial({ redis, account, body, authorization, env, fetcher }) {
  const network = String(body?.network || '');
  if (!oneTapNow(env).includes(network)) return { code: 400, body: { error: 'Choose a network.' } };
  if (asksItself(network)) {
    const ask = { redis, account, network, env, fetcher };
    try {
      if (!body?.returned) return { code: 200, body: { start: true, url: await startOAuth({ ...ask, back: body?.back }) } };
      const link = await finishOAuth({ ...ask, grant: body.grant, state: body.state, issuer: body.issuer });
      return link ? await saveProven(redis, account, network, link) : { code: 409, body: { error: didNotFinish(network) } };
    } catch (error) {
      return { code: error instanceof ConnectError ? 409 : 503, body: { error: error instanceof ConnectError ? error.message : didNotFinish(network) } };
    }
  }
  const name = networkName(network), cfg = memberConfig(env);
  if (!cfg) return { code: 503, body: { error: 'Linking is resting for a moment. Type your name instead.' } };
  const headers = { apikey: cfg.key, Authorization: authorization };
  const response = await fetcher(`${cfg.url}/auth/v1/user`, { headers, redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (!response.ok) return { code: 503, body: { error: `${name} could not be reached. Try again in a moment.` } };
  const user = await response.json();
  if (user.id !== account.id) return { code: 401, body: { error: 'Sign in again to link your account.' } };
  const identities = Array.isArray(user.identities) ? user.identities : [];
  const identity = identities.filter(item => item?.provider === network).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
  if (!identity) return body?.returned ? { code: 409, body: { error: didNotFinish(network) } } : { code: 200, body: { start: true } };
  const link = linkFromIdentity(network, identity);

  // An identity added only to prove this link is taken off again, so linking never changes how someone signs in.
  // One with the account's own verified address stays: Supabase would match that sign-in to this account anyway.
  const own = identity.identity_data?.email_verified === true && String(identity.identity_data.email || '').toLowerCase() === account.email;
  const justAdded = Date.now() - Date.parse(identity.created_at) < FRESH_MS;
  if (body?.returned && justAdded && !own && identities.length > 1 && identity.identity_id) {
    await fetcher(`${cfg.url}/auth/v1/user/identities/${encodeURIComponent(identity.identity_id)}`, { method: 'DELETE', headers, redirect: 'error', signal: AbortSignal.timeout(8000) }).catch(() => {});
  }
  if (!link) return { code: 409, body: { error: `${name} did not share your public name. Type it instead.` } };
  return saveProven(redis, account, network, link);
}

async function saveProven(redis, account, network, link) {
  const done = await writeLinks(redis, account.id, before => putSocial(before, network, link.url));
  if (done.error) return { code: 400, body: done };
  const saved = parse(await redis(['GET', connectedKey(account.id)]));
  await redis(['SET', connectedKey(account.id), JSON.stringify({ ...saved, [network]: { ...link, at: new Date().toISOString() } })]);
  return { code: 200, body: { ...done, url: link.url, name: link.name, connected: await readConnected(redis, account.id) } };
}
