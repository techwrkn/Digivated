import { withCardProfiles } from './card-profiles.mjs';
import { readFile } from 'node:fs/promises';
import { projectPublic } from './admin-store.mjs';
import { loadProjectSlugMap } from './slug-index.mjs';
import { redisClient } from './submissions.mjs';
import { directoryRows } from './directory-rows.mjs';
import { resolveCategoryName } from './category-page.mjs';
import { categoryPath } from '../src/lib/public-slug.mjs';

export function renderDiscoverPage(template, projects) {
  const rows = projects.length
    ? directoryRows(projects, { limit: 48 }) + (projects.length > 48 ? '<li class="dg-row"><a href="/projects">All projects</a></li>' : '')
    : '';
  if (!rows || !template.includes('<!--DIRECTORY_ROWS-->')) return template;
  return template.replace(/<!--DIRECTORY_ROWS-->[\s\S]*?<\/ol>/, `<!--DIRECTORY_ROWS-->${rows}</ol>`);
}

export function makeDiscoverPageHandler(deps = {}) {
  return async (req, res) => {
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.statusCode = 405; res.setHeader('Allow', 'GET, HEAD'); res.end(); return;
    }
    const url = new URL(req.url, 'https://digivated.com');
    const requested = resolveCategoryName(url.searchParams.get('category'));
    if (requested) {
      res.statusCode = 301;
      res.setHeader('Location', categoryPath(requested));
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.end();
      return;
    }
    const template = deps.template || await readFile(new URL('./generated/discover.html', import.meta.url), 'utf8');
    const env = deps.env || process.env;
    let projects = [];
    if (deps.redis || env.SUBMISSIONS_REDIS_REST_URL) {
      try {
        const redis = deps.redis || redisClient(env);
        const index = await loadProjectSlugMap(redis);
        projects = await withCardProfiles(redis, index.records, index.records.map(record => projectPublic(record, index.map)).filter(Boolean));
      } catch { projects = []; }
    }
    const html = renderDiscoverPage(template, projects);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=120, stale-while-revalidate=600');
    res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=120, stale-while-revalidate=600');
    res.end(req.method === 'HEAD' ? '' : html);
  };
}
