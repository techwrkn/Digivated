import { readPrice } from '../src/lib/listing-price.mjs';
import { createClient } from '@supabase/supabase-js';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { verifiedAccount } from './project-account.mjs';
import { jsonBody } from './admin-auth.mjs';

export const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const CATEGORIES = ['ai','developer-tools','productivity','design','marketing','business','other'];

export class V2Error extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

let client;
// The Floor lives in the same Supabase project as Digivated accounts and the
// community, in its own tables. A dedicated pair of variables still wins when
// set, so the Floor can be moved to a separate project without a code change.
export function v2dbConfig(env = process.env) {
  const dedicated = env.DIGIVATED_V2_SUPABASE_URL || env.DIGIVATED_V2_SUPABASE_SECRET_KEY;
  const url = String((dedicated ? env.DIGIVATED_V2_SUPABASE_URL : env.COMMUNITY_SUPABASE_URL) || '').replace(/\/+$/, '');
  const key = dedicated ? env.DIGIVATED_V2_SUPABASE_SECRET_KEY : env.COMMUNITY_SUPABASE_SECRET_KEY;
  let endpoint;
  try { endpoint = new URL(url); } catch { /* Configuration can be absent on a visual preview. */ }
  if (!endpoint || endpoint.protocol !== 'https:' || !endpoint.hostname.endsWith('.supabase.co') || endpoint.origin !== url || !key) return null;
  return { url, key };
}

export function v2db(env = process.env) {
  const config = v2dbConfig(env);
  if (!config) throw new V2Error(503, 'The Floor database is being connected.');
  const { url, key } = config;
  if (env !== process.env) return makeClient(url, key);
  return client ??= makeClient(url, key);
}

