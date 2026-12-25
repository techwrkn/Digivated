import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { publicPagePaths } from '../../src/data/public-pages.mjs';
import { resourceGroups } from '../../src/data/link-resources.mjs';
import { renderProjectIndex } from '../../server/project-index-render.mjs';
import { renderCategoryDetail } from '../../server/category-page.mjs';
import { renderCreatorPage } from '../../server/creator-page.mjs';
import { makeLaunchHandler } from '../../server/launch-pages.mjs';

// A site audit in test form: every public page has a search-ready title, description,
// canonical, one H1 and valid structured data, and project links stay dofollow.
const base = 'http://127.0.0.1:4321';
const ORIGIN = 'https://digivated.com';
const generated = (file: string) => readFileSync(new URL(`../../server/generated/${file}`, import.meta.url), 'utf8');
const routes = [
  ...publicPagePaths.filter(path => !path.endsWith('.txt') && path !== '/projects'),
  ...resourceGroups.map(group => `/tools/${group.slug}`),
];

type Audit = { path: string, title: string, description: string, canonical: string, h1: number, robots: string, schema: string[], nofollow: number };

function auditHtml(path: string, html: string): Audit {
  const meta = (name: string) => html.match(new RegExp(`<meta\\b[^>]*name="${name}"[^>]*content="([^"]*)"`))?.[1] ?? '';
  const decode = (value: string) => value.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  return {
    path,
    title: decode(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? ''),
    description: decode(meta('description')),
    canonical: html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]*)"/)?.[1] ?? '',
    h1: (html.match(/<h1\b/g) || []).length,
    robots: meta('robots'),
    schema: [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match => match[1]),
    // The shared Swapfire badge is intentionally sponsored; all other links remain audited.
    nofollow: [...html.replace('<a href="https://swapfire.co/p/digivated?ref=badge" rel="sponsored noopener">', '').matchAll(/<a\b[^>]*\brel="[^"]*\b(?:nofollow|ugc|sponsored)\b[^"]*"/g)].length,
  };
}

function expectSearchReady(page: Audit, canonical = `${ORIGIN}${page.path === '/' ? '/' : page.path}`) {
  expect(page.title.length, `${page.path} title "${page.title}"`).toBeGreaterThanOrEqual(30);
  expect(page.title.length, `${page.path} title "${page.title}"`).toBeLessThanOrEqual(70);
  expect(page.description.length, `${page.path} description`).toBeGreaterThanOrEqual(110);
  expect(page.description.length, `${page.path} description`).toBeLessThanOrEqual(160);
  expect(page.canonical, page.path).toBe(canonical);
  expect(page.h1, `${page.path} H1 count`).toBe(1);
  expect(page.schema.length, page.path).toBeGreaterThan(0);
  for (const json of page.schema) expect(() => JSON.parse(json), page.path).not.toThrow();
  expect(page.nofollow, `${page.path} nofollow links`).toBe(0);
}

test('every public page is search ready, with unique titles and descriptions', async ({ request }) => {
  const pages: Audit[] = [];
  for (const path of routes) {
    const response = await request.get(base + path);
    expect(response.status(), path).toBe(200);
    const page = auditHtml(path, await response.text());
    if (/noindex/.test(page.robots)) continue;
    expectSearchReady(page);
    pages.push(page);
  }
  const index = auditHtml('/projects', renderProjectIndex(generated('projects.html'), [
    { pageUrl: '/projects/tldw', name: 'TLDW', creator: 'Ada', description: 'Watch a long video as a short brief.', category: 'AI Agents' },
  ]));
  expectSearchReady(index);
  pages.push(index);
  expect(pages.length).toBeGreaterThan(40);
  for (const key of ['title', 'description'] as const) {
    const seen = new Map<string, string>();
    for (const page of pages) {
      expect(seen.get(page[key]), `${page.path} repeats the ${key} of ${seen.get(page[key])}`).toBeUndefined();
      seen.set(page[key], page.path);
    }
  }
});

