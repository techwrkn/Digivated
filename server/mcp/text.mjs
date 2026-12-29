// The same answers as readable Markdown: for opened search results, resources and the .md version of a page.
import { livePage, MARKDOWN_NOTE, markdownPath, pageOfMarkdown } from '../../src/lib/markdown-pages.mjs';
import { categoryKey, categoryLabels } from '../floor-categories.mjs';
import { ApiError, helpDetails, link, makerDetails, newsDetails, productDetails, remember, threadDetails, toolDetails } from './data.mjs';
import { OFFER } from './offers.mjs';

export const count = (value, word) => `${Number(value).toLocaleString('en-US')} ${word}${Number(value) === 1 ? '' : 's'}`;
export const lines = list => list.flat().filter(value => value !== null && value !== undefined && value !== false).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
/** A name people typed, safe to use as the words of a link. */
export const linked = (name, url) => `[${String(name).replace(/\s+/g, ' ').replace(/[[\]]/g, '\\$&').trim()}](${url})`;
/** Closes a line people typed, so the next fact starts a new sentence. */
export const sentence = text => { const said = String(text || '').replace(/\s+/g, ' ').trim(); return !said || /[.!?…]$/.test(said) ? said : said + '.'; };
const quote = text => String(text || '').split('\n').map(row => '> ' + row).join('\n');

export const productText = item => lines([
  '# ' + item.name, '', item.tagline, '',
  `Rank ${item.rank} on Digivated with ${count(item.points, 'point')}, ${count(item.points_today, 'point')} today and ${count(item.upvotes, 'upvote')}.`,
  item.rating && `Rated ${item.rating.average} of 5 from ${count(item.rating.count, 'verified review')}.`, '',
  item.website_url && `- Website: ${item.website_url}`, `- Digivated page: ${item.page_url}`, `- Category: ${categoryLabels[categoryKey(item.category)]}`,
  item.maker && `- Maker: ${linked(item.maker.name, item.maker.page_url)}`, `- Launched: ${item.launched_at.slice(0, 10)}`, '',
  item.description && item.description.trim() !== item.tagline.trim() && '## About\n\n' + item.description, '',
  item.reviews.length > 0 && '## Reviews\n\n' + item.reviews.map(review => `${review.author || 'A maker'}, ${review.rating} of 5, ${review.date}\n\n${quote(review.text)}`).join('\n\n'),
]);
/** The two boards of The Floor, as they stand on the home page. */
export const boards = (today, all) => [
  '## Today', '', today.products.length ? today.products.map(item => `${item.position}. ${linked(item.name, item.page_url)}: ${sentence(item.tagline)} ${count(item.points_today, 'point')} today.`) : 'No points yet today. The board starts over at midnight UTC.', '',
  '## All-time', '', all.products.length ? all.products.map(item => `${item.position}. ${linked(item.name, item.page_url)}: ${sentence(item.tagline)} ${count(item.points, 'point')}.`) : 'Nothing is live yet. The first product could be yours: https://digivated.com/submit',
];
export const boardText = (today, all) => lines(['# The Floor', '', ...boards(today, all)]);
export const threadText = item => lines([
  '# ' + item.title, '', `By ${item.author} in ${item.forum_name}, ${String(item.created_at).slice(0, 10)}. ${count(item.upvotes, 'upvote')}.`, '', item.body, '',
  item.replies.length > 0 && '## Replies\n\n' + item.replies.map(reply => `${reply.author}${reply.reply_to ? ` to ${reply.reply_to}` : ''}, ${String(reply.date).slice(0, 10)} (reply id ${reply.id})\n\n${quote(reply.text)}`).join('\n\n'), '', 'Page: ' + item.page_url,
]);
export const makerText = item => lines([
  '# ' + item.name, '', item.headline, '', item.bio, '', item.building && 'Building ' + item.building, '', item.skills.length > 0 && 'Skills: ' + item.skills.join(', '), '',
  item.website_url && '- Website: ' + item.website_url, '- Profile: ' + item.page_url, '',
  item.products.length > 0 && '## Products on Digivated\n\n' + item.products.map(product => `- ${linked(product.name, product.page_url)}: ${sentence(product.tagline)} Rank ${product.rank}.`).join('\n'),
]);
export const newsText = item => lines([
  '# ' + item.headline, '', item.summary, '', item.details, '', item.why_it_matters && '## Why it matters\n\n' + item.why_it_matters, '',
  '- Source: ' + (item.source_url ? linked(item.source, item.source_url) : item.source), `- Published: ${item.published_at}`, '- Page: ' + item.page_url,
]);
export const helpText = item => lines(['# ' + item.title, '', item.text, '', item.page_url]);
const toolText = item => lines(['# ' + item.name, '', `In ${item.category}, from Digivated’s list of useful tools.`, item.url, '', '## Similar tools\n\n' + item.others.map(other => `${other.name}: ${other.url}`).join('\n'), '', item.page_url]);

