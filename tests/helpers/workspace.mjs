// A full owner workspace for tests: the real handler, the real SQL functions in PGlite, and the test Redis.
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { makeAdminHandler } from '../../server/admin-handler.mjs';
import { passwordHash } from '../../server/admin-auth.mjs';

export const PASSWORD = 'Fixture12!';
export const OWNER = { id: '3e8db551-84e8-4776-b1f1-7a14a0d7d740', email: 'techwrk@outlook.com', email_confirmed_at: '2026-11-01T12:00:00Z' };
export const TOKEN = 'fixture.' + Buffer.from(JSON.stringify({ sub: OWNER.id, email: OWNER.email, amr: [{ method: 'password' }] })).toString('base64url') + '.fixture';
export const maker = n => `0${n}000000-0000-4000-8000-00000000000${n}`;
const migrations = [
  '20261216174226_digivated_v2', '20261216174349_digivated_v2_actions', '20261216174430_digivated_v2_read', '20261216174433_digivated_v2_launch_quote',
  '20261217032843_digivated_v2_verify', '20261217041509_digivated_v2_own_clicks', '20261217042319_digivated_v2_verify_limits', '20261218025250_digivated_v2_visitor_cap',
  '20261218030044_digivated_v2_disputes', '20261219032519_digivated_v2_floor_stats', '20261219035535_digivated_v2_lifetime_points', '20261219153200_digivated_v2_five_free_launches',
  '20261219212820_digivated_v2_sponsor_click', '20261219222207_digivated_v2_earliest_free_slot', '20261220230122_digivated_v2_legacy_taglines', '20261222192154_digivated_v2_upvote_bucket',
  '20261222192219_digivated_v2_upvotes', '20261225093033_three_included_projects', '20261225093842_private_owner_launch_desk', '20261225150836_digivated_v2_owner_confirms', '20261226223500_record_queue_entry',
  '20261227193411_ten_free_launches', '20261227195333_one_free_launch_per_maker_per_day', '20261228022301_owner_workspace', '20261228030651_digivated_v2_live',
  '20261228223945_badge_dofollow', '20261230062140_listing_price',
];

/** PGlite behind the parts of supabase-js the owner's server code uses. */
export async function ownerDatabase() {
  const db = new PGlite();
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA auth;');
  await db.exec('CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz, created_at timestamptz DEFAULT now(), last_sign_in_at timestamptz, banned_until timestamptz, raw_user_meta_data jsonb, raw_app_meta_data jsonb);');
  for (const name of migrations) await db.exec(await readFile(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url), 'utf8'));
  const sql = async (text, values) => (await db.query(text, values)).rows;
  const reply = async run => { try { return { data: await run(), error: null }; } catch (error) { return { data: null, error: { code: error.code, message: error.message } }; } };
  const plain = row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value instanceof Date ? key === 'queue_release_date' || key === 'previous_date' ? value.toISOString().slice(0, 10) : value.toISOString() : value]));
  const rpc = (name, args = {}) => {
    const keys = Object.keys(args);
    const values = Object.values(args).map(value => value && typeof value === 'object' && !Array.isArray(value) ? JSON.stringify(value) : value);
    return reply(async () => (await sql(`SELECT public.${name}(${keys.map((key, i) => `${key} => $${i + 1}`).join(',')}) AS data`, values))[0].data);
  };
  const from = table => {
    let columns = '*', patch = null, added = null, tail = '', single = false;
    const where = [], values = [];
    const query = {
      select(names) { columns = names; return query; },
      update(value) { patch = value; return query; },
      insert(row) { added = row; return query; },
      eq(name, value) { values.push(value); where.push(`${name}=$${values.length}`); return query; },
      neq(name, value) { values.push(value); where.push(`${name}<>$${values.length}`); return query; },
      in(name, list) { where.push(list.length ? `${name} IN (${list.map(value => '$' + values.push(value))})` : 'false'); return query; },
      is(name) { where.push(`${name} IS NULL`); return query; },
      not(name) { where.push(`${name} IS NOT NULL`); return query; },
      gte(name, value) { values.push(value); where.push(`${name}>=$${values.length}`); return query; },
      order(name, { ascending = true } = {}) { tail = ` ORDER BY ${name} ${ascending ? 'ASC' : 'DESC'}`; return query; },
      limit(count) { tail += ` LIMIT ${count}`; return query; },
      range(first, last) { tail += ` LIMIT ${last - first + 1} OFFSET ${first}`; return query; },
      maybeSingle() { single = true; return query; },
      then(done, failed) {
        return reply(async () => {
          if (added) { const names = Object.keys(added); await sql(`INSERT INTO ${table}(${names}) VALUES (${names.map((_, i) => '$' + (i + 1))})`, Object.values(added)); return null; }
          const filter = where.length ? ' WHERE ' + where.join(' AND ') : '';
          const set = patch && Object.entries(patch).map(([name, value]) => { values.push(value); return `${name}=$${values.length}`; }).join(',');
          const rows = (await sql(patch ? `UPDATE ${table} SET ${set}${filter} RETURNING ${columns}` : `SELECT ${columns} FROM ${table}${filter}${tail}`, values)).map(plain);
          return single ? rows[0] || null : rows;
        }).then(done, failed);
      },
    };
    return query;
  };
  return { db, sql, client: { rpc, from }, close: () => db.close() };
}

