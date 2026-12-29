import { isPublicProfile } from './profile-visibility.mjs';
import { clipPhrase, creatorPath } from '../src/lib/public-slug.mjs';
import { setAddress } from './page-head.mjs';
import { idForSlug, loadCreatorSlugMap } from './slug-index.mjs';
import { readFile } from 'node:fs/promises';
import { redisClient } from './submissions.mjs';
import { EXAMPLE } from './mcp/limits.mjs';
import { handleOwner } from './creator-handle.mjs';
import { normalizeHandle, handleProblem } from '../src/lib/creator-handle.mjs';
import { rows, v2db, v2dbConfig } from './v2-store.mjs';

const origin = 'https://digivated.com';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

// The bio, then a short pointer to the profile when there is room, kept within 160 characters.
function creatorDescription(name, bio) {
  const text = clipPhrase(bio, 150) || `${name} builds and shares projects on Digivated.`;
  const ending = /[.!?]$/.test(text) ? text : `${text}.`;
  const more = [` See ${name}'s products, links and posts, and leave feedback for the maker on Digivated.`, ` See ${name}'s products, links and posts, and leave feedback.`, ` See ${name}'s projects and posts.`]
    .find(line => ending.length + line.length <= 160);
  return ending.length < 110 && more ? ending + more : ending;
}

// Render the existing built page so CSS, script hooks, and interactions stay identical.
export function renderCreatorPage(template, { id, profile, path = '', status = 200, products = [] }) {
  const available = status === 200 && profile;
  const profilePath = available ? (path || creatorPath({ id, name: profile.name })) : '/creator';
  const canonical = `${origin}${profilePath}`;
  const name = available ? String(profile.name || 'Creator') : 'Creator profile';
  const listed = available ? products.filter(item => item && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.slug || '') && item.name) : [];
  const productLinks = listed.map(item => `<a href="/p/${escape(item.slug)}">${escape(item.name)}</a>`);
  const suffix = path.endsWith('-' + String(id).slice(0, 6)) && profile?.bio ? clipPhrase(profile.bio, Math.max(18, 54 - name.length)) : 'profile and projects';
  const title = available ? `${name}: ${suffix} | Digivated` : `${name} | Digivated`;
  const fallback = listed.length ? `${name} launched ${listed.slice(0, 3).map(item => item.name).join(', ')} on Digivated.` : 'Building and sharing on Digivated.';
  const bio = available ? String(profile.bio || fallback) : '';
  const description = available ? creatorDescription(name, bio) : 'Explore the builders on Digivated.';
  let html = setAddress(template, canonical, Boolean(available)).replace(/<title>[^<]*<\/title>/, () => `<title>${escape(title)}</title>`)
    .replace(/<meta\b[^>]*(?:name|property)="(description|og:description|twitter:description|og:title|twitter:title|og:url)"[^>]*>/g,
      (tag, key) => `<meta ${key.startsWith('og:') ? 'property' : 'name'}="${key}" content="${escape(key === 'og:url' ? canonical : key.endsWith('title') ? title : description)}">`)
    .replace(/<h1 id="creator-title">[^<]*<\/h1>/, () => `<h1 id="creator-title">${escape(name)}</h1>`)
    .replace(/<p id="creator-bio"><\/p>/, () => `<p id="creator-bio">${escape(bio)}</p>`);
  html = html.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/g, (match, start, json, end) => {
    const data = JSON.parse(json);
    for (const node of data['@graph'] || []) {
      if (node['@type'] === 'WebPage') {
        Object.assign(node, { '@id':`${canonical}#webpage`, url:canonical, name, description });
        if (listed.length) node.hasPart = listed.map(item => ({
          '@type': 'WebPage', '@id': origin + '/p/' + item.slug + '#webpage',
          name: item.name, url: origin + '/p/' + item.slug,
        }));
        if (node.breadcrumb) node.breadcrumb = { '@id': canonical + '#breadcrumb' };
      }
      if (node['@type'] === 'BreadcrumbList') {
        node['@id'] = canonical + '#breadcrumb';
        const last = node.itemListElement?.at(-1);
        if (last) Object.assign(last, { name, item: canonical });
      }
    }
    return start + JSON.stringify(data).replace(/</g, '\\u003c') + end;
  });
  if (available && html.includes('data-creator-id="')) {
    html = html.replace(/data-creator-id="[^"]*"/, `data-creator-id="${escape(id)}"`).replace(/data-creator-path="[^"]*"/, `data-creator-path="${escape(profilePath)}"`);
  } else if (available) html = html.replace('<body>', `<body data-creator-id="${escape(id)}" data-creator-path="${escape(profilePath)}">`);
  if (productLinks.length) html = html.replace(/<nav\b[^>]*data-creator-product-links[^>]*><\/nav>/,
    () => `<nav class="internal-links" data-creator-product-links aria-label="Products by this maker"><h2>Products by ${escape(name)}</h2><p>${productLinks.join(' ')}</p></nav>`);
  if (!available) html = html.replace('</head>', '<meta name="robots" content="noindex,follow"></head>');
  return html;
}

