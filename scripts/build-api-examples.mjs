// Records what the API really answers to the example requests, from the test site with made-up products, and saves it
// for the reference and /openapi.json. Run it after changing what a tool returns:
//   DIGIVATED_TEST_REDIS_PORT=6379 node scripts/build-api-examples.mjs
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { createKey } from '../server/mcp/oauth.mjs';
import { exampleFor } from '../server/mcp/openapi.mjs';
import { makeRestHandler } from '../server/mcp/rest.mjs';
import { TOOLS } from '../server/mcp/tools.mjs';
import { addNotification } from '../server/notifications.mjs';
import { aiApps, maker } from '../tests/helpers/ai-apps.mjs';

const PAGE = '<!doctype html><html><head><title>Example App: plan your week in one minute</title><meta name="description" content="A calm planner for small teams."><link rel="apple-touch-icon" href="/touch.png"></head><body><h1>Plan your week in one minute</h1><p>Example App turns a list of tasks into a week you can finish.</p></body></html>';
const LOGO = 'https://example.com/logo.png';
let orders = 0;
const app = await aiApps({ redisDb: 9, handlers: { '^/api/v1(?:/|$)': deps => makeRestHandler(deps) }, deps: {
  readSite: async url => ({ html: PAGE, url }), readImage: async () => ({ type: 'image/png', data: (await sharp({ create: { width: 256, height: 256, channels: 4, background: '#2258dc' } }).png().toBuffer()).toString('base64') }),
  launch: { store: async () => LOGO, notify: async () => {} }, checkBadge: async () => true, payments: { key: 'sk_test_fixture', live: false },
  stripe: async () => ({ id: 'cs_test_' + ++orders, object: 'checkout.session', url: 'https://checkout.stripe.com/c/pay/cs_live_example', expires_at: Math.floor(Date.now() / 1000) + 86000, status: 'open', livemode: false }),
} });
const { sql, redis } = app;

// The example requests ask about a real product and about the maker's own Example App.
await sql("UPDATE listings SET logo_url=$1", [LOGO]);
await sql(`UPDATE listings SET slug='indiepvp', name='IndiePvP', category_slug='other', url='https://indiepvp.com/', user_id=$1,
  tagline='Try two indie products and vote for the one you would use', description='A launch and discovery platform for indie startups. Two products meet head to head, and the votes shape a shared leaderboard.' WHERE slug='orbit'`, [maker(2)]);
await sql(`INSERT INTO daily_snapshots(snapshot_date,rankings) VALUES (current_date - 1, '[{"slug":"tidepool","name":"Tidepool","points":12,"clicks":9},{"slug":"indiepvp","name":"IndiePvP","points":7,"clicks":4}]'), (current_date - 2, '[]')`);

// One story and one notification, so those lists have something in them.
const [story] = await redis(['ZREVRANGE', 'digivated:news:index:published', 0, 0]);
await redis(['SET', 'digivated:news:public:' + story, await redis(['GET', 'digivated:news:story:' + story])]);
await addNotification(redis, { recipientId: maker(1), type: 'reply', actorId: maker(2), link: '/threads/what-did-you-ship-this-week', actorName: 'Sam Okafor', verb: 'replied to', subject: 'What did you ship this week?', excerpt: 'Congratulations on the launch.' });

const key = (await createKey(redis, maker(1), { name: 'Examples', scopes: ['products:write', 'community:write'] })).key;
const ask = async tool => {
  const args = { ...exampleFor(tool.name) }, [method, route] = tool.rest;
  const path = route.replace(/\{(\w+)\}/g, (_, name) => { const value = args[name]; delete args[name]; return encodeURIComponent(value); });
  const response = await fetch(`${app.url}/api/v1${path}${method === 'GET' && Object.keys(args).length ? '?' + new URLSearchParams(args) : ''}`, {
    method, headers: { Authorization: 'Bearer ' + key, ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }) }, ...(method === 'GET' ? {} : { body: JSON.stringify(args) }),
  });
  const answer = await response.json();
  if (!response.ok) throw new Error(`${tool.name}: ${response.status} ${JSON.stringify(answer)}`);
  return answer;
};
/** Two of everything is enough to see the shape. */
const short = value => Array.isArray(value) ? value.slice(0, 2).map(short) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, short(inner)])) : typeof value === 'string' && value.length > 420 ? value.slice(0, 419).trimEnd() + '…' : value;

/** The maker's own live product, from before the launch example was asked for. */
const giveProduct = () => sql("UPDATE listings SET user_id=$1, slug='example-app', name='Example App', url='https://example.com', tagline='Plan your week in one minute', description='Example App turns a list of tasks into a week you can finish.' WHERE slug='paperlane'", [maker(1)]);
await sql("UPDATE listings SET user_id=$1 WHERE slug='paperlane'", [maker(3)]);

const answers = {};
// A thread has to exist before it can be listed, so what changes something runs first, except the edits to the product.
const first = ['start_thread', 'reply_to_thread', 'launch_product'], late = ['update_product', 'update_my_profile', 'verify_badge'];
const order = [...first, ...TOOLS.map(tool => tool.name).filter(name => !first.includes(name) && !late.includes(name)), ...late];
for (const name of order) {
  answers[name] = short(await ask(TOOLS.find(tool => tool.name === name)));
  if (name === 'launch_product') await giveProduct();
}
await app.close();
await writeFile(new URL('../src/data/api-examples.json', import.meta.url), JSON.stringify(Object.fromEntries(TOOLS.map(tool => [tool.name, answers[tool.name]])), null, 1) + '\n');
console.log(Object.keys(answers).length + ' example answers saved.');
process.exit(0);