/** Makers, products in every state, money, reviews, comments, threads and news. */
export async function fillWorkspace({ sql, redis }) {
  const act = async (operation, actor, input) => (await sql('SELECT digivated_v2_action($1,$2,$3) AS result', [operation, actor, JSON.stringify(input)]))[0].result;
  const people = [['Ada Moreno', 'ada'], ['Sam Okafor', 'samok'], ['Priya Nair', 'priya'], ['Jonas Berg', 'jonas'], ['Mei Tan', 'meitan'], ['Rafael Lima', 'rafa']];
  for (const [index, [name, handle]] of people.entries()) {
    const id = maker(index + 1);
    await sql(`INSERT INTO auth.users(id,email,email_confirmed_at,created_at,last_sign_in_at,raw_app_meta_data) VALUES ($1,$2,$3,now()-make_interval(days=>$4),now()-make_interval(hours=>$5),$6)`,
      [id, `${handle}@example.com`, index === 4 ? null : '2026-11-02T10:00:00Z', [28, 21, 12, 6, 3, 1][index], index * 7 + 1, { providers: [index % 2 ? 'email' : 'google'] }]);
    await redis(['SET', 'digivated:creator:profile:' + id, JSON.stringify({ name, handle, bio: `${name.split(' ')[0]} builds small tools.`, website: 'https://example.com' })]);
  }
  const ids = {};
  const products = [
    [1, 'Orbit', 'A calm calendar for small teams', 'active', 9], [1, 'Paperlane', 'Turn receipts into tidy books', 'active', 4], [2, 'Tidepool', 'Analytics you can read in a minute', 'active', 12], [3, 'Fernwood', 'Plant care that remembers for you', 'active', 28],
    [3, 'Quillbox', 'Notes that link themselves', 'queued', 1], [4, 'Northbeam', 'Invoices for freelancers who hate invoices', 'queued', 1], [5, 'Saltgrid', 'Shift planning for restaurants', 'queued', 2], [6, 'Loomly Forms', 'Forms your customers finish', 'queued', 3],
    [2, 'Brightkey', 'Shared passwords without the spreadsheet', 'queued', 2], [4, 'Cobalt CI', 'Build logs worth reading', 'paused', 15], [6, 'Marrow', 'A reading list that empties', 'deleted', 33],
  ];
  for (const [owner, name, tagline, status, days] of products) {
    const { id } = await act('submit', maker(owner), { name, slug: name.toLowerCase().replace(/\W+/g, '-'), tagline, url: 'https://example.com', category: 'productivity' }).catch(async () => {
      const [row] = await sql('INSERT INTO listings(user_id,slug,name,tagline,url) VALUES ($1,$2,$3,$4,$5) RETURNING id', [maker(owner), name.toLowerCase().replace(/\W+/g, '-'), name, tagline, 'https://example.com']);
      return row;
    });
    ids[name] = id;
    await sql("UPDATE listings SET category_slug='productivity', created_at=now()-make_interval(days=>$2) WHERE id=$1", [id, status === 'queued' ? 1 : days]);
    if (status === 'queued') await sql("UPDATE listings SET status='queued', queue_release_date=(now() AT TIME ZONE 'utc')::date+$2::int, logo_url=$3, description=$4 WHERE id=$1", [id, days, name === 'Northbeam' ? null : 'https://img.example/logo.png', name === 'Northbeam' ? null : `${tagline}. Made for people who would rather be doing something else.`]);
    else await sql("UPDATE listings SET status=$2::listing_status, queue_release_date=NULL, launched_at=now()-make_interval(days=>$3), free_expires_at=now()+make_interval(days=>30-$3), logo_url='https://img.example/logo.png', description=$4 WHERE id=$1", [id, status, days, tagline + '.']);
  }
  const points = (name, bucket, count, cents, ref) => sql('SELECT digivated_v2_points($1,$2,$3,$4,$5)', [ids[name], bucket, count, cents, ref]);
  await points('Tidepool', 'bought', 55, 500, 'seed:tidepool');
  await points('Orbit', 'bought', 20, 200, 'seed:orbit');
  for (let i = 0; i < 9; i++) await points(['Orbit', 'Tidepool', 'Fernwood'][i % 3], 'referral_visit', 1, 0, 'seed:visit:' + i);
  for (const [index, name] of ['Orbit', 'Paperlane', 'Tidepool', 'Fernwood'].entries()) {
    for (let back = 0; back < 26 - index * 4; back++) await sql("INSERT INTO digivated_v2_daily_clicks(click_date,listing_id,clicks) VALUES ((now() AT TIME ZONE 'utc')::date-$1::int,$2,$3)", [back, ids[name], 2 + (back * 7 + index * 5) % 13]);
  }
  const pay = async (owner, kind, cents, days, name, done = true) => {
    const [{ id }] = await sql("INSERT INTO digivated_v2_checkout(user_id,kind,listing_id,amount_cents,points,request_id,created_at,expires_at) VALUES ($1,$2,$3,$4,$5,$6,now()-make_interval(days=>$7),now()-make_interval(days=>$7)+interval '35 minutes') RETURNING id", [maker(owner), kind, name ? ids[name] : null, cents, kind === 'boost' ? cents / 10 : 0, crypto.randomUUID(), days]);
    if (done) await sql('INSERT INTO digivated_v2_payments(source_ref,checkout_id,user_id,amount_cents,created_at) VALUES ($1,$2,$3,$4,now()-make_interval(days=>$5))', ['checkout:' + id, id, maker(owner), cents, days]);
  };
  await pay(2, 'boost', 500, 11, 'Tidepool'); await pay(1, 'boost', 200, 8, 'Orbit'); await pay(3, 'instant_launch', 1900, 5, 'Fernwood'); await pay(4, 'wallet_topup', 1000, 2); await pay(6, 'instant_launch', 1900, 1, 'Loomly Forms', false);
  await sql("INSERT INTO sponsor_slots(slot_position,advertiser_name,tagline,target_url,starts_at,ends_at) VALUES (1,'Harbor Mail','Email that stays out of the way','https://example.com',now()-interval '6 days',now()+interval '3 days'),(3,'Kiln','Hosting for tiny apps','https://example.com',now()-interval '1 day',now()+interval '20 days')");
  for (const [owner, name, rating, body] of [[4, 'Orbit', 5, 'I moved our whole team over in an afternoon. The week view is the first one I have liked.'], [5, 'Tidepool', 4, 'Setup took five minutes. I would like to see weekly emails, but the dashboard is very clear.']]) {
    await sql('INSERT INTO feedback_reviews(reviewer_user_id,target_listing_id,rating,body) VALUES ($1,$2,$3,$4)', [maker(owner), ids[name], rating, body]);
  }
  const now = Date.now();
  const comments = [['c0000001', 'Priya Nair', 'pending', 'Could the calendar show two time zones side by side? We are split between Lisbon and Austin.', 'project'], ['c0000002', 'Jonas Berg', 'approved', 'The import from my old app worked first time.', 'project'], ['c0000003', 'Mei Tan', 'rejected', 'Buy followers here.', 'resource']];
  for (const [index, [id, name, status, body, type]] of comments.entries()) {
    const record = { id, type, itemId: 'orbit', name, body, date: new Date(now - (index + 1) * 5400e3).toISOString(), status, purpose: 'project-feedback' };
    await redis(['SET', 'digivated:card:comment:' + id, JSON.stringify(record)]);
    await redis(['ZADD', 'digivated:card:comments:all', now - index * 1000, id]);
  }
  const image = 'data:image/webp;base64,' + (await readFile(new URL('../../public/digivated-logo.webp', import.meta.url))).toString('base64');
  for (const [index, [id, name, creator, status, description, extra]] of [
    ['orbit', 'Orbit', 'Ada Moreno', 'approved', 'A calendar for two people, from before the board.'], ['copperplate', 'Copperplate', 'Lena Fischer', 'featured', 'Certificates that look like someone cared about them.'],
    ['small-ledger', 'Small Ledger', 'Theo Marsh', 'pending', 'Bookkeeping for people who sell one thing.', { launch: { kind: 'free', scheduledAt: '2099-01-05T14:00:00Z' }, accountId: maker(2) }],
    ['inkwell', 'Inkwell', 'Sara Lindqvist', 'archived', 'A quiet place to draft your newsletter.', { ownerFollowUp: { open: true, note: 'Ask about the new version.' } }],
  ].entries()) {
    const date = new Date(now - (40 + index * 9) * 86400e3).toISOString();
    await redis(['SET', 'digivated:submission:' + id, JSON.stringify({ id, name, creator, email: id + '@example.com', notes: 'Private note for the review.', category: 'Productivity', description, url: 'https://example.com/' + id, image, consent: true, date, status, revision: 1, ...extra })]);
    await redis(['ZADD', 'digivated:submissions', Date.parse(date), id]);
  }
  for (const [index, [id, title, status, description]] of [['your-first-ten-users', 'Your first ten users', 'published', 'Where to find them, and what to ask once you have.'], ['write-a-better-tagline', 'Write a better tagline', 'draft', 'Say what it does before you say why it matters.']].entries()) {
    const publishedDate = new Date(now - (index + 1) * 6 * 86400e3).toISOString().slice(0, 10);
    await redis(['SET', 'digivated:resource:' + id, JSON.stringify({ id, title, description, category: 'Launching', content: '## Start here\n\nWrite down who it is for.', publishedDate, readingTime: '4 min read', related: [], status, revision: 1 })]);
    await redis(['ZADD', 'digivated:resources', now - index * 1000, id]);
  }
  const story = async (key, headline, status, source, verified, category) => {
    const at = new Date(now - 7200e3).toISOString(), id = key.repeat(24);
    const evidence = { verified, headlineMatched: verified, summarySupported: verified, originalPublicationTimeConfirmed: verified, timePrecision: 'second' };
    const record = { id, revision: 0, headline, summary: `${headline}. The change applies to every plan from today, according to the company.`, category, classification: 'update', status, sourceName: source, sourceUrl: 'https://example.com/news',
      sourcePublishedAt: at, sourceText: 'The words the source published.', evidence, reasons: verified ? [] : ['The time it was published could not be confirmed.'], updatedAt: at };
    await redis(['SET', 'digivated:news:story:' + id, JSON.stringify(record)]);
    for (const name of [status, 'all']) await redis(['ZADD', 'digivated:news:index:' + name, now, id]);
  };
  await story('a', 'Harbor Cloud lowers its database prices', 'published', 'Harbor Cloud', true, 'indie-building');
  await story('b', 'Kiln adds a free tier for small apps', 'review', 'Kiln', false, 'ai-tech');
  await redis(['SET', 'digivated:news:latest', JSON.stringify({ status: 'complete', finishedAt: new Date(now - 2400e3).toISOString(), published: 1, skipped: 14, duplicates: 3, rejected: 2, sources: [{ name: 'Harbor Cloud', status: 'ok' }, { name: 'Kiln', status: 'ok' }] })]);
  for (const [index, [id, title, authorName]] of [['7a000000-0000-4000-8000-000000000001', 'What did you ship this week?', 'Sam Okafor'], ['7a000000-0000-4000-8000-000000000002', 'How do you price a tiny tool?', 'Priya Nair']].entries()) {
    const at = now - (index + 1) * 9000e3;
    await redis(['SET', 'digivated:thread:' + id, JSON.stringify({ id, slug: title.toLowerCase().replace(/\W+/g, '-'), forum: 'general', title, body: 'Share what went out and what you learned from it.', authorName, createdAt: new Date(at).toISOString(), status: 'published', pinned: index === 0 })]);
    await redis(['ZADD', 'digivated:threads:log', at, id]);
  }
  await redis(['SET', 'digivated:admin:note', JSON.stringify({ text: 'Ask Sam for a quote about the launch.\nTry two sponsor slots in January.', at: new Date(now).toISOString() })]);
  return ids;
}

