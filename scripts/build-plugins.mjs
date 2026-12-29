// Writes plugins/digivated, the plugin for Claude Code, Codex, Cursor and every app that reads Agent Plugins, and the lists
// that let those apps find it. Run it after changing a skill or the listing:
//   node scripts/build-plugins.mjs
// ChatGPT's directory takes an upload instead. It allows no buying in a chat, so that package uses the server without
// payments. It is not kept here, because apps would find its skills next to the full ones. This writes it to a folder to zip:
//   node scripts/build-plugins.mjs --chatgpt <folder>
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NO_PAYMENTS } from '../server/mcp/limits.mjs';
import { serverMetadata } from '../server/mcp/oauth.mjs';
import { SERVER } from '../server/mcp/server.mjs';
import { plainSkills, skills } from '../src/data/agent-skills.mjs';
import { LOGIN_URL, MCP_URL, pluginCommands } from '../src/data/ai-connect.mjs';
import { SCOPES } from '../src/data/ai-apps.mjs';
import { listing, review } from '../src/data/app-listing.mjs';

const SITE = 'https://digivated.com', REPOSITORY = 'https://github.com/techwrkn/Digivated';
const root = fileURLToPath(new URL('..', import.meta.url)), icon = await readFile(root + 'public/digivated-icon-512.png');
const json = value => JSON.stringify(value, null, 2) + '\n';
const about = { name: 'digivated', version: SERVER.version, description: listing.line, author: { name: 'Digivated', url: SITE }, homepage: SITE + '/developers/mcp', repository: REPOSITORY, license: 'MIT', keywords: listing.keywords };
const manifest = more => json({ $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', ...about, ...more });
const servers = (url, more) => json({ $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json', mcpServers: { digivated: { type: 'streamable-http', url, ...more } } });
const instructions = list => Object.fromEntries(list.map(skill => [`skills/${skill.name}/SKILL.md`, skill.text]));
const within = (folder, files) => Object.fromEntries(Object.entries(files).map(([path, body]) => [`${folder}/${path}`, body]));

const readme = `# Digivated

${listing.line}

The plugin connects your app to Digivated’s own MCP server at \`${MCP_URL}\` and adds three skills that show it how to do a job well:

${skills.map(skill => `- **${skill.title}** (\`${skill.name}\`)`).join('\n')}

You can look things up without an account. Launching, editing, posting and your own numbers need a sign-in, which your app opens when it is first needed. You choose there what the app may do, and you can disconnect it at any time in your dashboard. A launch is previewed before it is submitted, and nothing is ever paid from a chat.

## Install

For Claude Code, run this in your terminal:

\`\`\`bash
${pluginCommands.claude}
\`\`\`

For Codex:

\`\`\`bash
${pluginCommands.codex}
\`\`\`

For Claude, ChatGPT, Cursor, VS Code and every other app there is a button or a command at ${SITE}/developers/mcp.

## Try it

${listing.prompts.map(prompt => `- ${prompt}`).join('\n')}

## Help

Questions go to ${SITE}/contact. Digivated’s [privacy policy](${SITE}/privacy) and [terms](${SITE}/terms) apply when you use it.

## License

This plugin is open source under the [MIT License](LICENSE). That covers this folder, not the rest of the repository or the Digivated name and logo.
`;
// The standard text, word for word, so that people and programs recognise it.
const license = `MIT License

Copyright (c) 2026 Digivated

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

/** Everything the repository holds, by its path. */
export const pluginFiles = () => ({
  ...within('plugins/digivated', {
    'plugin.json': manifest(),
    'mcp.json': servers(MCP_URL),
    '.claude-plugin/plugin.json': json({ ...about, displayName: listing.name, privacyPolicyUrl: SITE + '/privacy', termsOfServiceUrl: SITE + '/terms', mcpServers: { digivated: { type: 'http', url: MCP_URL } } }),
    // Cursor only looks for a sign-in while it connects.
    '.cursor-plugin/plugin.json': json({ ...about, author: { name: about.author.name }, displayName: listing.name, logo: 'assets/icon.png', mcpServers: { digivated: { url: LOGIN_URL } } }),
    'README.md': readme, LICENSE: license, 'assets/icon.png': icon, ...instructions(skills),
  }),
  '.claude-plugin/marketplace.json': json({ name: 'digivated', description: listing.line, owner: { name: 'Digivated' }, plugins: [{ name: 'digivated', source: './plugins/digivated', description: listing.line }] }),
  '.cursor-plugin/marketplace.json': json({ name: 'digivated', owner: { name: 'Digivated' }, metadata: { description: listing.line }, plugins: [{ name: 'digivated', source: './plugins/digivated', description: listing.line }] }),
});

/** The package for ChatGPT's and Codex's directory. Its fields: developers.openai.com/plugins/deploy/submission */
export const chatgptFiles = () => ({
  'plugin.json': manifest({ extensions: { 'com.openai': {
    interface: {
      displayName: listing.name, shortDescription: listing.short, longDescription: listing.long, developerName: 'Digivated', category: listing.category, capabilities: listing.can,
      websiteURL: SITE, supportURL: SITE + '/contact', privacyPolicyURL: SITE + '/privacy', termsOfServiceURL: SITE + '/terms', defaultPrompt: listing.prompts,
      brandColor: listing.color, brandColorDark: listing.color, composerIcon: './assets/icon.png', logo: './assets/icon.png',
    },
    review: { test_cases: { positive: review.positive, negative: review.negative }, commerce: false, commerce_description: review.commerce },
    publication: { countries: [], release_notes: review.release },
  } } }),
  // Reading needs no sign-in, which is what "mixed" says. One sign-in asks for everything, and people can untick parts of it.
  'mcp.json': servers(NO_PAYMENTS, { extensions: { 'com.openai': { auth: { type: 'mixed', authorizationUrl: serverMetadata.authorization_endpoint, tokenUrl: serverMetadata.token_endpoint, client: { mode: 'cimd' }, baseScopes: Object.keys(SCOPES) } } } }),
  LICENSE: license, 'assets/icon.png': icon, ...instructions(plainSkills),
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [option, folder] = process.argv.slice(2);
  if (option && !(option === '--chatgpt' && folder)) throw new Error('Use it without options, or with --chatgpt and a new folder.');
  const files = option ? chatgptFiles() : pluginFiles(), place = option ? resolve(folder) : root;
  if (option) await mkdir(place);
  else await rm(join(root, 'plugins/digivated'), { recursive: true, force: true });
  for (const [path, body] of Object.entries(files)) { await mkdir(dirname(join(place, path)), { recursive: true }); await writeFile(join(place, path), body); }
  console.log(`${Object.keys(files).length} files in ${place}`);
}
