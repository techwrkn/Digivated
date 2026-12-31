// The pages that change all day, as Markdown: the board, products, threads, makers, news and finished days. They read the same
// shared answers as the MCP server. Pages that stay the same are files, made by scripts/build-ai-files.mjs.
import { MCP_URL } from '../../src/data/ai-connect.mjs';
import { guideText } from '../../src/data/ai-guide.mjs';
import { API_URL } from '../../src/data/api-basics.mjs';
import { faq } from '../../src/data/public-answers.mjs';
import { livePage, MARKDOWN_NOTE, markdownPath, pageOfMarkdown } from '../../src/lib/markdown-pages.mjs';
import { NEWS_CATEGORIES } from '../../src/lib/news-story.mjs';
import { browseCategory, categoryDirectory, categoryIncludes } from '../browse-categories.mjs';
import { loadProducts } from '../products-data.mjs';
import { categoryKey, floorCategories } from '../floor-categories.mjs';
import { ApiError, asApiError, browseNews, browseThreads, dailyResults, floor, leaderboard, link, listMakers, makeContext, makerDetails, newsDetails, productDetails, threadDetails } from './data.mjs';
import { boards, count, linked, lines, makerText, newsText, productText, sentence, threadText } from './text.mjs';
import { addressOf, caller, limiter, openToAll, send, showRoom } from './wire.mjs';