export function makeCreatorPageHandler(deps = {}) {
  return async (req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.statusCode = 405;res.setHeader('Allow', 'GET, HEAD');res.end();return;
    }
    const template = deps.template || await readFile(new URL('./generated/creator.html', import.meta.url), 'utf8');
    const url = new URL(req.url, origin);
    const queryId = url.searchParams.get('id') || '';
    const slug = url.searchParams.get('slug') || (/^\/creator\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? '');
    // digivated.com/@handle opens that person's profile at its permanent address.
    const handle = normalizeHandle(url.searchParams.get('handle') || (/^\/@([^/]+)\/?$/.exec(url.pathname)?.[1] ?? ''));
    const env = deps.env || process.env;
    const preview = !deps.redis && env.VERCEL_ENV === 'preview' && !env.SUBMISSIONS_REDIS_REST_TOKEN;
    let profile = null, status = 404, id = queryId, path = '';
    try {
      if (handle) {
        if (!handleProblem(handle) && (deps.redis || env.SUBMISSIONS_REDIS_REST_URL)) {
          const redis = deps.redis || redisClient(env);
          const owner = await handleOwner(redis, handle);
          if (owner && uuid.test(owner)) {
            const raw = await redis(['GET', `digivated:creator:profile:${owner}`]);
            const record = typeof raw === 'string' ? JSON.parse(raw) : null;
            if (isPublicProfile(record) && record.handle === handle) {
              let slugs = null;
              try { slugs = (await loadCreatorSlugMap(redis)).map; } catch { slugs = null; }
              res.statusCode = 301; res.setHeader('Location', creatorPath({ id: owner, name: record.name }, slugs)); res.setHeader('Cache-Control', 'public, max-age=300'); res.end(); return;
            }
          }
        }
        // Not claimed: a name that already has a profile page still resolves, so every @ shown on The Floor opens somewhere.
        if (/^[a-z0-9][a-z0-9-]{0,80}$/.test(handle.replace(/_/g, '-')) && (deps.redis || env.SUBMISSIONS_REDIS_REST_URL)) {
          const redis = deps.redis || redisClient(env);
          const index = await loadCreatorSlugMap(redis);
          const named = idForSlug(index, handle.replace(/_/g, '-'));
          const record = index.records.find(item => String(item.id) === named);
          if (record && isPublicProfile(record)) { res.statusCode = 301; res.setHeader('Location', creatorPath(record, index.map)); res.setHeader('Cache-Control', 'public, max-age=300'); res.end(); return; }
        }
        // Test mode's made-up maker has no page of their own, so their link opens the guide.
        if (handle === EXAMPLE.handle) { res.statusCode = 307; res.setHeader('Location', EXAMPLE.guide); res.setHeader('Cache-Control', 'public, max-age=300'); res.end(); return; }
      } else if (uuid.test(queryId)) {
        let record;
        if (preview) {
          const response = await (deps.fetcher || fetch)(`${origin}/api/creator-profile?id=${encodeURIComponent(queryId)}`, { signal:AbortSignal.timeout(8000), redirect:'error' });
          if (!response.ok && response.status !== 404) throw new Error('Public profiles unavailable.');
          const data = await response.json();
          record = response.ok && data.profile?.id === queryId ? { public:true, name:data.profile.name, bio:data.profile.bio } : null;
        } else if (deps.redis || env.SUBMISSIONS_REDIS_REST_URL) {
          const redis = deps.redis || redisClient(env);
          const raw = await redis(['GET', `digivated:creator:profile:${queryId}`]);
          record = typeof raw === 'string' ? JSON.parse(raw) : null;
        }
        if (uuid.test(String(record?.mergedInto || ''))) { res.statusCode = 301; res.setHeader('Location', `/creator?id=${record.mergedInto}`); res.setHeader('Cache-Control', 'public, max-age=3600'); res.end(); return; }
        if (isPublicProfile(record)) {
          if (preview) { profile = { name: record.name, bio: record.bio }; path = creatorPath({ id: queryId, name: record.name }); status = 200; }
          else {
            const redis = deps.redis || redisClient(env);
            let slugs = null;
            try { slugs = (await loadCreatorSlugMap(redis)).map; } catch { slugs = null; }
            res.statusCode = 301; res.setHeader('Location', creatorPath({ id: queryId, name: record.name }, slugs)); res.setHeader('Cache-Control', 'public, max-age=3600'); res.end(); return;
          }
        }
      } else if (slug && /^[a-z0-9][a-z0-9-]{0,80}$/.test(slug) && (deps.redis || env.SUBMISSIONS_REDIS_REST_URL)) {
        const redis = deps.redis || redisClient(env);
        const index = await loadCreatorSlugMap(redis);
        id = idForSlug(index, slug);
        const record = index.records.find(item => String(item.id) === id);
        if (record && isPublicProfile(record)) {
          path = creatorPath(record, index.map);
          if (path !== `/creator/${slug}`) { res.statusCode = 301; res.setHeader('Location', path); res.setHeader('Cache-Control', 'public, max-age=3600'); res.end(); return; }
          profile = { name: record.name, bio: record.bio }; status = 200;
        }
      }
    } catch { status = 503; res.setHeader('Retry-After', '60'); }
    let products = [];
    if (status === 200 && uuid.test(String(id || '')) && (deps.db || v2dbConfig(env))) {
      try {
        const db = deps.db || v2db(env);
        products = await rows(db.from('listings').select('slug,name').eq('status', 'active').eq('user_id', id).order('total_points', { ascending: false }).limit(12)) || [];
      } catch { products = []; }
    }
    res.statusCode = status;
    if (status !== 200) res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.end(req.method === 'HEAD' ? '' : renderCreatorPage(template, { id, profile, path, status, products }));
  };
}
