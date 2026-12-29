import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import sharp from 'sharp';
import { NO_PAYMENTS } from '../server/mcp/limits.mjs';
import { noPayments } from '../server/mcp/no-payments.mjs';
import { serverMetadata } from '../server/mcp/oauth.mjs';
import { OFFER } from '../server/mcp/offers.mjs';
import { SERVER } from '../server/mcp/server.mjs';
import { chatgptFiles, pluginFiles } from '../scripts/build-plugins.mjs';
import { plainSkills, skills } from '../src/data/agent-skills.mjs';
import { LOGIN_URL, MCP_URL, pluginCommands } from '../src/data/ai-connect.mjs';
import { listing } from '../src/data/app-listing.mjs';

const root = new URL('../', import.meta.url), files = pluginFiles(), read = path => JSON.parse(files[path]), IN = 'plugins/digivated/';
const upload = chatgptFiles(), { extensions: { 'com.openai': shop }, ...sheet } = JSON.parse(upload['plugin.json']);

test('the plugin in the repository is the one the builder writes', async () => {
  for (const [path, body] of Object.entries(files)) {
    const kept = await readFile(new URL(path, root)).catch(() => null);
    assert.ok(kept && Buffer.compare(kept, Buffer.from(body)) === 0, `${path} is out of date. Run node scripts/build-plugins.mjs`);
  }
  const kept = (await readdir(new URL('plugins/', root), { recursive: true, withFileTypes: true })).filter(item => item.isFile()).length;
  assert.equal(kept, Object.keys(files).filter(path => path.startsWith('plugins/')).length, 'there is a file that the builder does not know');
});

test('every app finds the same plugin, the same server and the same skills', () => {
  const claude = read(IN + '.claude-plugin/plugin.json'), cursor = read(IN + '.cursor-plugin/plugin.json'), open = read(IN + 'plugin.json');
  for (const one of [claude, cursor, open, sheet]) assert.deepEqual([one.name, one.version, one.description], ['digivated', SERVER.version, listing.line]);
  assert.deepEqual(claude.mcpServers, { digivated: { type: 'http', url: MCP_URL } });
  assert.deepEqual(cursor.mcpServers, { digivated: { url: LOGIN_URL } });
  assert.deepEqual(read(IN + 'mcp.json').mcpServers, { digivated: { type: 'streamable-http', url: MCP_URL } });
  for (const path of ['.claude-plugin/marketplace.json', '.cursor-plugin/marketplace.json']) {
    const list = read(path);
    assert.deepEqual([list.name, list.plugins.map(item => [item.name, item.source])], ['digivated', [['digivated', './plugins/digivated']]]);
  }
  for (const command of Object.values(pluginCommands)) assert.match(command, /^\w+ plugin marketplace add techwrkn\/Digivated\n\w+ plugin (?:add|install) digivated@digivated$/);
  for (const [list, all, folder] of [[skills, files, IN], [plainSkills, upload, '']]) for (const skill of list) {
    const text = all[`${folder}skills/${skill.name}/SKILL.md`], [, name, about] = /^---\nname: ([a-z0-9-]{1,64})\ndescription: (.{40,1024})\n/.exec(text);
    assert.deepEqual([name, text], [skill.name, skill.text]);
    assert.ok(!about.includes(': '), `${name}: a colon would need quotes`);
  }
  // Claude's directory shows the README as the listing and wants a licence.
  assert.ok(files[IN + 'README.md'].replace(/```[\s\S]*?```/g, '').split(/\s+/).length > 150);
  for (const one of [claude, cursor, open, sheet]) assert.equal(one.license, 'MIT');
  assert.match(files[IN + 'LICENSE'], /^MIT License\n\nCopyright \(c\) 2026 Digivated\n\nPermission is hereby granted, free of charge,/);
  assert.equal(upload.LICENSE, files[IN + 'LICENSE']);
});

test('the package for ChatGPT’s directory keeps to its rules', async () => {
  const { interface: shown, review, publication } = shop, { auth } = JSON.parse(upload['mcp.json']).mcpServers.digivated.extensions['com.openai'];
  const at = (text, most, name) => assert.ok(text.length > 0 && text.length <= most && text === text.trim(), `${name} is ${text.length} long`);
  at(shown.displayName, 30, 'displayName'); at(shown.shortDescription, 30, 'shortDescription'); at(shown.longDescription, 4000, 'longDescription'); at(shown.developerName, 80, 'developerName');
  assert.ok(['Productivity', 'Creativity', 'Developer Tools', 'Business & Operations', 'Data & Analytics', 'Communication', 'Education & Research', 'Security', 'Finance', 'Healthcare', 'Travel', 'Entertainment', 'Other'].includes(shown.category));
  assert.ok(shown.capabilities.length <= 20 && sheet.keywords.length <= 25);
  for (const text of shown.capabilities) at(text, 120, text);
  assert.ok(shown.defaultPrompt.length <= 3 && new Set(shown.defaultPrompt).size === shown.defaultPrompt.length);
  for (const text of shown.defaultPrompt) { at(text, 128, text); assert.ok(!text.includes('@')); }
  for (const key of ['websiteURL', 'supportURL', 'privacyPolicyURL', 'termsOfServiceURL']) assert.match(shown[key], /^https:\/\/digivated\.com(?:\/[a-z]+)?$/);
  const icon = await sharp(upload['assets/icon.png']).metadata();
  assert.ok(icon.format === 'png' && icon.width === icon.height && icon.width >= 48);
  assert.deepEqual([shown.composerIcon, shown.logo], ['./assets/icon.png', './assets/icon.png']);
  // The colour has to stand out on both of ChatGPT's backgrounds.
  const light = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b + .05; };
  assert.ok(light('#ffffff') / light(shown.brandColor) >= 2 && light(shown.brandColorDark) / light('#212121') >= 2);

  assert.deepEqual(Object.keys(JSON.parse(upload['mcp.json']).mcpServers), ['digivated']);
  assert.equal(JSON.parse(upload['mcp.json']).mcpServers.digivated.url, NO_PAYMENTS);
  assert.deepEqual([auth.type, auth.authorizationUrl, auth.tokenUrl, auth.client.mode, auth.baseScopes], ['mixed', serverMetadata.authorization_endpoint, serverMetadata.token_endpoint, 'cimd', serverMetadata.scopes_supported]);

  assert.deepEqual([review.test_cases.positive.length, review.test_cases.negative.length, review.commerce], [5, 3, false]);
  for (const item of review.test_cases.positive) for (const name of item.tools_triggered.split(', ')) assert.ok(noPayments.toolByName.has(name), name);
  for (const item of [...review.test_cases.positive, ...review.test_cases.negative]) for (const text of Object.values(item)) at(text, 600, text);
  assert.ok(Array.isArray(publication.countries) && publication.release_notes);

  // Nothing is sold, promised or compared, and the name says nothing about how it works.
  const { commerce: _commerce, commerce_description: _why, test_cases: cases } = review;
  const said = JSON.stringify([sheet, shown, publication, cases.positive, Object.entries(upload).filter(([path]) => path.endsWith('.md'))]).replace('No price and no payment link appears.', '');
  assert.equal(OFFER.exec(said)?.[0], undefined);
  assert.doesNotMatch(JSON.stringify(shown), /\b(?:free|best|leading platform|number one|guarantee\w*|unlimited|MCP|ChatGPT|OpenAI|Claude)\b|[•·—]/i);
  assert.doesNotMatch(Object.values(upload).filter(body => typeof body === 'string').join('\n'), /digivated\.com\/mcp(?!\/no-payments)|test_credentials|reviewer_instructions/);
});
