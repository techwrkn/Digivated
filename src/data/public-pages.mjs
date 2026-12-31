import { directoryPages } from './directories.mjs';
// Public HTML routes. Indexable paths belong in the sitemap and IndexNow.
// llms.txt may also describe noindex utility pages, clearly as pages to read,
// not pages to index. Account, admin, and API paths stay out of both lists.
export const publicPagePaths = [
  ...directoryPages.map(([path]) => path),
  '/', '/products', '/categories', '/submit', '/daily', '/news', '/tools/launch-queue-tracker', '/tool-directory', '/resources/guides',
  '/community', '/invstr', '/pricing', '/how-to-launch', '/badges', '/about', '/faq',
  '/product-hunt-alternatives', '/where-to-launch-an-indie-product', '/digivated-vs-product-hunt',
  '/how-to-get-first-users', '/how-to-launch-an-ai-tool',
  '/how-the-floor-works', '/launch-platforms-no-long-queue', '/indie-launch-data', '/is-digivated-legit',
  '/where-to-launch-a-saas', '/where-to-launch-a-side-project', '/get-feedback-before-product-hunt', '/ranking-integrity', '/sponsor-digivated', '/launch-readiness-checklist', '/digivated-vs-uneed', '/digivated-vs-fazier', '/digivated-vs-peerlist',
  '/developers', '/developers/mcp', '/developers/api',
  '/privacy', '/terms', '/brand', '/contact',
];

// /invstr is noindex. /resources/guides is noindex while no guides are
// published, so neither is submitted for indexing until that changes.
export const indexablePublicPagePaths = publicPagePaths.filter(
  path => path !== '/directories/tracker' && path !== '/invstr' && path !== '/resources/guides',
);
export const llmsPagePaths = publicPagePaths;