test('project, category and profile pages stay search ready with real-length content', async () => {
  const description = 'Watch a long video as a short brief you can skim in under a minute, with timestamps for every key point and a shareable summary.';
  const record = {
    id: 'project-one', slug: 'tldw', name: 'TLDW', creator: 'Ada', category: 'AI Agents', status: 'approved', consent: true,
    url: 'https://tldw.example/', date: '2026-12-01T00:00:00.000Z', pagePublished: true, page: { consent: true }, description,
  };
  const redis = async ([op, key]: string[]) => {
    if (op === 'ZCARD') return 1;
    if (op === 'ZREVRANGE') return [record.id];
    if (op === 'MGET') return [JSON.stringify(record)];
    if (op === 'GET') return String(key).includes('launch-slug') ? record.id : String(key).endsWith(record.id) ? JSON.stringify(record) : null;
    return null;
  };
  const res: any = { headers: {}, statusCode: 0, setHeader(k: string, v: string) { this.headers[k] = v; }, end(body: string) { this.body = body; } };
  await makeLaunchHandler({ redis, template: generated('project.html') })({ method: 'GET', url: '/projects/tldw', headers: {} }, res);
  expect(res.statusCode).toBe(200);
  const project = auditHtml('/projects/tldw', res.body);
  expectSearchReady(project);
  expect(project.title).toBe('TLDW: Watch a long video as a short brief you can skim · Digivated');
  const visit = res.body.match(/<a class="btn primary large launch-visit" href="https:\/\/tldw\.example\/"[^>]*>/)?.[0] ?? '';
  expect(visit).toContain('rel="noopener"');
  expect(visit).toContain('referrerpolicy="strict-origin-when-cross-origin"');
  expect(visit).not.toMatch(/nofollow|ugc|sponsored|noreferrer/);
  const graph = JSON.parse(project.schema.at(-1)!)['@graph'];
  expect(graph.find((node: any) => node['@type'] === 'BreadcrumbList').itemListElement.map((item: any) => item.name)).toEqual(['Home', 'Projects', 'AI Agents', 'TLDW']);
  expect(graph.find((node: any) => String(node['@type']).includes('SoftwareApplication')).author).toEqual({ '@type': 'Person', name: 'Ada' });

  const category = auditHtml('/categories/ai-agents', renderCategoryDetail(generated('category.html'), 'AI Agents', [
    { name: 'TLDW', pageUrl: '/projects/tldw', description, category: 'AI Agents' },
  ]));
  expectSearchReady(category);

  const id = 'e89d2693-ace8-4e03-a1a5-b853ecade2ba';
  const profile = auditHtml('/creators/ada', renderCreatorPage(generated('creator.html'), { id, profile: { name: 'Ada Lovelace', bio: 'Builds small AI tools that turn long reading into short, useful briefs for busy teams.' }, path: '/creators/ada' }));
  expect(profile.title).toBe('Ada Lovelace: profile and projects · Digivated');
  expectSearchReady(profile);
});

test('a project link credits digivated.com in the maker’s analytics despite the site-wide no-referrer policy', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const { projectLinkAttrs } = await import('../../src/lib/project-links.mjs');
  await context.route(`${base}/projects/referrer-check`, route => route.fulfill({
    contentType: 'text/html', headers: { 'Referrer-Policy': 'no-referrer' },
    body: `<!doctype html><title>Check</title><a id="visit" href="http://maker.test/"${projectLinkAttrs()}>Visit</a>`,
  }));
  let referer: string | undefined = 'not requested';
  await context.route('http://maker.test/**', route => { referer = route.request().headers().referer; return route.fulfill({ contentType: 'text/html', body: '<title>Maker</title>' }); });
  await page.goto(`${base}/projects/referrer-check`);
  const [popup] = await Promise.all([context.waitForEvent('page'), page.click('#visit')]);
  await popup.waitForLoadState();
  expect(referer).toBe(`${base}/`);
  await context.close();
});
