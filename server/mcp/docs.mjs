// The documentation AI apps can search and read: how Digivated works, what it costs, and how to connect and build.
import { guideText, pricingText } from '../../src/data/ai-guide.mjs';
import { connectApps } from '../../src/data/ai-connect.mjs';
import { basics } from '../../src/data/api-basics.mjs';
import { ApiError, line, link } from './data.mjs';
import { appGuide, authGuide, homeGuide, partGuide, toolGuide, toolItems } from './guides.mjs';
import { finder, help } from './help.mjs';
import { helpText } from './text.mjs';

let made;
export const docs = () => made ??= [
  { id: 'guide', title: 'How Digivated works', path: '/how-to-launch', summary: 'Launching, ranking, points, the badge and links in one page.', text: guideText },
  { id: 'pricing', title: 'Digivated pricing', path: '/pricing', summary: 'What is free and what each paid option costs.', text: pricingText },
  { id: 'developers', title: 'Digivated API and MCP server', path: '/developers', summary: 'Where to start with your own code or agent, with examples for OpenAI, Claude and the AI SDK.', text: homeGuide },
  { id: 'auth', title: 'Signing in to Digivated', path: '/auth.md', summary: 'OAuth for apps and agents: discover, register, ask the maker, exchange the code, refresh and revoke.', text: authGuide },
  ...connectApps.map(app => ({ id: 'connect-' + app.id, title: `Connect Digivated to ${app.id === 'other' ? 'any other app' : app.name}`, path: '/developers/mcp#' + app.id, summary: `How to add Digivated’s MCP server to ${app.id === 'other' ? 'an app that is not listed, with or without a key' : app.name}. Where it works: ${app.where}.`, text: () => appGuide(app) })),
  ...basics.map(part => ({ id: 'api-' + part.id, title: `Digivated API: ${part.title}`, path: '/developers/api#' + part.id, summary: part.text[0].replace(/[`*]/g, ''), text: () => partGuide(part) + '\n' })),
  ...help.filter(item => !item.path.startsWith('/developers/api#')).map(item => ({ id: item.id, title: item.title, path: item.path, summary: item.text, text: () => helpText({ ...item, page_url: link(item.path) }) })),
  ...toolItems().map(item => ({ id: item.name, title: item.name, path: '/developers/api#' + item.name, summary: item.about, text: () => toolGuide(item) + '\n' })),
];

/** The pages an app shows as a list. The smaller answers and the tools are found by searching. */
export const mainDocs = () => docs().filter(item => !/^(?:guide|brand|products|ai)-|_/.test(item.id) && !['search', 'fetch', 'whoami'].includes(item.id));

let find;
export function findDocs({ query, limit = 8 }) {
  find ??= finder(docs().map(item => ({ ...item, title: item.title.replaceAll('_', ' '), text: `${item.summary}\n${item.text()}`, page: item })), ['guide', 'developers', 'pricing']);
  return { results: find(query).slice(0, limit).map(({ item: { page: item } }) => ({ id: item.id, title: item.title, url: link(item.path), summary: line(item.summary, 200) })) };
}
export function readDoc(id) {
  const found = docs().find(item => item.id === id);
  if (!found) throw new ApiError(404, 'There is no documentation page with that id.', 'Use search_docs to find one.');
  return { id, title: found.title, url: link(found.path), text: found.text() };
}
