// Every public page can be read as Markdown at its own address with .md added. The home page is /index.md.
import { publicPagePaths } from '../data/public-pages.mjs';

/** Pages whose words change all day. server/mcp/pages.mjs writes these when someone asks; the rest are files made with the site. */
const LIVE = {
  home: /^\/$/, products: /^\/products$/, product: /^\/p\/([a-z0-9-]{1,80})$/, categories: /^\/categories$/, category: /^\/categories\/([a-z0-9-]{1,80})$/,
  community: /^\/community$/, thread: /^\/threads\/(?!(?:new|thread)$)([a-z0-9][a-z0-9-]{0,99})$/, maker: /^\/(?:@|creator\/)([A-Za-z0-9_-]{1,80})$/,
  news: /^\/news$/, story: /^\/news\/((?:[a-z0-9-]{0,100}-)?[a-f0-9]{24})$/, days: /^\/daily$/, day: /^\/daily\/(\d{4}-\d{2}-\d{2})$/,
};
const trim = path => path.replace(/(.)\/$/, '$1');

export function livePage(path) {
  for (const [name, place] of Object.entries(LIVE)) { const found = place.exec(trim(path)); if (found) return { name, key: found[1] }; }
  return null;
}
/** The Markdown address of a page, or nothing for a page that has none. */
export function markdownPath(path) {
  const page = trim(path);
  return page === '/' ? '/index.md' : livePage(page) || publicPagePaths.includes(page) || /^\/tools\/[a-z-]+$/.test(page) ? page + '.md' : '';
}
/** The page a Markdown address belongs to. */
export const pageOfMarkdown = path => path === '/index.md' ? '/' : path.replace(/\.md$/, '');

/** Closes every Markdown page, so an agent that lands on one knows where to go next. */
export const MARKDOWN_NOTE = 'Add .md to the address of any page here to read it as Markdown. To search or act on Digivated, connect https://digivated.com/mcp or call https://digivated.com/api/v1. The full list of pages is at https://digivated.com/llms.txt.';
