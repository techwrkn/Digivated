// Records what the API really answers to the example requests and saves it for the reference and /openapi.json. What is
// public comes from the test site with made-up products, and a maker's tools answer in test mode, as they do for everyone
// who tries them. Run it after changing what a tool returns:
//   DIGIVATED_TEST_REDIS_PORT=6379 node scripts/build-api-examples.mjs
import { writeFile } from 'node:fs/promises';
import { TEST_KEY } from '../server/mcp/limits.mjs';
import { exampleFor } from '../server/mcp/openapi.mjs';
import { makeRestHandler } from '../server/mcp/rest.mjs';
import { TOOLS } from '../server/mcp/tools.mjs';
import { createThread } from '../server/threads.mjs';
import { requestFor } from '../src/lib/api-operations.mjs';
import { aiApps, maker } from '../tests/helpers/ai-apps.mjs';

const app = await aiApps({ redisDb: 9, handlers: { '^/api/v1(?:/|$)': deps => makeRestHandler(deps) } }), { sql, redis } = app;

// The example requests ask about a real product, IndiePvP.
await sql("UPDATE listings SET logo_url='https://example.com/logo.png'");
await sql(`UPDATE listings SET slug='indiepvp', name='IndiePvP', category_slug='other', url='https://indiepvp.com/', user_id=$1,
  tagline='Try two indie products and vote for the one you would use', description='A launch and discovery platform for indie startups. Two products meet head to head, and the votes shape a shared leaderboard.' WHERE slug='orbit'`, [maker(2)]);
await sql(`INSERT INTO daily_snapshots(snapshot_date,rankings) VALUES (current_date - 1, '[{"slug":"tidepool","name":"Tidepool","points":12,"clicks":9},{"slug":"indiepvp","name":"IndiePvP","points":7,"clicks":4}]'), (current_date - 2, '[]')`);
// One story and one thread, so those lists have something in them.
const [story] = await redis(['ZREVRANGE', 'digivated:news:index:published', 0, 0]);
await redis(['SET', 'digivated:news:public:' + story, await redis(['GET', 'digivated:news:story:' + story])]);
await createThread(redis, app.people[maker(1)], exampleFor('start_thread'));

/** Two of everything is enough to see the shape. */
const short = value => Array.isArray(value) ? value.slice(0, 2).map(short) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, short(inner)])) : typeof value === 'string' && value.length > 420 ? value.slice(0, 419).trimEnd() + '…' : value;

const answers = {};
for (const { name } of TOOLS) {
  const { method, path, query, body, key } = requestFor(name);
  const response = await fetch(app.url + '/api/v1' + path + (query ? '?' + new URLSearchParams(query) : ''), {
    method, headers: { ...(key ? { Authorization: 'Bearer ' + TEST_KEY } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body),
  });
  const answer = await response.json();
  if (!response.ok) throw new Error(`${name}: ${response.status} ${JSON.stringify(answer)}`);
  answers[name] = short(answer);
}
await app.close();
await writeFile(new URL('../src/data/api-examples.json', import.meta.url), JSON.stringify(answers, null, 1) + '\n');
console.log(Object.keys(answers).length + ' example answers saved.');
process.exit(0);
