// The files AI agents and programs look for at fixed addresses: what the servers are, the API in full, the catalogs, the
// skills and the guides. scripts/build-ai-files.mjs writes them after the pages, so they always say what the code does.
import { createHash } from 'node:crypto';
import { agentFiles } from '../../src/data/agent-files.mjs';
import { skills } from '../../src/data/agent-skills.mjs';
import { MCP_URL } from '../../src/data/ai-connect.mjs';
import { pricingText } from '../../src/data/ai-guide.mjs';
import { API_URL } from '../../src/data/api-basics.mjs';
import { resourceGroups, resourceLinkCount } from '../../src/data/link-resources.mjs';
import { LAUNCH_LINK } from '../../src/lib/launch-link.mjs';
import { link, SITE } from './data.mjs';
import { authGuide, connectGuide, homeGuide, referenceGuide } from './guides.mjs';
import { API_VERSION, SANDBOX, TEST_KEY } from './limits.mjs';
import { openapi } from './openapi.mjs';
import { DOCS_SERVER, PROTOCOLS, SERVER } from './server.mjs';
import { GROUPS, toolByName, TOOLS } from './tools.mjs';

const REPOSITORY = 'https://github.com/techwrkn/Digivated';
const json = value => JSON.stringify(value, null, 2) + '\n';
const lines = (...parts) => parts.flat(9).filter(part => part !== false).join('\n') + '\n';
const listed = value => new Intl.NumberFormat('en-US').format(value);

/** One MCP server for apps that want to know what it is before they connect. */
const card = (name, server, url) => ({
  $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
  name: 'com.digivated/' + name, version: server.version, title: server.title, description: server.description, websiteUrl: server.websiteUrl,
  repository: { url: REPOSITORY, source: 'github', subfolder: 'server/mcp' }, icons: server.icons,
  remotes: [{ type: 'streamable-http', url, supportedProtocolVersions: PROTOCOLS }],
});
export const serverCard = () => card('mcp', SERVER, MCP_URL);
export const docsCard = () => card('docs', DOCS_SERVER, MCP_URL + '/docs');

const skillPath = name => `/.well-known/agent-skills/${name}/SKILL.md`;
const ASKS = {
  'launch-on-digivated': ['Launch my product on Digivated', 'List my app somewhere for free and get its first visitors'],
  'grow-on-digivated': ['How do I climb the Digivated leaderboard?', 'Review how my Digivated listing did this week'],
  'install-digivated-badge': ['Add the Digivated badge to my website', 'Get 30 points and a dofollow link for my product'],
};
/** Everything here in one list. The same document answers at both well-known addresses. */
export function catalog() {
  const entry = (name, kind, type, url, displayName, description, version, tags, capabilities, representativeQueries) => ({
    identifier: `urn:air:digivated.com:${name}:${kind}`, type, url: link(url), displayName, description, ...(version ? { version } : {}), tags, ...(capabilities ? { capabilities } : {}), representativeQueries,
    publisher: { identifier: 'digivated.com', displayName: 'Digivated', identityType: 'dns' },
    extensions: { 'https://ai-catalog.org/extensions/policy-urls': { privacyPolicyUrl: link('/privacy'), termsOfServiceUrl: link('/terms') } },
    trustManifests: [{ contributor: SITE, provenance: [{ relation: 'publishedFrom', sourceId: REPOSITORY }] }],
  });
  return {
    specVersion: '0.9',
    host: { displayName: 'Digivated', identifier: 'digivated.com', documentationUrl: link('/developers'), logoUrl: link('/digivated-icon-512.png') },
    entries: [
      entry('digivated', 'mcp', 'application/mcp-server-card+json', '/mcp/server-card', SERVER.title, 'Search indie products, makers, threads and news, follow the live leaderboard, and launch and grow your own products after a sign-in.', SERVER.version,
        ['product launch', 'indie products', 'leaderboard', 'startups', 'marketing'], TOOLS.map(tool => tool.name),
        ['Find indie AI tools for a small team', 'Who is leading Digivated today?', 'Launch my product on Digivated', 'What does it take to reach rank 1 on The Floor?', 'How did my products do this week?']),
      entry('docs', 'mcp', 'application/mcp-server-card+json', '/mcp/docs/server-card', DOCS_SERVER.title, 'Look up how launching, points, pricing, the badge, the MCP server and the API work. Read only, with no sign-in.', DOCS_SERVER.version,
        ['documentation', 'help', 'pricing', 'api reference'], ['search_docs', 'read_doc'], ['How much does it cost to launch on Digivated?', 'How do I connect Digivated to Claude or ChatGPT?', 'How do I sign a maker in to the Digivated API?']),
      entry('digivated', 'api', 'application/openapi+json', '/openapi.json', 'Digivated API', 'The same tools as plain JSON addresses for your own code. Reading what is public needs no key.', API_VERSION,
        ['rest api', 'openapi', 'indie products', 'leaderboard'], null, ['Get today’s leaderboard as JSON', 'Search indie products from my own code', 'Read news for indie makers through an API']),
      ...skills.map(skill => entry(skill.name, 'skill', 'application/agent-skills+md', skillPath(skill.name), skill.title, skill.description, null, ['agent skill', 'product launch'], null, ASKS[skill.name])),
    ],
  };
}