/** What Google Analytics would answer, for the screens that show it. */
export const REPORT = {
  status: 'ready', totals: { activeUsers: 1840, sessions: 2610, pageViews: 7920 }, previousTotals: { activeUsers: 1420, sessions: 2100, pageViews: 7400 },
  trend: Array.from({ length: 28 }, (_, index) => ({ date: new Date(Date.now() - (28 - index) * 86400e3).toISOString().slice(0, 10).replaceAll('-', ''), users: 40 + (index * 17) % 53, sessions: 60 + (index * 23) % 71 })),
  sources: [{ label: 'google / organic', sessions: 980, previous: 700, signups: 22, launches: 6, purchases: 1, revenue: 19 }, { label: '(direct) / (none)', sessions: 640, previous: 610, signups: 9, launches: 2, purchases: 0, revenue: 0 }, { label: 'x / social', sessions: 210, previous: 240, signups: 3, launches: 0, purchases: 0, revenue: 0 }],
  pages: [{ path: '/', views: 2900, previous: 2700 }, { path: '/products', views: 1250, previous: 0 }, { path: '/p/orbit', views: 410, previous: 380 }],
  actions: [{ name: 'project_site_visit', count: 760, previous: 690 }, { name: 'signup_complete', count: 34, previous: 21 }, { name: 'launch_submit', count: 11, previous: 11 }],
};