const SHARED = 'public, max-age=0, s-maxage=60, stale-while-revalidate=300';
// More than anyone needs in one read. The rest is one API call away.
const MOST = 400;
const longDate = value => new Date(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const newest = items => [...items].sort((a, b) => Date.parse(b.launched_at || b.created_at) - Date.parse(a.launched_at || a.created_at));
const row = (item, address = '') => `- ${linked(item.name, link('/p/' + item.slug) + address)}: ${sentence(item.tagline)} Rank ${item.rank}, ${count(Number(item.total_points) || 0, 'point')}.`;
const page = path => 'Page: ' + link(path);

/** Every live product under its category, by all-time points. */
function directory(items, address) {
  const shown = items.slice(0, MOST);
  return [
    ...Object.entries(floorCategories).map(([, { slug, label }]) => [label, shown.filter(item => categoryKey(item.category_slug) === slug)]).filter(([, inside]) => inside.length)
      .flatMap(([label, inside]) => [`## ${label}`, '', inside.map(item => row(item, address)).join('\n'), '']),
    items.length > shown.length && `These are the first ${shown.length} by points. Get the others from ${API_URL}/products, 50 at a time.`,
  ];
}

async function categoryProducts(ctx) {
  if (ctx.env.VERCEL_ENV !== 'preview') return floor(ctx);
  return await loadProducts({ env: ctx.env, db: ctx.deps.db, fetcher: ctx.deps.fetcher ?? fetch, includeVotes: false }) ?? [];
}

const WRITE = {
  async home(ctx) {
    const [today, all, items] = await Promise.all([leaderboard(ctx, { board: 'today' }), leaderboard(ctx, { board: 'all_time' }), floor(ctx)]);
    return [
      '# Digivated', '', '> ' + faq.find(item => item.id === 'what-is').answer, '', page('/'), '', '## The Floor', '',
      `${count(all.total, 'product')} live, ranked by points. The board as of ${new Date(ctx.now()).toISOString().slice(0, 16).replace('T', ' ')} UTC.`, '',
      ...boards(today, all).map(part => typeof part === 'string' ? part.replace(/^## /, '### ') : part), '',
      '### Just launched', '', newest(items).slice(0, 10).map(item => row(item)), '',
      // The guide carries its own title and opening, which this page has already said.
      guideText().replace(/^# [^\n]*\n\n[^\n]*\n/, ''), '',
      '## More pages', '',
      ...[['/categories', 'Every live product by category'], ['/news', 'News for people who build products'], ['/community', 'Threads and makers'], ['/daily', 'How each finished day ended'], ['/tools', 'Free launch tools and 1,000+ hand-picked sites'], ['/pricing', 'What is free and what each option costs'], ['/faq', 'Answers to common questions'], ['/developers', 'The MCP server and the API']]
        .map(([path, about]) => `- ${linked(about, link(markdownPath(path)))}`),
    ];
  },
  async products(ctx) {
    const items = await floor(ctx);
    return ['# Indie product and AI startup directory', '', `${count(items.length, 'product')} by independent makers, live on Digivated and ordered by points in each category.`, '', page('/categories'), '', ...directory(items)];
  },
  async categories(ctx) {
    const categories = categoryDirectory(await categoryProducts(ctx));
    return ['# Categories', '', page('/categories'), '', categories.map(category =>
      `- ${linked(category.label, link('/categories/' + category.key + '.md'))} (${count(category.count, 'product')})`)];
  },
  async category(ctx, key) {
    const found = browseCategory(key);
    if (!found) throw new ApiError(404, 'There is no category with that name.');
    const items = (await categoryProducts(ctx)).filter(item => categoryIncludes(found, item));
    return [`# ${found.label} on Digivated`, '', items.length ? `${count(items.length, 'product')} by independent makers, newest first.` : `Nothing is live here yet. The first product could be yours: ${link('/submit')}`, '', page('/categories/' + key), '', newest(items).slice(0, MOST).map(item =>
      `- ${linked(item.name, link('/p/' + item.slug))}: ${sentence(item.tagline)}`)];
  },
  product: async (ctx, key) => [productText(await productDetails(ctx, await exact(ctx, key)))],
  async community(ctx) {
    const [{ threads }, makers] = await Promise.all([browseThreads(ctx, { sort: 'new', limit: 20 }), listMakers(ctx, 40)]);
    return [
      '# Community', '', 'Threads and makers on Digivated. Reading is open to everyone, and a free account can post.', '', page('/community'), '', '## Latest threads', '',
      threads.length ? threads.map(item => `- ${linked(item.title, item.page_url)}: by ${item.author}, ${item.created_at.slice(0, 10)}, ${item.replies === 1 ? '1 reply' : `${item.replies} replies`}. ${sentence(item.excerpt)}`.trim()) : 'No threads yet.', '',
      ...(makers.length ? ['## Makers', '', makers.map(item => `- ${linked(item.name, item.page_url)}${item.about ? ': ' + sentence(item.about) : ''}`)] : []),
    ];
  },
  thread: async (ctx, key) => [threadText(await threadDetails(ctx, key))],
  maker: async (ctx, key) => [makerText(await makerDetails(ctx, key))],
  async news(ctx) {
    const { stories } = await browseNews(ctx, { limit: 40 });
    return ['# News for indie makers', '', 'Recent stories for people who build products, each with its original source.', '', page('/news'), '',
      ...Object.entries(NEWS_CATEGORIES).map(([key, label]) => [label, stories.filter(item => item.category === key)]).filter(([, inside]) => inside.length)
        .flatMap(([label, inside]) => ['## ' + label, '', inside.map(item => `- ${linked(item.headline, item.page_url)}: ${sentence(item.summary)} ${item.source}, ${longDate(item.published_at)}.`), ''])];
  },
  story: async (ctx, key) => [newsText(await newsDetails(ctx, key.slice(-24)))],
  async days(ctx) {
    const top = ['# Daily Archive', '', 'How each day finished on The Floor, frozen at midnight UTC.', '', page('/daily'), ''];
    const last = await dailyResults(ctx).catch(error => { if (error.status === 404) return null; throw error; });
    if (!last) return [...top, 'No day has finished yet. The first result appears after midnight UTC.'];
    return [...top, `## ${longDate(last.date)}`, '', standings(last.products.slice(0, 10), last.date), '', ...(last.other_dates.length ? ['## Other days', '', last.other_dates.map(value => `- ${linked(longDate(value), link('/daily/' + value))}`)] : [])];
  },
  async day(ctx, key) {
    const { products } = await dailyResults(ctx, { date: key });
    return [`# Top indie products on ${longDate(key)}`, '', 'The final standings of the day on The Floor, frozen at midnight UTC.', '', page('/daily/' + key), '', standings(products, key)];
  },
};
const standings = (products, date) => products.length ? products.map(item => `${item.position}. ${linked(item.name, item.page_url)}: ${sentence(item.tagline)} ${count(item.points, 'point')}.`) : `No products earned points on ${longDate(date)}.`;
/** An address names one product exactly. A near match belongs in a search, not on a page. */
async function exact(ctx, slug) {
  if (!(await floor(ctx)).some(item => item.slug === slug)) throw new ApiError(404, 'That product is not live on Digivated.');
  return slug;
}

/** What each section holds, for agents that read a list before they open a page. Its links go to the Markdown pages. */
const SECTIONS = {
  '/products/llms.txt': async ctx => {
    const items = await floor(ctx);
    return ['# Products on Digivated', '', `> ${count(items.length, 'live product')} by independent makers, by category and points. Each link opens the product’s page as Markdown.`, '', ...directory(items, '.md')];
  },
  '/news/llms.txt': async ctx => {
    const { stories } = await browseNews(ctx, { limit: 60 });
    return ['# News on Digivated', '', '> Recent news for people who build products: AI and tech, markets, security and indie building.', '', '## Stories', '', stories.map(item => `- ${linked(item.headline, item.page_url + '.md')}: ${item.source}, ${item.published_at.slice(0, 10)}.`)];
  },
};

/** A missing page still says where the real ones are. */
export const lostText = (path, why = 'There is no page at this address.') => lines([
  '# Page not found', '', `${why} You asked for ${link(path.slice(0, 300))}`, '', '## Where to look', '',
  `- ${linked('Every page on Digivated', link('/llms.txt'))}`, `- ${linked('Products', link('/categories.md'))}`, `- ${linked('Developer documentation', link('/developers.md'))}`, `- ${linked('Sitemap', link('/sitemap.xml'))}`, '',
  `To search, open ${API_URL}/search?query= with your words at the end, or connect ${MCP_URL}.`,
]);

const readers = limiter(120);
export function makePagesHandler(deps = {}) {
  return async (req, res) => {
    if (openToAll(req, res, 'GET, HEAD')) return;
    const path = addressOf(req).pathname.replace(/(.)\/$/, '$1');
    // The same address can hold a page for people, so a shared copy of this answer must not reach them.
    if (!/\.(?:md|txt)$/.test(path)) res.setHeader('Vary', 'Accept');
    const answer = (status, text, cache = 'no-store') => send(req, res, status, text, { type: `text/${path.endsWith('.txt') ? 'plain' : 'markdown'}; charset=utf-8`, cache });
    if (!/^(?:GET|HEAD)$/.test(req.method)) { res.setHeader('Allow', 'GET, HEAD'); return answer(405, lines(['# Not available', '', 'This address can only be read. Use GET.'])); }
    try {
      const room = readers(caller(req));
      if (!room.ok) { showRoom(res, room); throw new ApiError(429, 'Too many requests. Wait a moment, then try again.'); }
      const found = path.endsWith('.md') && livePage(pageOfMarkdown(path)), write = found ? WRITE[found.name] : Object.hasOwn(SECTIONS, path) && SECTIONS[path];
      if (!write) throw new ApiError(404);
      const said = lines(await write(makeContext(deps), found?.key));
      return answer(200, found ? `${said}\n${MARKDOWN_NOTE}\n` : said, SHARED);
    } catch (error) {
      const { status, message } = asApiError(error);
      if (status === 404) return answer(404, lostText(path, message || undefined));
      return answer(status, lines([`# ${status === 429 ? 'Too many requests' : 'Not available right now'}`, '', message]));
    }
  };
}