/** The API for programs that look for it by RFC 9727. */
const apiCatalog = () => ({ linkset: [
  { anchor: link('/.well-known/api-catalog'), item: [{ href: API_URL }, { href: MCP_URL }] },
  { anchor: API_URL, 'service-desc': [{ href: link('/openapi.json'), type: 'application/json' }], 'service-doc': [{ href: link('/developers/api'), type: 'text/html' }, { href: link('/developers/api.md'), type: 'text/markdown' }], 'terms-of-service': [{ href: link('/terms'), type: 'text/html' }] },
  { anchor: MCP_URL, 'service-desc': [{ href: link('/mcp/server-card'), type: 'application/mcp-server-card+json' }], 'service-doc': [{ href: link('/developers/mcp'), type: 'text/html' }, { href: link('/developers/mcp.md'), type: 'text/markdown' }] },
] });
const skillIndex = () => ({
  $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
  skills: skills.map(skill => ({ name: skill.name, type: 'skill-md', description: skill.description, url: skillPath(skill.name), digest: 'sha256:' + createHash('sha256').update(skill.text).digest('hex') })),
});

const feed = (path, type) => `  <url>\n    <loc>${link(path)}</loc>\n    <sf:contentType>structuredData/${type}</sf:contentType>\n  </url>`;
const schemaMap = () => lines('<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:sf="http://schema.org/schemas/schemafeed/0.1">',
  feed('/products/feed.jsonl', 'schema.org'), feed('/news/feed.xml', 'rss'), '</urlset>');

const developerIndex = () => lines(
  '# Digivated for developers', '', '> Digivated’s MCP server and API, for AI apps, agents and your own code. Reading everything public needs no key. Acting for a maker needs their sign-in or a personal key.', '', `To build without an account, use the sandbox: the same API at ${SANDBOX.api} and the same MCP server at ${SANDBOX.mcp}, with no key. Sending \`${TEST_KEY}\` as the key to the normal addresses does the same. You act as a made-up maker, and nothing is saved: [test mode](${link('/developers/api#sandbox')}).`, '',
  '## Guides', '', `- [Where to start](${link('/developers.md')}): The first request, and agents with the AI SDK, OpenAI or Claude.`, `- [Connect an AI app](${link('/developers/mcp.md')}): Claude, ChatGPT, Cursor, VS Code and every other app, step by step.`,
  `- [API reference](${link('/developers/api.md')}): Every address with its fields, an example and a real answer.`, `- [Signing in](${link('/auth.md')}): OAuth and personal keys for apps and agents.`, `- [Prices](${link('/pricing.md')}): What launching costs. The MCP server and the API are free.`, '',
  '## Addresses', '', `- [MCP server](${MCP_URL}): ${TOOLS.length} tools. Add this address to an AI app.`, `- [Documentation MCP server](${MCP_URL}/docs): Search and read these pages, with no sign-in.`, `- [MCP server without payments](${MCP_URL}/no-payments): The same tools with no prices or payment links, for places where nothing may be bought from a chat.`, `- [API](${API_URL}): Lists every address it has.`, `- [API sandbox](${SANDBOX.api}): The same addresses in test mode, without a key.`, `- [MCP sandbox](${SANDBOX.mcp}): The same tools in test mode, without a sign-in.`, `- [Launch links](${link('/developers/api#launch-link')}): ${LAUNCH_LINK} opens the launch form filled in, without a key or a connection.`, '',
  '## Files', '', agentFiles.map(([path, about]) => `- [${path}](${link(path)}): ${about}`), '',
  GROUPS.map(group => [`## ${group.title}`, '', group.tools.map(name => `- [${name}](${link('/developers/api#' + name)}): ${toolByName.get(name).description}`), '']),
).trimEnd() + '\n';

const toolIndex = () => lines(
  '# AI tools directory', '', `> ${listed(resourceLinkCount)} tools and sites picked by hand for indie makers, in ${resourceGroups.length} categories. These are tools to use. Products launched on Digivated are in the [product directory](${link('/products.md')}).`, '',
  '## Categories', '', resourceGroups.map(group => `- [${group.title}](${link(`/tools/${group.slug}.md`)}): ${group.links.length} sites, such as ${group.links.slice(0, 4).map(item => item.label).join(', ')}.`), '',
  '## Free launch tools', '', `- [Ten tools for a launch](${link('/tools.md')}): Page audit, launch calculator, tagline studio and more.`, `- [Free launch dates](${link('/tools/launch-queue-tracker.md')}): When a free launch would go live.`,
);

/** Every file that does not depend on what is live right now, by its address. The Markdown copies of ordinary pages join them in the build. */
export function aiFiles() {
  const both = json(catalog());
  return {
    '/openapi.json': JSON.stringify(openapi()) + '\n',
    '/server-card': json(serverCard()), '/mcp/server-card': json(serverCard()), '/.well-known/mcp/server-card.json': json(serverCard()), '/mcp/docs/server-card': json(docsCard()),
    '/.well-known/ai-catalog.json': both, '/.well-known/ard.json': both, '/.well-known/api-catalog': json(apiCatalog()),
    '/.well-known/agent-skills/index.json': json(skillIndex()), ...Object.fromEntries(skills.map(skill => [skillPath(skill.name), skill.text])),
    '/schemamap.xml': schemaMap(), '/developers/llms.txt': developerIndex(), '/tools/llms.txt': toolIndex(),
    '/auth.md': authGuide(), '/pricing.md': pricingText(), '/developers.md': homeGuide(), '/developers/mcp.md': connectGuide(), '/developers/api.md': referenceGuide(), '/tool-directory.md': toolIndex(),
  };
}
