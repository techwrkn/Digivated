import { AdminError } from './admin-auth.mjs';
import { v2db } from './v2-store.mjs';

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
  const [result, ...totals] = await Promise.all([
    query.order('created_at', { ascending: false }).order('id', { ascending: false }).range(start, start + PAGE_SIZE),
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
