import { categoryDestination } from '../server/category-links.mjs';
import { readFile } from 'node:fs/promises';
import { renderDirectory } from '../server/directory-page.mjs';
import resources from '../src/data/resources.json' with { type: 'json' };
import { collectSiteSources, buildSitemapEntries, renderSitemap, renderSitemapIndex, splitSitemap } from '../server/sitemap.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.statusCode = 405;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Method not allowed.');
    return;
  }
  try {
    const url = new URL(req.url || '/sitemap.xml', 'https://digivated.com');
    const part = url.searchParams.get('part') || (url.pathname.endsWith('sitemap-news.xml') ? 'news' : url.pathname.endsWith('sitemap-core.xml') ? 'core' : 'index');
    if (part === 'directory' || url.pathname === '/directory') {
      const destination = categoryDestination(url.searchParams);
      if (destination) {
        res.statusCode = 301;
        res.setHeader('Location', destination);
        res.end();
        return;
      }
    }
    const sources = await collectSiteSources({
      resources,
      env: process.env,
      fetcher: process.env.VERCEL_ENV === 'preview' ? fetch : undefined,
    });
    const entries = buildSitemapEntries(sources);
    if (part === 'directory' || url.pathname === '/directory') {
      const template = await readFile(new URL('../server/generated/directory.html', import.meta.url), 'utf8');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.statusCode = 200;
      res.end(req.method === 'HEAD' ? '' : renderDirectory(template, entries, sources));
      return;
    }
    const { core, news } = splitSitemap(entries);
    const xml = part === 'core' ? renderSitemap(core) : part === 'news' ? renderSitemap(news) : renderSitemapIndex([
      'https://digivated.com/sitemap-core.xml',
      ...(news.length ? ['https://digivated.com/sitemap-news.xml'] : []),
    ]);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(req.method === 'HEAD' ? '' : xml);
  } catch (error) {
    console.error(JSON.stringify({ event: 'sitemap_failed', message: error instanceof Error ? error.message : 'Sitemap failed.' }));
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end('Sitemap temporarily unavailable.');
  }
}
