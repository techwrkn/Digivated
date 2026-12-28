// Every live product as schema.org data, one on each line, for search engines and agents that collect catalogs. /schemamap.xml leads here.
import { productNode } from '../product-schema.mjs';
import { ApiError, asApiError, floor, makeContext } from './data.mjs';
import { caller, limiter, openToAll, send, showRoom } from './wire.mjs';

const readers = limiter(30);
export function makeFeedHandler(deps = {}) {
  return async (req, res) => {
    if (openToAll(req, res, 'GET, HEAD')) return;
    try {
      if (!/^(?:GET|HEAD)$/.test(req.method)) { res.setHeader('Allow', 'GET, HEAD'); throw new ApiError(405, 'This address can only be read. Use GET.'); }
      const room = readers(caller(req));
      if (!room.ok) { showRoom(res, room); throw new ApiError(429, 'Too many requests. Wait a moment, then try again.'); }
      const items = await floor(makeContext(deps));
      const lines = items.map(item => JSON.stringify({ '@context': 'https://schema.org', ...productNode(item, item.maker) }) + '\n').join('');
      return send(req, res, 200, lines, { type: 'application/x-jsonlines; charset=utf-8', cache: 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600' });
    } catch (error) {
      const { status, message, code } = asApiError(error);
      return send(req, res, status, { error: { code, message } });
    }
  };
}
