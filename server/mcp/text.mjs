// The same answers as readable Markdown: for opened search results, resources and the .md version of a page.
import { ApiError, helpDetails, makerDetails, newsDetails, productDetails, threadDetails, toolDetails } from './data.mjs';

const count = (value, word) => `${Number(value).toLocaleString('en-US')} ${word}${Number(value) === 1 ? '' : 's'}`;
const lines = list => list.filter(value => value !== null && value !== undefined && value !== false).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
const quote = text => String(text || '').split('\n').map(row => '> ' + row).join('\n');

export const productText = item => lines([
  '# ' + item.name, '', item.tagline, '',
  `Rank ${item.rank} on Digivated with ${count(item.points, 'point')}, ${count(item.points_today, 'point')} today and ${count(item.upvotes, 'upvote')}.`,
  item.rating && `Rated ${item.rating.average} of 5 from ${count(item.rating.count, 'verified review')}.`, '',
  item.website_url && `Website: ${item.website_url}`, `Digivated page: ${item.page_url}`, `Category: ${item.category}`,
  item.maker && `Maker: ${item.maker.name}, ${item.maker.page_url}`, `Launched: ${item.launched_at.slice(0, 10)}`, '',
  item.description && '## About\n\n' + item.description, '',
  item.reviews.length > 0 && '## Reviews\n\n' + item.reviews.map(review => `${review.author || 'A maker'}, ${review.rating} of 5, ${review.date}\n${quote(review.text)}`).join('\n\n'),
]);
export const boardText = (today, all) => lines([
  '# The Floor', '', today.products.length > 0 ? '## Today\n\n' + today.products.map(item => `${item.position}. ${item.name}, ${count(item.points_today, 'point')} today. ${item.tagline} ${item.page_url}`).join('\n') : 'No points yet today. The board starts over at midnight UTC.', '',
  '## All-time\n\n' + all.products.map(item => `${item.position}. ${item.name}, ${count(item.points, 'point')}. ${item.tagline} ${item.page_url}`).join('\n'),
]);
export const threadText = item => lines([
  '# ' + item.title, '', `By ${item.author} in ${item.forum_name}, ${String(item.created_at).slice(0, 10)}. ${count(item.upvotes, 'upvote')}.`, '', item.body, '',
  item.replies.length > 0 && '## Replies\n\n' + item.replies.map(reply => `${reply.author}${reply.reply_to ? ` to ${reply.reply_to}` : ''}, ${String(reply.date).slice(0, 10)} (reply id ${reply.id})\n${quote(reply.text)}`).join('\n\n'), '', item.page_url,
]);
export const makerText = item => lines([
  '# ' + item.name, '', item.headline, item.bio, item.building && 'Building ' + item.building, item.skills.length > 0 && 'Skills: ' + item.skills.join(', '), '',
  item.website_url && 'Website: ' + item.website_url, 'Profile: ' + item.page_url, '',
  item.products.length > 0 && '## Products on Digivated\n\n' + item.products.map(product => `${product.name}: ${product.tagline} Rank ${product.rank}. ${product.page_url}`).join('\n\n'),
]);
export const newsText = item => lines(['# ' + item.headline, '', item.summary, '', item.details, '', item.why_it_matters && '## Why it matters\n\n' + item.why_it_matters, '', `Source: ${item.source}${item.source_url ? ', ' + item.source_url : ''}`, `Published: ${item.published_at}`, item.page_url]);
export const helpText = item => lines(['# ' + item.title, '', item.text, '', item.page_url]);
const toolText = item => lines(['# ' + item.name, '', `In ${item.category}, from Digivated’s list of useful tools.`, item.url, '', '## Similar tools\n\n' + item.others.map(other => `${other.name}: ${other.url}`).join('\n'), '', item.page_url]);

const OPEN = {
  async product(ctx, key) { const item = await productDetails(ctx, key); return { title: item.name, text: productText(item), url: item.page_url, metadata: { website: item.website_url || '', category: item.category, rank: String(item.rank), points: String(item.points) } }; },
  async maker(ctx, key) { const item = await makerDetails(ctx, key); return { title: item.name, text: makerText(item), url: item.page_url, metadata: { products: String(item.products.length) } }; },
  async thread(ctx, key) { const item = await threadDetails(ctx, key); return { title: item.title, text: threadText(item), url: item.page_url, metadata: { forum: item.forum, author: item.author, created_at: item.created_at } }; },
  async news(ctx, key) { const item = await newsDetails(ctx, key); return { title: item.headline, text: newsText(item), url: item.page_url, metadata: { source: item.source, source_url: item.source_url || '', published_at: item.published_at } }; },
  async help(_ctx, key) { const item = helpDetails(key); return { title: item.title, text: helpText(item), url: item.page_url, metadata: {} }; },
  async tool(_ctx, key) { const item = toolDetails(key); return { title: item.name, text: toolText(item), url: item.url, metadata: { category: item.category, listed_on: item.page_url } }; },
};
/** Opens anything search returned. A pasted Digivated address works too. */
export async function openItem(ctx, id) {
  const text = String(id || '').trim();
  const page = /^https?:\/\/(?:www\.)?digivated\.com\/(p|threads|creator|@)(?:\/|\?id=)?([\w-]{1,100})/i.exec(text);
  const [type, key] = page ? [{ p: 'product', threads: 'thread' }[page[1].toLowerCase()] || 'maker', page[2]] : [text.slice(0, text.indexOf(':')), text.slice(text.indexOf(':') + 1)];
  if (!Object.hasOwn(OPEN, type) || !key) throw new ApiError(400, 'That is not an id from search.', 'Ids look like product:orbit, thread:how-we-launched or help:price. Use search to find one.');
  return { id: page ? `${type}:${key}` : text, ...await OPEN[type](ctx, key) };
}
