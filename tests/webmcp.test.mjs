import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { SEARCH_TYPES } from '../server/mcp/data.mjs';
import { openapi } from '../server/mcp/openapi.mjs';
import { CATEGORIES } from '../server/v2-store.mjs';
import { publicPagePaths } from '../src/data/public-pages.mjs';
import { readLaunchLink } from '../src/lib/launch-link.mjs';
import { livePage } from '../src/lib/markdown-pages.mjs';

const code = readFileSync(new URL('../public/webmcp.js', import.meta.url), 'utf8');
/** A page in a browser that has WebMCP, with the site's answers replaced by the ones a test gives. */
async function browser({ path = '/', answer = () => ({}), refuse = '', place = 'document' } = {}) {
  const tools = new Map(), asked = [], opened = [];
  const modelContext = {
    async registerTool(tool, { signal } = {}) {
      if (tool.name === refuse) throw new TypeError('Not allowed here.');
      tools.set(tool.name, tool);
      signal.addEventListener('abort', () => tools.delete(tool.name));
    },
  };
  const page = {
    document: place === 'document' ? { modelContext } : {}, navigator: place === 'navigator' ? { modelContext } : {}, URL, URLSearchParams, AbortController, AbortSignal, setTimeout: run => run(),
    location: { origin: 'https://digivated.com', pathname: path, assign: address => opened.push(address) },
    fetch: async (address, options) => {
      asked.push({ address, options });
      const { status = 200, ...body } = answer(address) || {};
      return { ok: status < 400, status, json: async () => body };
    },
  };
  vm.runInNewContext(code, page);
  await new Promise(resolve => setTimeout(resolve, 5));
  return { tools, asked, opened, run: async (name, input) => JSON.parse(JSON.stringify(await tools.get(name).execute(input))) };
}

test('a browser agent gets short, honest tools', async () => {
  const { tools } = await browser();
  assert.deepEqual([...tools.keys()], ['search_digivated', 'get_leaderboard', 'get_product', 'answer_question', 'get_launch_options', 'open_page', 'create_launch_draft', 'update_launch_draft']);
  for (const tool of tools.values()) {
    // The sizes Chrome suggests, and one way of naming: a verb first.
    assert.match(tool.name, /^(?:search|get|answer|open|create|update)_[a-z_]{1,22}$/);
    assert.ok(tool.title && tool.description.length >= 60 && tool.description.length <= 500, tool.name);
    assert.equal(tool.inputSchema.type, 'object');
    assert.equal(tool.inputSchema.additionalProperties, false);
    for (const name of tool.inputSchema.required || []) assert.ok(tool.inputSchema.properties[name], `${tool.name} needs ${name}`);
    for (const [name, field] of Object.entries(tool.inputSchema.properties)) assert.ok(name.length <= 30 && field.type && field.description.length > 10 && field.description.length <= 150, `${tool.name}.${name}`);
    assert.equal(tool.outputSchema.type, 'object');
    assert.ok(tool.outputSchema.properties.error, tool.name);
    assert.equal(tool.annotations.readOnlyHint, !/^(?:open|create|update)_/.test(tool.name), tool.name);
  }
  // The launch form and the API take the same listing.
  const { website, name, tagline, category, description, plan } = openapi().paths['/me/products'].post.requestBody.content['application/json'].schema.properties;
  for (const tool of ['create_launch_draft', 'update_launch_draft']) {
    const fields = tools.get(tool).inputSchema.properties;
    assert.deepEqual([fields.name.maxLength, fields.tagline.maxLength, [...fields.category.enum], [...fields.plan.enum]], [name.maxLength, tagline.maxLength, category.enum, plan.enum]);
    assert.ok(fields.description.maxLength <= description.maxLength && (!fields.website || website));
  }
  // Only text that makers and readers wrote is marked as theirs.
  assert.deepEqual([...tools.values()].filter(tool => tool.annotations.untrustedContentHint).map(tool => tool.name), ['search_digivated', 'get_leaderboard', 'get_product']);
  assert.deepEqual([...tools.get('search_digivated').inputSchema.properties.type.enum], SEARCH_TYPES);
  assert.deepEqual([...tools.get('get_leaderboard').inputSchema.properties.category.enum], CATEGORIES);
});