/** Signs the page in as the owner's account and answers its API calls with the real handler. */
export async function serveWorkspace(page, { redis, client, sql, base, env: extra = {}, other = {} }) {
  const env = { COMMUNITY_SUPABASE_URL: 'https://fixture.supabase.co', COMMUNITY_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture', NODE_ENV: 'test', DIGIVATED_ADMIN_ORIGIN: base,
    DIGIVATED_ADMIN_PASSWORD_HASH: await passwordHash(PASSWORD), DIGIVATED_ADMIN_SESSION_SECRET: 'a'.repeat(64), NEWS_AUTO_PUBLISH_ENABLED: 'true', ...extra };
  const user = async id => {
    const [row] = await sql('SELECT id,email,created_at,banned_until FROM auth.users WHERE id=$1', [id]);
    return { data: { user: row && { ...row, app_metadata: {} } }, error: null };
  };
  const accountClient = { auth: { admin: { getUserById: user, updateUserById: async (id, { ban_duration }) => {
    await sql('UPDATE auth.users SET banned_until=$2 WHERE id=$1', [id, ban_duration === 'none' ? null : '2099-01-01T00:00:00Z']);
    return user(id);
  } } } };
  const handler = makeAdminHandler({ env, redis, wallDb: client, accountClient, fetcher: async () => ({ ok: true, json: async () => OWNER }), notifyProjectUpdate: async () => 'skipped',
    stripeSync: async store => { const result = { at: new Date().toISOString(), stripe: 3600, recorded: 3600, count: 4, repaired: 0, missing: 0 }; await store(['SET', 'digivated:admin:stripe', JSON.stringify(result)]); return result; } });
  await page.addInitScript(({ owner, token }) => localStorage.setItem('sb-fixture-auth-token', JSON.stringify({ user: owner, access_token: token, refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600 })), { owner: OWNER, token: TOKEN });
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url());
    if (other[url.pathname + url.search] || other[url.searchParams.get('action')]) return route.fulfill({ json: other[url.pathname + url.search] || other[url.searchParams.get('action')] });
    if (url.pathname === '/api/project-account') return route.fulfill({ json: { ready: true, url: env.COMMUNITY_SUPABASE_URL, key: env.COMMUNITY_SUPABASE_PUBLISHABLE_KEY, email: OWNER.email } });
    if (url.pathname !== '/api/admin') return route.fulfill({ json: { ready: false, items: [], next: null } });
    let status = 200, body;
    const headers = {};
    await handler({ url: url.pathname + url.search, method: request.method(), headers: await request.allHeaders(), body: request.postData() || undefined },
      { set statusCode(value) { status = value; }, setHeader: (key, value) => { headers[key] = value; }, end: value => { body = value; } });
    await route.fulfill({ status, headers, body });
  });
  return env;
}
