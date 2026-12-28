// The documentation AI apps can search and read: how Digivated works, what it costs, and how to connect and build.
import { guideText, pricingText } from '../../src/data/ai-guide.mjs';
import { ApiError, help, link, scorer } from './data.mjs';
import { helpText } from './text.mjs';
import { TOOLS } from './tools.mjs';

const about = tool => `# ${tool.name}\n\n${tool.description}\n\n${tool.scope ? `Needs a sign-in with ${tool.scope}.` : 'Works without a sign-in.'} In the API it is ${tool.rest[0]} /api/v1${tool.rest[1]}.\n`;
let made;
export const docs = () => made ??= [
  { id: 'guide', title: 'How Digivated works', path: '/how-to-launch', summary: 'Launching, ranking, points, the badge and links in one page.', text: guideText },
  { id: 'pricing', title: 'Digivated pricing', path: '/pricing', summary: 'What is free and what each paid option costs.', text: pricingText },
  ...help.map(item => ({ id: item.id, title: item.title, path: item.path, summary: item.text, text: () => helpText({ ...item, page_url: link(item.path) }) })),
  ...TOOLS.map(tool => ({ id: tool.name, title: tool.name, path: '/developers/api#' + tool.name, summary: tool.description, text: () => about(tool) })),
];

export function findDocs({ query, limit = 8 }) {
  const judge = scorer(query);
  const found = docs().map(item => ({ item, score: judge({ title: item.title.replaceAll('_', ' '), line: item.summary, body: item.summary === item.text ? '' : item.text() }) })).filter(row => row.score).sort((a, b) => b.score - a.score);
  return { results: found.slice(0, limit).map(({ item }) => ({ id: item.id, title: item.title, url: link(item.path), summary: item.summary.length > 200 ? item.summary.slice(0, 199).trimEnd() + '…' : item.summary })) };
}
export function readDoc(id) {
  const found = docs().find(item => item.id === id);
  if (!found) throw new ApiError(404, 'There is no documentation page with that id.', 'Use search_docs to find one.');
  return { id, title: found.title, url: link(found.path), text: found.text() };
}
