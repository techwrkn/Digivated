import assert from 'node:assert/strict';
import test from 'node:test';
import { makeAskHandler } from '../server/mcp/ask.mjs';
import { makeFeedHandler } from '../server/mcp/feed.mjs';
import { makeWallPageHandler } from '../server/wall-page.mjs';
import { SITE } from '../server/mcp/data.mjs';
import { aiApps } from './helpers/ai-apps.mjs';

const live = Boolean(process.env.DIGIVATED_TEST_REDIS_PORT);
const events = text => text.trim().split('\n\n').map(part => { const [, event, data] = /^event: (\w+)\ndata: (.+)$/.exec(part); return { event, ...JSON.parse(data) }; });

test('a question in plain words is answered the NLWeb way', { skip: !live }, async t => {
  const app = await aiApps({ redisDb: 14, handlers: { '^/ask/?$': makeAskHandler } });
  t.after(() => app.close());
  const get = async query => { const reply = await fetch(`${app.url}/ask?${query}`); return { reply, body: await reply.json() }; };
  const post = async (body, headers = {}) => fetch(app.url + '/ask', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

  const { reply, body } = await get('query=a+calendar+for+small+teams');
  assert.equal(reply.status, 200);
  assert.equal(reply.headers.get('access-control-allow-origin'), '*');
  assert.match(reply.headers.get('cache-control'), /s-maxage/);
  assert.deepEqual(body._meta, { response_type: 'answer', version: '0.55', response_format: 'conversational_search' });
  const [orbit] = body.results;
  assert.equal(orbit['@type'], 'SoftwareApplication');
  assert.equal(orbit.url, SITE + '/p/orbit');
  assert.deepEqual(orbit.grounding, { source_urls: [SITE + '/p/orbit'] });
  assert.deepEqual(orbit.actions.map(action => action.protocol), ['HTTP', 'MCP']);
  assert.deepEqual(orbit.actions[1].arguments, { product: 'orbit' });

  // The same through POST, and a summary when it is asked for.
  const told = await (await post({ query: { text: 'How much does it cost to launch?', itemType: 'Question' }, prefer: { mode: 'list, summarize' }, meta: { version: '0.55' } })).json();
  assert.equal(told.results[0]['@type'], 'SearchSummary');
  assert.match(told.results[0].text, /\$1/);
  assert.ok(told.results.slice(1).every(item => item['@type'] === 'Question' && item.acceptedAnswer.text && item.url.startsWith(SITE)));
  // A follow-up that means nothing alone is read with the question before it.
  const next = await (await post({ query: { text: 'zzz for plants' }, context: { prev: ['an app that remembers the care'] } })).json();
  assert.equal(next.results[0].name, 'Fernwood');
  const chatgpt = await (await post({ query: { text: 'calendar' }, prefer: { response_format: 'chatgpt_app' } })).json();
  assert.match(chatgpt.content[0].text, /Orbit/);
  assert.equal(chatgpt.structuredData[0].name, 'Orbit');

  for (const [query, code, status] of [['', 'INVALID_QUERY', 400], ['query=' + 'x'.repeat(1001), 'INVALID_QUERY', 400], ['query=qqzzqq', 'NO_RESULTS', 200], ['query=calendar&site=example.com', 'NO_RESULTS', 200], ['query=calendar&itemType=Recipe', 'NO_RESULTS', 200], ['query=calendar&mode=sing', 'UNSUPPORTED_MODE', 200], ['query=calendar&response_format=xml', 'UNSUPPORTED_FORMAT', 200]]) {
    const { reply, body } = await get(query);
    assert.equal(reply.status, status, query.slice(0, 60));
    assert.equal(body._meta.response_type, 'failure');
    assert.equal(body.error.code, code, query.slice(0, 60));
    assert.ok(body.error.message.length > 20);
    assert.equal(reply.headers.get('cache-control'), 'no-store');
  }
  for (const wrong of ['nope', '[]', '"x"', '{"query":{}}']) assert.equal((await post(wrong)).status, 400, wrong);
  assert.equal((await fetch(app.url + '/ask', { method: 'DELETE' })).status, 405);

  const stream = await post({ query: { text: 'calendar' }, prefer: { streaming: true } });
  assert.match(stream.headers.get('content-type'), /^text\/event-stream/);
  assert.match(stream.headers.get('cache-control'), /no-cache/);
  const parts = events(await stream.text());
  assert.deepEqual([...new Set(parts.map(part => part.event))], ['start', 'result', 'complete']);
  assert.equal(parts[0]._meta.streaming, true);
  assert.equal(parts[1].index, 0);
  assert.equal(parts[1].item.name, 'Orbit');
  const empty = events(await (await fetch(`${app.url}/ask?query=qqzzqq`, { headers: { Accept: 'text/event-stream' } })).text());
  assert.deepEqual(empty.map(part => part.event), ['error', 'complete']);
  assert.equal(empty[0].error.code, 'NO_RESULTS');
});

const productPage = '<!doctype html><html><head><title>Product | Digivated</title><meta name="description" content="x"><meta name="robots" content="noindex,follow"><link rel="canonical" href="https://digivated.com/wall-product"><meta property="og:url" content="x"><meta property="og:title" content="x"><meta name="twitter:title" content="x"><script type="application/ld+json">{}</script></head><body><div class="wall-product-heading" data-product-heading><h1>Product details</h1></div><p data-product-status role="status">Loading product…</p><p class="wall-description" data-description></p><nav class="internal-links" data-internal-links hidden></nav></body></html>';

test('the product feed says exactly what the product pages say', { skip: !live }, async t => {
  const app = await aiApps({ redisDb: 14, handlers: { '^/products/feed\\.jsonl$': makeFeedHandler, '^/p/': ({ db, redis }) => makeWallPageHandler({ db, redis, template: { product: productPage } }) } });
  t.after(() => app.close());
  const reply = await fetch(app.url + '/products/feed.jsonl'), rows = (await reply.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.match(reply.headers.get('content-type'), /^application\/x-jsonlines/);
  assert.deepEqual(rows.map(row => row.name).sort(), ['Fernwood', 'Orbit', 'Paperlane', 'Tidepool']);
  for (const row of rows) {
    const { '@context': context, creator, ...said } = row;
    assert.equal(context, 'https://schema.org');
    assert.equal(row['@type'], 'SoftwareApplication');
    assert.match(row['@id'], /^https:\/\/digivated\.com\/p\/[a-z0-9-]+#product$/);
    const html = await (await fetch(app.url + new URL(row['@id']).pathname)).text();
    const graph = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1])['@graph'];
    const { creator: maker, ...shown } = graph.find(node => node['@id'] === row['@id']);
    assert.deepEqual(shown, said);
    assert.deepEqual(maker, creator);
  }
  assert.equal((await fetch(app.url + '/products/feed.jsonl', { method: 'POST' })).status, 405);
});
