import { assignSlugs, fallbackSlug } from '../src/lib/public-slug.mjs';

const TTL = 60_000;
const KEY = Symbol.for('digivated.slugCache');

async function readIds(redis, key) {
  const total = Number(await redis(['ZCARD', key])) || 0;
  const ids = [];
  for (let offset = 0; offset < Math.min(total, 5000); offset += 100) {
    const page = await redis(['ZREVRANGE', key, String(offset), String(Math.min(offset + 99, total - 1))]);
    const list = Array.isArray(page) ? page.map(String) : [];
    ids.push(...list);
    if (!list.length) break;
  }
  return ids;
}

async function readRecords(redis, ids, storage) {
  const records = [];
  for (let index = 0; index < ids.length; index += 100) {
    const chunk = ids.slice(index, index + 100);
    const raws = await redis(['MGET', ...chunk.map(id => `${storage}${id}`)]);
    const list = Array.isArray(raws) ? raws : [];
    chunk.forEach((id, offset) => {
      if (typeof list[offset] !== 'string') return;
      try {
        const record = JSON.parse(list[offset]);
        if (record && typeof record === 'object' && !record.id) record.id = id;
        records.push(record);
      } catch { /* Skip a malformed record. */ }
    });
  }
  return records;
}

function remember(redis, entry) {
  try { redis[KEY] = entry; } catch { /* A frozen test double still returns the entry. */ }
  return entry;
}

export async function loadProjectSlugMap(redis, now = Date.now()) {
  // A submission may publish on a different server from its first visitor.
  // Read the version before building the map so a concurrent save invalidates it.
  const hit = redis?.[KEY]?.projects;
  const version = await redis(['GET', 'digivated:public:slug-version']);
  if (hit && hit.version === version && now - hit.at < TTL) return hit;
  const { projectPublic } = await import('./admin-store.mjs');
  const records = (await readRecords(redis, await readIds(redis, 'digivated:public:submissions'), 'digivated:submission:'))
    .filter(record => projectPublic(record));
  const map = assignSlugs(records.map(record => ({ id: record.id, name: record.name })));
  const bySlug = new Map([...map].map(([id, slug]) => [slug, id]));
  const byFallback = new Map();
  for (const record of records) {
    const extra = fallbackSlug(record.name, record.id);
    const id = String(record.id);
    if (extra && extra !== map.get(id) && !bySlug.has(extra) && !byFallback.has(extra)) byFallback.set(extra, id);
  }
  const entry = { at: now, version, map, bySlug, byFallback, records };
  const slot = redis[KEY] || {};
  slot.projects = entry;
  return remember(redis, slot).projects;
}

export async function loadCreatorSlugMap(redis, now = Date.now()) {
  const hit = redis?.[KEY]?.creators;
  if (hit && now - hit.at < TTL) return hit;
  const { isPublicProfile } = await import('./profile-visibility.mjs');
  const records = (await readRecords(redis, await readIds(redis, 'digivated:creator:public'), 'digivated:creator:profile:'))
    .filter(record => isPublicProfile(record) && record.id);
  const map = assignSlugs(records.map(record => ({ id: record.id, name: record.name })));
  const bySlug = new Map([...map].map(([id, slug]) => [slug, id]));
  const byFallback = new Map();
  for (const record of records) {
    const extra = fallbackSlug(record.name || 'creator', record.id);
    const id = String(record.id);
    if (extra && extra !== map.get(id) && !bySlug.has(extra) && !byFallback.has(extra)) byFallback.set(extra, id);
  }
  const entry = { at: now, map, bySlug, byFallback, records };
  const slot = redis[KEY] || {};
  slot.creators = entry;
  return remember(redis, slot).creators;
}

// A save on this instance (rename, publish, withdraw) should show up on the next request here,
// not after the 60s cache. Other instances still refresh within the TTL.
export function forgetProjectSlugs(redis) {
  try { if (redis?.[KEY]) delete redis[KEY].projects; } catch { /* A frozen test double keeps nothing to forget. */ }
}

export function idForSlug(index, slug) {
  if (!index || !slug) return '';
  return index.bySlug.get(slug) || index.byFallback?.get(slug) || '';
}
