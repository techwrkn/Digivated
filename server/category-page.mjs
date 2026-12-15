import { withCardProfiles } from './card-profiles.mjs';
import { readFile } from 'node:fs/promises';
import { projectCategories, legacyProjectCategories } from '../src/data/community.mjs';
import { projectCategory } from '../src/lib/project-taxonomy.mjs';
import { categoryPath, categorySlug } from '../src/lib/public-slug.mjs';
import { projectPublic } from './admin-store.mjs';
import { loadProjectSlugMap } from './slug-index.mjs';
import { redisClient } from './submissions.mjs';
import { categoryLinks, directoryRows } from './directory-rows.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function resolveCategoryName(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const direct = projectCategories.find(name => name.toLowerCase() === raw.toLowerCase() || categorySlug(name) === raw.toLowerCase());
  if (direct) return direct;
  const legacy = legacyProjectCategories.find(name => name.toLowerCase() === raw.toLowerCase() || categorySlug(name) === raw.toLowerCase());
  if (!legacy) return '';
  const mapped = projectCategory({ category: legacy, name: '', description: '' });
  return projectCategories.includes(mapped) ? mapped : '';
}

async function loadProjects(redis) {
  try {
    const index = await loadProjectSlugMap(redis);
    return await withCardProfiles(redis, index.records, index.records.map(record => projectPublic(record, index.map)).filter(Boolean));
  } catch { return []; }
}

function groupProjects(projects) {
  const groups = new Map();
  for (const project of projects) {
    if (!project.category) continue;
    const list = groups.get(project.category) || [];
    list.push(project);
    groups.set(project.category, list);
  }
  return [...groups].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
}

export function renderCategoryIndex(template, projects) {
  const groups = groupProjects(projects);
  const links = groups.length
    ? categoryLinks(groups)
    : projectCategories.map(name => `<li><a href="${esc(categoryPath(name))}"><span class="category-logo" aria-hidden="true"></span><span><strong>${esc(name)}</strong></span><span></span></a></li>`).join('');
  return template.replace(/<!--CATEGORY_INDEX-->[\s\S]*?<!--\/CATEGORY_INDEX-->/, `<!--CATEGORY_INDEX-->${links}<!--/CATEGORY_INDEX-->`);
}

// "Browse 12 AI Agents products launched by indie makers on Digivated, including A, B and C."
// Names are added only while the whole description stays within 160 characters.
export function categoryDescription(name, names) {
  const count = names.length;
  const lead = `Browse ${count} ${name} product${count === 1 ? '' : 's'} launched by indie makers on Digivated`;
  const tail = ' Each launch page links to the product.';
  const list = items => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
  let shown = [];
  for (const item of names.slice(0, 6)) {
    const next = [...shown, item];
    if (`${lead}, including ${list(next)}.${tail}`.length > 160) break;
    shown = next;
  }
  const text = `${lead}${shown.length ? `, including ${list(shown)}` : ''}.`;
  return `${text}${text.length + tail.length <= 160 ? tail : ''}`;
}

export function renderCategoryDetail(template, name, projects) {
  const path = categoryPath(name);
  const names = projects.map(project => project.name).filter(Boolean);
  const description = names.length ? categoryDescription(name, names) : `No published products in ${name} yet. Browse the full directory on Digivated.`;
  const title = `${name} products by indie makers`;
  const list = names.length
    ? `<h2 class="sr-only">${esc(name)} products</h2><ol class="dg-dir-list dg-list-rows dg-project-list">${directoryRows(projects, { limit: 60 })}</ol><p><a href="/projects">See every project</a></p>`
    : `<p>No published products in this category yet. <a href="/projects">Browse all projects</a> or <a href="/categories">see every category</a>.</p>`;
  const schema = names.length ? `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: title,
    itemListElement: projects.slice(0, 60).map((project, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: project.name,
      url: `https://digivated.com${project.pageUrl}`,
    })),
  }).replace(/</g, '\\u003c')}</script>` : '';
  let html = template
    .replaceAll('CATEGORY_TITLE', esc(title))
    .replaceAll('CATEGORY_DESCRIPTION', esc(description))
    .replaceAll('CATEGORY_NAME', esc(name))
    .replaceAll('CATEGORY_SLUG', esc(categorySlug(name)))
    .replace('<!--CATEGORY_PRODUCTS-->', () => list + schema);
  if (!names.length) html = html.replace('</head>', '<meta name="robots" content="noindex,follow"></head>');
  return html;
}

function sendHtml(res, status, html, { indexable = true, method = 'GET' } = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', indexable ? 'public, max-age=0, s-maxage=300, stale-while-revalidate=600' : 'public, max-age=0, s-maxage=60');
  res.setHeader('Vercel-CDN-Cache-Control', indexable ? 'public, s-maxage=300, stale-while-revalidate=600' : 'public, s-maxage=60');
  res.end(method === 'HEAD' ? '' : html);
}

export function makeCategoryPageHandler(deps = {}) {
  return async (req, res) => {
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.statusCode = 405; res.setHeader('Allow', 'GET, HEAD'); res.end(); return;
    }
    const url = new URL(req.url, 'https://digivated.com');
    const queryName = url.searchParams.get('category');
    if (url.pathname === '/discover' || queryName && !url.pathname.startsWith('/categories')) {
      const name = resolveCategoryName(queryName);
      if (name) {
        res.statusCode = 301;
        res.setHeader('Location', categoryPath(name));
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.end();
        return;
      }
      const { makeDiscoverPageHandler } = await import('./discover-page.mjs');
      return makeDiscoverPageHandler(deps)(req, res);
    }
    const slug = url.searchParams.get('slug') || (/^\/categories\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? '');
    const env = deps.env || process.env;
    const redis = deps.redis || (env.SUBMISSIONS_REDIS_REST_URL ? redisClient(env) : null);
    const projects = redis ? await loadProjects(redis) : [];
    if (!slug) {
      const template = deps.indexTemplate || await readFile(new URL('./generated/categories.html', import.meta.url), 'utf8');
      return sendHtml(res, 200, renderCategoryIndex(template, projects), { method: req.method });
    }
    const name = resolveCategoryName(slug);
    if (!name) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Robots-Tag', 'noindex, follow');
      res.setHeader('Cache-Control', 'private, no-store');
      res.end(`<!doctype html><html lang="en"><title>Category not found · Digivated</title><main><h1>Category not found</h1><p><a href="/categories">All categories</a></p></main></html>`);
      return;
    }
    if (categorySlug(name) !== slug) {
      res.statusCode = 301;
      res.setHeader('Location', categoryPath(name));
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.end();
      return;
    }
    const template = deps.template || await readFile(new URL('./generated/category.html', import.meta.url), 'utf8');
    const matched = projects.filter(project => project.category === name);
    const html = renderCategoryDetail(template, name, matched);
    return sendHtml(res, 200, html, { indexable: matched.length > 0, method: req.method });
  };
}
