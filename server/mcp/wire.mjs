// Plain HTTP for the addresses AI apps and programs use: reading a request, answering it, and keeping room for everyone.
import { ApiError, SITE } from './data.mjs';

// No cookies are read on these addresses, so any website may call them from a browser.
const ALLOW = 'Authorization, Content-Type, Accept, Idempotency-Key, Last-Event-ID, MCP-Protocol-Version, Mcp-Session-Id, Mcp-Method, Mcp-Name';
const EXPOSE = 'WWW-Authenticate, Retry-After, RateLimit, RateLimit-Policy, RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset, Idempotency-Replayed, Test-Mode, Deprecation, Mcp-Session-Id';
export function openToAll(req, res, methods) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Expose-Headers', EXPOSE);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'OPTIONS') return false;
  const wanted = String(req.headers['access-control-request-headers'] || '');
  res.setHeader('Access-Control-Allow-Methods', methods + ', OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', /^[\w-]{1,60}(?:\s*,\s*[\w-]{1,60}){0,40}$/.test(wanted) ? wanted : ALLOW);
  res.setHeader('Access-Control-Max-Age', '86400');
  res.statusCode = 204;
  res.end();
  return true;
}

export function send(req, res, status, value, { type = 'application/json; charset=utf-8', cache = 'no-store', headers = {} } = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', cache);
  for (const [name, set] of Object.entries(headers)) res.setHeader(name, set);
  res.end(req.method === 'HEAD' ? '' : typeof value === 'string' ? value : JSON.stringify(value));
}

/** The address someone asked for. All of this runs in api/[route].js, and Vercel adds a field called route to every address such a file answers. */
export function addressOf(req) {
  const url = new URL(req.url, SITE);
  url.searchParams.delete('route');
  return url;
}

/** The body as a value: JSON, or the fields of a form. Vercel may have read it already. */
export async function bodyOf(req, max = 1_000_000) {
  const tooLarge = () => new ApiError(413, 'This request is too large.'), broken = () => new ApiError(400, 'The body is not valid JSON.');
  if (Number(req.headers['content-length'] || 0) > max) throw tooLarge();
  let body;
  try { body = req.body; } catch { throw broken(); }
  if (body === undefined) {
    const chunks = []; let size = 0;
    for await (const chunk of req) { size += chunk.length; if (size > max) throw tooLarge(); chunks.push(Buffer.from(chunk)); }
    body = Buffer.concat(chunks);
  }
  if (Buffer.isBuffer(body)) body = body.toString('utf8');
  if (typeof body !== 'string') return body ?? undefined;
  if (Buffer.byteLength(body) > max) throw tooLarge();
  if (!body.trim()) return undefined;
  if (/^application\/x-www-form-urlencoded/i.test(req.headers['content-type'] || '')) return Object.fromEntries(new URLSearchParams(body));
  try { return JSON.parse(body); } catch { throw broken(); }
}

export const bearer = req => /^Bearer +(\S{1,200})$/i.exec(req.headers.authorization || '')?.[1] || null;
export const caller = req => String((process.env.VERCEL === '1' ? req.headers['x-real-ip'] : req.socket?.remoteAddress) || 'unknown').slice(0, 60);

/** Room for each caller, counted in this server's memory. It costs nothing and keeps one busy script from slowing everyone else. */
export function limiter(max, seconds = 60) {
  const seen = new Map();
  return (key, now = Date.now()) => {
    let row = seen.get(key);
    if (!row || row.until <= now) {
      row = { used: 0, until: now + seconds * 1000 };
      seen.delete(key);
      seen.set(key, row);
      if (seen.size > 5000) seen.delete(seen.keys().next().value);
    }
    row.used++;
    return { ok: row.used <= max, max, seconds, left: Math.max(0, max - row.used), reset: Math.max(1, Math.ceil((row.until - now) / 1000)) };
  };
}
export function showRoom(res, room) {
  res.setHeader('RateLimit-Policy', `"default";q=${room.max};w=${room.seconds}`);
  res.setHeader('RateLimit', `"default";r=${room.left};t=${room.reset}`);
  res.setHeader('RateLimit-Limit', String(room.max));
  res.setHeader('RateLimit-Remaining', String(room.left));
  res.setHeader('RateLimit-Reset', String(room.reset));
  if (!room.ok) res.setHeader('Retry-After', String(room.reset));
}
