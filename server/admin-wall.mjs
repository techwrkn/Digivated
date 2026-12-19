import { AdminError } from './admin-auth.mjs';
import { createHash } from 'node:crypto';
import { CATEGORIES, UUID, v2db } from './v2-store.mjs';

const PAGE_SIZE = 25;
const statuses = ['active', 'queued', 'paused', 'deleted'];

export async function adminWall({ env, params, db }) {
  const status = params.get('status') || '';
  const search = (params.get('search') || '').trim();
  const page = Number(params.get('page') || '1');
  if ((status && !statuses.includes(status)) || search.length > 100 ||
      !Number.isSafeInteger(page) || page < 1 || page > 2000) {
    throw new AdminError(400, 'Choose a valid listing filter.');
  }
  const client = db || v2db(env);
  const start = (page - 1) * PAGE_SIZE;
  // Each status count is independent of the selected filter and does not fetch listing rows.
  const counts = statuses.map(value => client.from('listings').select('id', { count: 'exact', head: true }).eq('status', value));
  let query = client.from('listings').select('id,slug,name,status,category_slug,is_paid,badge_active,total_points,today_points,queue_release_date,created_at,launched_at');
  if (status) query = query.eq('status', status);
  if (search) query = query.ilike('name', '%' + search.replace(/[\\%_*]/g, char => '\\' + char) + '%');
  if (status === 'queued') query = query.order('queue_release_date', { ascending: true, nullsFirst: false });
  const [result, ...totals] = await Promise.all([
    query.order('created_at', { ascending: status === 'queued' }).order('id', { ascending: false }).range(start, start + PAGE_SIZE),
    ...counts,
  ]);
  if (result.error || totals.some(row => row.error)) {
    throw new AdminError(503, 'The Floor listings could not load. Try refreshing.');
  }
  const items = result.data ?? [];
  return {
    items: items.slice(0, PAGE_SIZE),
    next: items.length > PAGE_SIZE && page < 2000 ? page + 1 : null,
    counts: Object.fromEntries(statuses.map((value, index) => [value, totals[index].count ?? 0])),
  };
}

const editable = { name: 70, tagline: 130, description: 4000, category_slug: 32 };
const details = 'id,name,tagline,description,category_slug,url,logo_url,status,queue_release_date,slug,created_at';
const revision = record => createHash('sha256').update(JSON.stringify(Object.keys(editable).map(key => record[key]))).digest('hex');

async function queuedRecord(client, id) {
  if (typeof id !== 'string' || !UUID.test(id)) throw new AdminError(400, 'Choose a valid listing.');
  const result = await client.from('listings').select(details).eq('id', id).eq('status', 'queued').maybeSingle();
  if (result.error) throw new AdminError(503, 'Could not load the queued listing. Try again.');
  if (!result.data) throw new AdminError(409, 'This listing is no longer in the queue. Refresh The Floor.');
  return result.data;
}

export async function adminQueuedListing({ env, db, id }) {
  const record = await queuedRecord(db || v2db(env), id);
  return { record, revision: revision(record) };
}

export async function saveAdminQueuedListing({ env, db, body }) {
  const input = body.patch;
  if (!input || typeof input !== 'object' || Array.isArray(input) || !Object.keys(input).length) {
    throw new AdminError(400, 'Change a listing detail before saving.');
  }
  const patch = {};
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(editable, key) || typeof value !== 'string') throw new AdminError(400, 'Only listing details can be edited here.');
    const trimmed = value.trim();
    if (trimmed.length > editable[key] || (key !== 'description' && !trimmed) ||
      (key === 'category_slug' && !CATEGORIES.includes(trimmed))) {
      throw new AdminError(400, 'Check the name, tagline, description, and category.');
    }
    patch[key] = trimmed;
  }
  const client = db || v2db(env);
  const current = await queuedRecord(client, body.id);
  if (body.revision !== revision(current)) throw new AdminError(409, 'This listing changed. Close and reopen it before saving.');
  let write = client.from('listings').update(patch).eq('id', body.id).eq('status', 'queued');
  // Match original values for the fields being saved, and refuse to edit a listing released mid-save.
  for (const key of Object.keys(patch)) write = current[key] === null ? write.is(key, null) : write.eq(key, current[key]);
  const result = await write.select(details).maybeSingle();
  if (result.error) throw new AdminError(503, 'Could not save the listing. Reopen it to check the latest details.');
  if (!result.data) throw new AdminError(409, 'This listing changed or launched. Close and reopen it.');
  return { record: result.data, revision: revision(result.data) };
}