function makeClient(url, key) {
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function rows(query) {
  const result = await query;
  if (result.error) {
    if (result.error.code === 'P0001') throw new V2Error(409, result.error.message);
    if (result.error.code === '23505') throw new V2Error(409, 'That listing name or review already exists.');
    console.error('Digivated v2 DB operation failed', result.error.code);
    throw new V2Error(503, 'The Floor is temporarily unavailable.');
  }
  return result.data;
}

export function action(db, operation, actor, input = {}) {
  return rows(db.rpc('digivated_v2_action', { operation, actor, input }));
}

// A maker who launched without an account gets an automatic guest profile, and their
// imported Floor listings belong to it. Once they sign in with the launch email and the
// guest profile forwards to their account, hand those listings (and any Founding Maker
// status) to the account. Safe to repeat: it moves nothing the second time.
export async function moveGuestListings(db, guestId, accountId) {
  if (!UUID.test(guestId || '') || !UUID.test(accountId || '') || guestId === accountId) return 0;
  const guest = await rows(db.from('digivated_v2_users').select('is_founding_maker').eq('id', guestId).maybeSingle());
  if (!guest) return 0;
  await rows(db.from('digivated_v2_users').upsert({ id: accountId }, { onConflict: 'id', ignoreDuplicates: true }));
  if (guest.is_founding_maker) await rows(db.from('digivated_v2_users').update({ is_founding_maker: true }).eq('id', accountId));
  const moved = await rows(db.from('listings').update({ user_id: accountId }).eq('user_id', guestId).select('id'));
  return moved.length;
}

export function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function account(req, optional = false) {
  if (optional && !req.headers.authorization) return null;
  const user = await verifiedAccount(req, process.env);
  if (!user) throw new V2Error(401, 'Sign in to Digivated to continue.');
  return user;
}

export function urlField(value, { optional = false, https = false } = {}) {
  if (!value && optional) return null;
  try {
    const url = new URL(value);
    if (String(value).length <= 1024 && (https ? url.protocol === 'https:' : ['https:', 'http:'].includes(url.protocol))
      && !url.username && !url.password && !url.port && url.hostname.includes('.')) return url.href;
  } catch { /* Show a form error for invalid URLs. */ }
  throw new V2Error(400, https ? 'Enter a public HTTPS URL.' : 'Enter a valid website URL.');
}

export function listingFields(body) {
  const name = String(body.name || '').trim();
  const slug = String(body.slug || name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')).trim();
  const tagline = String(body.tagline || '').trim();
  const description = String(body.description || '').trim();
  if (!name || name.length > 70 || !SLUG.test(slug) || slug.length > 80 || !tagline || tagline.length > 130 || description.length > 4000) {
    throw new V2Error(400, 'Check the listing name, slug, tagline and description lengths.');
  }
  return {
    name, slug, tagline, description, url: urlField(body.url),
    logo: urlField(body.logo, { optional: true, https: true }),
    category: CATEGORIES.includes(body.category) ? body.category : 'other',
  };
}

/** The price columns a maker sent, or nothing when the request does not mention a price. */
export function priceChanges(body) {
  if (body.pricing === undefined) return null;
  const { price, error } = readPrice(body);
  if (error) throw new V2Error(400, error);
  return price;
}

// A visitor is identified by their network range, not the exact address, so hopping between
// addresses on one network (or rotating a VPN exit within it) does not make a new visitor:
// IPv4 by its /24 and IPv6 by its /64, together with the browser.
export function networkPrefix(address) {
  let ip = String(address || '').trim().toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mapped) ip = mapped[1];
  const kind = isIP(ip);
  if (kind === 4) return ip.split('.').slice(0, 3).join('.') + '.0/24';
  if (kind !== 6) return null;
  const [head, tail = ''] = ip.split('::');
  const first = head ? head.split(':') : [];
  const last = tail ? tail.split(':') : [];
  const groups = [...first, ...Array(Math.max(0, 8 - first.length - last.length)).fill('0'), ...last];
  return groups.slice(0, 4).map(group => group.padStart(4, '0')).join(':') + '::/64';
}

export function visitorHash(req) {
  const salt = process.env.REFERRAL_HASH_SALT;
  const ip = process.env.VERCEL === '1' ? req.headers['x-real-ip'] : req.socket?.remoteAddress;
  const agent = req.headers['user-agent'];
  const range = typeof ip === 'string' ? networkPrefix(ip.slice(0, 64)) : null;
  if (!salt || salt.length < 24 || !range || typeof agent !== 'string' || !agent) return null;
  return createHmac('sha256', salt).update(JSON.stringify([range, agent.slice(0, 512)])).digest('hex');
}

export function requestOrigin(req) {
  const configured = process.env.DIGIVATED_V2_ORIGIN;
  if (configured) return new URL(configured).origin;
  const preview = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
  if (process.env.VERCEL_ENV === 'preview' && /^[a-z0-9-]+\.vercel\.app$/i.test(preview || '')) return 'https://' + preview;
  if (process.env.VERCEL_ENV === 'production') return 'https://digivated.com';
  return new URL(req.url, 'http://localhost:3000').origin;
}

export async function inputBody(req, max = 16000) {
  const origin = req.headers.origin;
  const deployment = process.env.VERCEL_ENV === 'preview' ? process.env.VERCEL_URL : null;
  if (req.headers['sec-fetch-site'] === 'cross-site' ||
    (origin !== requestOrigin(req) && (!deployment || origin !== 'https://' + deployment))) {
    throw new V2Error(403, 'Open Digivated to continue.');
  }
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new V2Error(415, 'Send JSON.');
  return jsonBody(req, max);
}

export function endpoint(method, run) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const send = (status, payload) => { res.statusCode = status; res.end(JSON.stringify(payload)); };
    try {
      if (!method.split(' ').includes(req.method)) {
        res.setHeader('Allow', method.split(' ').join(', '));
        return send(405, { error: 'Method not allowed.' });
      }
      const url = new URL(req.url, 'https://digivated.com');
      const result = await run(req, res, url);
      if (!res.writableEnded) send(200, result);
    } catch (error) {
      const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
      if (status === 500) console.error('Digivated v2 unexpected error', error.name, error.code || '');
      send(status, status === 500 ? { error: 'Temporary failure. Please try again.' } : { error: error.message });
    }
  };
}