const OPEN = {
  async product(ctx, key) { const item = await productDetails(ctx, key); return { title: item.name, text: productText(item), url: item.page_url, metadata: { website: item.website_url || '', category: item.category, rank: String(item.rank), points: String(item.points) } }; },
  async maker(ctx, key) { const item = await makerDetails(ctx, key); return { title: item.name, text: makerText(item), url: item.page_url, metadata: { products: String(item.products.length) } }; },
  async thread(ctx, key) { const item = await threadDetails(ctx, key); return { title: item.title, text: threadText(item), url: item.page_url, metadata: { forum: item.forum, author: item.author, created_at: item.created_at } }; },
  async news(ctx, key) { const item = await newsDetails(ctx, key); return { title: item.headline, text: newsText(item), url: item.page_url, metadata: { source: item.source, source_url: item.source_url || '', published_at: item.published_at } }; },
  async help(ctx, key) { const item = helpDetails(key, ctx.help.all); return { title: item.title, text: helpText(item), url: item.page_url, metadata: {} }; },
  async tool(_ctx, key) { const item = toolDetails(key); return { title: item.name, text: toolText(item), url: item.url, metadata: { category: item.category, listed_on: item.page_url } }; },
};
/** The page behind a pasted Digivated address, as a path without its .md ending. */
function pastedPage(text) {
  if (!/^https?:\/\/(?:www\.)?digivated\.com(?:[/?#]|$)/i.test(text)) return null;
  const url = new URL(text), id = url.searchParams.get('id');
  return url.pathname === '/creator' && /^[\w-]{1,80}$/.test(id || '') ? '/creator/' + id : pageOfMarkdown(url.pathname);
}
/** Any other page of the site, read from its own Markdown version. */
const readPage = (ctx, path) => remember(ctx, 'page:' + path, 300, async () => {
  const response = await (ctx.deps.fetcher || fetch)(link(markdownPath(path)), { signal: AbortSignal.timeout(8000), redirect: 'error' });
  if (!response.ok) throw new ApiError(404, 'There is no page at that address.');
  return response.text();
});
/** Opens anything search returned. The address of any page on Digivated works too. */
export async function openItem(ctx, id) {
  const text = String(id || '').trim(), page = pastedPage(text), live = page && livePage(page);
  const [type, key] = live ? [live.name === 'story' ? 'news' : live.name, live.name === 'story' ? live.key.slice(-24) : live.key] : page ? [] : [text.slice(0, text.indexOf(':')), text.slice(text.indexOf(':') + 1)];
  if (key && Object.hasOwn(OPEN, type)) return { id: page ? `${type}:${key}` : text, ...await OPEN[type](ctx, key) };
  if (!page || !markdownPath(page)) throw new ApiError(page ? 404 : 400, page ? 'There is no page at that address.' : 'That is not an id from search.', 'Ids look like product:orbit, thread:how-we-launched or help:badge. Use search to find one.');
  const said = await readPage(ctx, page), title = /^# (.+)/m.exec(said)?.[1] || 'Digivated', done = { id: link(page), title, text: said, url: link(page), metadata: {} };
  if (ctx.sells) return done;
  // Where nothing may be sold, a page with prices on it is linked and not repeated.
  const words = said.replace(MARKDOWN_NOTE, '').trimEnd() + '\n';
  return { ...done, title: OFFER.test(title) ? 'A page on Digivated' : title, text: OFFER.test(words) ? `This page also covers paid options, which cannot be used here. Read it on the website: ${link(page)}\n` : words };
}
