import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { SANDBOX, TEST_KEY } from '../server/mcp/limits.mjs';
import { toolByName } from '../server/mcp/tools.mjs';
import { agentCode } from '../src/data/agent-code.mjs';
import { basics, errorCodes } from '../src/data/api-basics.mjs';
import { connectApps, connectText, LOGIN_URL, mainAction, MCP_URL, pluginCommands } from '../src/data/ai-connect.mjs';
import answers from '../src/data/api-examples.json' with { type: 'json' };
import { openapi } from '../server/mcp/openapi.mjs';
import { aiMark } from '../src/lib/ai-marks.mjs';
import { codeFor, LANGUAGES, tint } from '../src/lib/api-code.mjs';
import { operationGroups } from '../src/lib/api-operations.mjs';
import { inline } from '../src/lib/inline-markdown.mjs';
import { aiApps } from './helpers/ai-apps.mjs';

const operations = operationGroups().flatMap(group => group.operations);

test('every app on the connect page has a logo, clear steps and an address that works', () => {
  assert.equal(new Set(connectApps.map(app => app.id)).size, connectApps.length);
  for (const app of connectApps) {
    assert.match(aiMark(app.mark), /^<svg /, app.name);
    assert.ok([MCP_URL, LOGIN_URL].includes(app.address), app.name);
    assert.equal(app.steps.length, 3, app.name);
    for (const words of [app.name, app.where, app.note || '', ...app.steps]) assert.doesNotMatch(words, /[•·]/, app.name);
    for (const words of [app.note || '', ...app.steps]) assert.doesNotMatch(inline(words), /\*\*|\]\(|`/, `${app.name} has Markdown that is not drawn: ${words}`);
    const main = mainAction(app);
    assert.ok(main.label && (main.href || main.copy), app.name);
    // Whatever a person copies or presses names Digivated's own server, and the one this app needs.
    const said = [main.copy, app.command, ...(app.code || []).filter(item => !item.plugin).map(item => item.text)].filter(Boolean);
    for (const text of said) assert.ok(text.includes(app.address) && !text.replaceAll(app.address, '').includes('digivated.com'), `${app.name}: ${text}`);
    for (const item of app.code || []) if (item.lang === 'json') assert.doesNotThrow(() => JSON.parse(item.text), `${app.name}: ${item.title}`);
    assert.ok(connectText(app).includes(app.address), app.name);
    // zsh, the shell on every Mac, reads a bare question mark as a pattern and refuses the command.
    if (app.command?.includes('?')) assert.match(app.command, /"[^"]*\?[^"]*"/, app.name);
  }
  assert.deepEqual(connectApps.flatMap(app => (app.code || []).filter(item => item.plugin).map(item => [app.id, item.text])), [['claude-code', pluginCommands.claude], ['codex', pluginCommands.codex]]);
});

test('a one-press link carries the right name and address', () => {
  const go = id => new URL(connectApps.find(app => app.id === id).go.href), json = text => JSON.parse(text), packed = text => json(atob(text));
  assert.equal(go('claude').searchParams.get('connectorUrl'), MCP_URL);
  assert.equal(go('claude').searchParams.get('connectorName'), 'Digivated');
  assert.deepEqual(packed(go('cursor').searchParams.get('config')), { url: LOGIN_URL });
  assert.deepEqual(json(decodeURIComponent(connectApps.find(app => app.id === 'vscode').go.href.replace('vscode:mcp/install?', ''))), { name: 'digivated', type: 'http', url: MCP_URL });
  assert.deepEqual(packed(go('replit').searchParams.get('mcp')), { displayName: 'Digivated', baseUrl: LOGIN_URL });
  assert.equal(go('goose').searchParams.get('url'), LOGIN_URL);
  assert.deepEqual(json(go('kiro').searchParams.get('config')), { url: LOGIN_URL });
});

test('the reference shows every address with an answer that has the shape it promises', () => {
  assert.deepEqual(operations.map(item => item.name).sort(), [...toolByName.keys()].sort());
  for (const item of operations) {
    const answer = answers[item.name], fits = toolByName.get(item.name).output.safeParse(answer);
    assert.ok(fits.success, `${item.name}: ${JSON.stringify(fits.error?.issues?.slice(0, 3))}. Run scripts/build-api-examples.mjs`);
    for (const field of item.fields) assert.ok(field.about, `${item.name} does not explain ${field.name}`);
    for (const field of item.fields) if (field.needed) assert.ok(item.path.includes(`{${field.name}}`) || Object.hasOwn(item.request.query || item.request.body || {}, field.name), `the ${item.name} example leaves out ${field.name}`);
  }
  // Every code that stands for an HTTP status is in the table.
  for (const status of [400, 401, 403, 404, 405, 409, 410, 413, 415, 422, 429, 503]) assert.ok(errorCodes.some(([number]) => number === status), String(status));
  for (const reply of Object.values(openapi().components.responses)) assert.ok(errorCodes.some(([, code]) => code === reply.content['application/json'].example.error.code), reply.description);
  assert.equal(new Set(basics.map(part => part.id)).size, basics.length);
});

test('every example is code that runs in its language', () => {
  const requests = [...operations.map(item => item.request), ...basics.flatMap(part => part.code?.request || [])];
  const written = Object.fromEntries(Object.keys(LANGUAGES).map(language => [language, requests.map(request => codeFor(language, request))]));
  for (const code of written.js) assert.doesNotThrow(() => new Function(`return async () => {\n${code}\n}`), code);
  const shell = spawnSync('bash', ['-n'], { input: written.curl.join('\n\n') });
  assert.equal(shell.status, 0, String(shell.stderr));
  const python = spawnSync('python3', ['-c', 'import ast, json, sys\nfor code in json.load(sys.stdin): ast.parse(code)'], { input: JSON.stringify(written.python) });
  if (!python.error) assert.equal(python.status, 0, String(python.stderr));
  for (const item of operations) for (const language of Object.keys(LANGUAGES)) {
    const code = codeFor(language, item.request);
    assert.equal(code.includes('DIGIVATED_KEY'), Boolean(item.scope), `${item.name} in ${language}`);
    assert.equal(/idempotency-key/i.test(code), item.method !== 'GET', `${item.name} in ${language}`);
  }
  // The first test runs as it is, because the sandbox needs no key. A key that everyone may use is written out.
  const { request, text } = basics.find(part => part.id === 'sandbox').code;
  assert.equal(text, codeFor('curl', request));
  for (const language of Object.keys(LANGUAGES)) {
    assert.ok(codeFor(language, request).includes(SANDBOX.api + request.path) && !/Bearer/.test(codeFor(language, request)), language);
    assert.match(codeFor(language, { ...request, sandbox: false, key: TEST_KEY }), new RegExp(`Bearer ${TEST_KEY}(?!\\w)`));
  }
  assert.equal(tint('{ "name": "<b>" }'), '{ "name": <i>"&lt;b&gt;"</i> }');
});

test('the examples for agents are valid, and the one without a model really runs', { skip: !process.env.DIGIVATED_TEST_REDIS_PORT }, async t => {
  for (const item of agentCode) {
    const checked = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: item.text });
    assert.equal(checked.status, 0, item.name + ': ' + checked.stderr);
    assert.ok(item.text.includes(`'${MCP_URL}'`), item.name);
    assert.match(item.text, /\/\/ .*process\.env\.DIGIVATED_KEY/, item.name + ' does not show where a key goes');
  }
  const app = await aiApps({ redisDb: 8 });
  t.after(() => app.close());
  const said = [], load = name => import(name), Run = Object.getPrototypeOf(async () => {}).constructor;
  const code = agentCode.find(item => item.id === 'mcp').text.replace(MCP_URL, app.url + '/mcp').replace(/^import (\{[^}]+\}) from ('[^']+');$/gm, 'const $1 = await load($2);');
  await new Run('load', 'console', code)(load, { log: (...words) => said.push(...words) });
  assert.equal(said[0], toolByName.size);
  assert.equal(said[1].products[0].slug, 'tidepool');
});
