import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
await mkdir('server/generated',{recursive:true});
// The product list and its category pages are drawn by server/products-page.mjs on this template.
await writeFile('server/generated/products.html',await readFile('dist/products/index.html'));
if (process.env.VERCEL === '1') await rm('dist/products',{recursive:true});
await writeFile('server/generated/project.html',await readFile('dist/launch-template/index.html'));
await rm('dist/launch-template',{recursive:true});
await writeFile('server/generated/creator.html',await readFile('dist/creator/index.html'));
await writeFile('server/generated/thread.html',await readFile('dist/threads/thread/index.html'));
// The bare thread template is not a public page; real threads are served by the handler.
await rm('dist/threads/thread',{recursive:true});
await writeFile('server/generated/news-story.html',await readFile('dist/news/story/index.html'));
await writeFile('server/generated/news.html',await readFile('dist/news/index.html'));
// Story pages are served at /news/<headline>-<id>. The bare template is not a public page.
await rm('dist/news/story',{recursive:true});
await writeFile('server/generated/projects.html',await readFile('dist/projects/index.html'));
await writeFile('server/generated/home.html',await readFile('dist/legacy-wall-template/index.html'));
await rm('dist/legacy-wall-template',{recursive:true});
await writeFile('server/generated/discover.html',await readFile('dist/discover/index.html'));
await writeFile('server/generated/categories.html',await readFile('dist/categories/index.html'));
await writeFile('server/generated/category.html',await readFile('dist/category-template/index.html'));
await rm('dist/category-template',{recursive:true});
// The Floor's product and daily pages are filled in by api/wall-page; the bare templates are not public pages.
await writeFile('server/generated/wall-product.html',await readFile('dist/wall-product/index.html'));
await writeFile('server/generated/wall-archive.html',await readFile('dist/wall-archive/index.html'));
if (process.env.VERCEL === '1') { await rm('dist/wall-product',{recursive:true}); await rm('dist/wall-archive',{recursive:true}); }
if (process.env.VERCEL === '1') { await rm('dist/creator',{recursive:true}); await rm('dist/projects',{recursive:true}); await rm('dist/news/index.html',{force:true}); await rm('dist/discover',{recursive:true}); await rm('dist/categories',{recursive:true}); }
// Vercel serves /sitemap.xml from the runtime function so it can include live public URLs.
// Local preview and CI keep the static file generated from the public page list.
if (process.env.VERCEL === '1') {
  // Preview HTML responses get a toolbar script appended. These paths are served
  // by functions that return the exact plain-text body instead.
  // BingSiteAuth.xml stays in dist. Bing fetches that exact root file, and it is not HTML.
  await rm('dist/sitemap.xml', { force: true });
  await rm('dist/sitemap-core.xml', { force: true });
  await rm('dist/sitemap-news.xml', { force: true });
  await rm('dist/googlef8b001e22ee0d4b9.html', { force: true });
}
const bingAuth = await readFile('dist/BingSiteAuth.xml');
if (!bingAuth.equals(await readFile('public/BingSiteAuth.xml'))) throw new Error('dist/BingSiteAuth.xml does not match the public verification file.');
console.log('BingSiteAuth.xml is at the build root');