test('every tool uses an address that exists, stays small and says why something failed', async () => {
  const long = 'A long text about a product that goes on. '.repeat(60);
  const row = n => ({ id: 'product:' + n, title: long, type: 'product', url: 'https://digivated.com/p/' + n, summary: long, position: n, name: long, tagline: long, points: n, points_today: n + 1, page_url: 'https://digivated.com/p/' + n });
  const rows = Array.from({ length: 10 }, (_, n) => row(n)), answers = {
    '/api/v1/search': { results: rows }, '/api/v1/leaderboard': { board: 'today', products: rows, resets_at: '2026-12-29T00:00:00.000Z' },
    '/api/v1/products/orbit': { name: 'Orbit', tagline: 'Calm', description: long, category: 'ai', page_url: 'https://digivated.com/p/orbit', visit_url: 'https://digivated.com/api/ref/orbit', rank: 2, points: 9, points_today: 3, upvotes: 1, rating: null, maker: { name: 'Ada' }, reviews: [{ rating: 5, text: long }, { rating: 4, text: long }] },
    '/ask': { results: [{ name: 'How?', url: 'https://digivated.com/faq#price', acceptedAnswer: { text: long } }, { name: 'And?', url: 'https://digivated.com/faq#when' }] },
    '/api/v1/launch-options': { free: { next_open_date: '2026-12-29' }, instant: { price_usd: 1 }, what_you_need: { name: 'Up to 70 characters' }, submit_url: 'x' },
  };
  const calls = [['search_digivated', { query: 'calendar' }], ['get_leaderboard', {}], ['get_product', {}], ['answer_question', { question: 'How much?' }], ['get_launch_options', {}]];
  const page = await browser({ path: '/p/orbit', answer: address => answers[address.split('?')[0]] });
  for (const [name, input] of calls) {
    const said = JSON.stringify(await page.run(name, input));
    assert.ok(said.length > 40 && said.length <= 1500, `${name}: ${said.length}`);
    assert.doesNotMatch(said, /"error"/, name);
  }
  // Nobody's sign-in goes along, and the addresses are the ones the API describes.
  const known = Object.entries(openapi().paths).filter(([, methods]) => methods.get).map(([path]) => new RegExp('^/api/v1' + path.replace(/\{\w+\}/g, '[^/]+') + '$'));
  for (const { address, options } of page.asked) {
    assert.equal(options.credentials, 'omit');
    assert.ok(address.startsWith('/ask?') || known.some(path => path.test(address.split('?')[0])), address);
  }
  const down = await browser({ answer: () => ({ status: 503, error: { message: 'Digivated is busy.', hint: 'Try again in a minute.' } }) });
  for (const [name, input] of calls.filter(([name]) => name !== 'get_product')) assert.deepEqual(await down.run(name, input), { error: 'Digivated is busy. Try again in a minute.' });
  assert.match((await down.run('get_product', {})).error, /Say which product/);
  const gone = await browser({ answer: () => ({ status: 404, error: { message: 'No.' } }) });
  assert.match((await gone.run('get_product', { product: 'nope' })).error, /search_digivated/);
  assert.match((await (await browser({ answer: () => ({ results: [] }) })).run('search_digivated', { query: 'x' })).error, /Nothing matches/);
});

test('opening a page never leaves the site, and nothing is submitted for the person', async () => {
  const page = await browser();
  const names = /Use one of these names: (.+?)\. Or/.exec((await page.run('open_page', { page: 'nowhere' })).error)[1].split(', ');
  for (const name of names) {
    await page.run('open_page', { page: name });
    const path = page.opened.at(-1);
    assert.ok(publicPagePaths.includes(path) || livePage(path), `${name} opens ${path}`);
  }
  await page.run('open_page', { page: 'https://digivated.com/p/orbit#reviews' });
  assert.equal(page.opened.at(-1), '/p/orbit#reviews');
  const count = page.opened.length;
  for (const wrong of ['https://example.com/', '//example.com/x', 'javascript:alert(1)', 'data:text/html,x', '/api/ref/orbit', '/oauth/consent?request=x', '/login', '', undefined]) assert.ok((await page.run('open_page', { page: wrong })).error, String(wrong));
  for (const wrong of ['not a site', 'javascript:alert(1)', 'ftp://example.com', 'localhost', '', undefined]) assert.match((await page.run('create_launch_draft', { website: wrong })).error, /public address/);
  assert.match((await page.run('create_launch_draft', { website: 'orbit.example', tagline: 'x'.repeat(131) })).error, /up to 130 characters. This one has 131/);
  assert.match((await page.run('create_launch_draft', { website: 'orbit.example', category: 'games' })).error, /ai, developer-tools/);
  assert.match((await page.run('update_launch_draft', { name: 'Orbit' })).error, /create_launch_draft/);
  assert.equal(page.opened.length, count);
  await page.run('create_launch_draft', { website: 'orbit.example', plan: 'instant' });
  assert.equal(page.opened.at(-1), '/submit?url=https%3A%2F%2Forbit.example%2F&launch=instant');
  // The form reads back exactly what the agent wrote.
  const listing = { name: 'Orbit & Co', tagline: 'A calm calendar: 100% “quiet”, for teams of 2+', category: 'productivity', description: 'First line.\n\nSecond line, with a + and a #.' };
  const said = await page.run('create_launch_draft', { website: 'https://orbit.example/?a=1&b=2', ...listing });
  assert.equal(said.opened, 'https://digivated.com/submit');
  const link = readLaunchLink(page.opened.at(-1).split('?').slice(1).join('?'));
  assert.deepEqual([link.listing, link.query.get('url')], [listing, 'https://orbit.example/?a=1&b=2']);
  assert.deepEqual(page.asked, []);
});

test('all tools or none, in browsers old and new', async () => {
  assert.equal((await browser({ refuse: 'open_page' })).tools.size, 0);
  assert.equal((await browser({ place: 'navigator' })).tools.size, 8);
  assert.equal((await browser({ place: '' })).tools.size, 0);
});
