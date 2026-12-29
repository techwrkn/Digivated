// The description of the public API that programs read, made from the tool list. Published as /openapi.json.
import { z } from 'zod';
import { SCOPES } from '../../src/data/ai-apps.mjs';
import { KEYS_URL } from '../../src/data/ai-connect.mjs';
import { errorCodes } from '../../src/data/api-basics.mjs';
import { SITE } from './data.mjs';
import { API_VERSION, LIMITS, SANDBOX, TEST_KEY } from './limits.mjs';
import { GROUPS, SHAPES, toolByName } from './tools.mjs';

const DOCS = SITE + '/developers/api';
const plain = value => JSON.parse(JSON.stringify(value, (key, inner) => key === '$schema' ? undefined : inner));
// New fields may be added to an answer at any time, so an answer is never described as closed.
const opened = value => JSON.parse(JSON.stringify(value, (key, inner) => key === 'additionalProperties' && inner === false ? undefined : inner));
const answerOf = schema => opened(plain(z.toJSONSchema(schema)));
const named = Object.fromEntries(Object.entries(SHAPES).map(([name, schema]) => [name, answerOf(schema)]));
const known = new Map(Object.entries(named).map(([name, schema]) => [JSON.stringify(schema), name]));
/** Shapes that appear in several answers are written once and named. */
const share = node => {
  if (!node || typeof node !== 'object') return node;
  const name = known.get(JSON.stringify(node));
  if (name) return { $ref: '#/components/schemas/' + name };
  return Array.isArray(node) ? node.map(share) : Object.fromEntries(Object.entries(node).map(([key, value]) => [key, share(value)]));
};

const EXAMPLES = {
  search_directories: { audience: 'AI', limit: 2 }, get_directory: { directory: 'digivated' }, compare_directories: { sites: 'uneed,devhunt' },
  find_dofollow_directories: { limit: 2 }, build_launch_plan: { audience: 'SaaS', budget_usd: 0, limit: 2 },
  search: { query: 'indie startups', limit: 2 }, fetch: { id: 'product:indiepvp' }, list_products: { sort: 'newest', limit: 2 }, get_product: { product: 'indiepvp' }, get_leaderboard: { board: 'today', limit: 3 }, plan_climb: { product: 'indiepvp', target_rank: 1 },
  list_threads: { forum: 'feedback', limit: 2 }, list_news: { limit: 2 }, get_badge: { product: 'indiepvp', style: 'rank' }, get_my_stats: { days: 7 }, list_my_notifications: { limit: 2 }, read_website: { url: 'https://example.org' },
  launch_product: { name: 'My Next App', website: 'https://example.org', tagline: 'Find any note in two words', category: 'productivity', plan: 'free', preview: true }, update_product: { product: 'example-app', tagline: 'Plan your whole week in one minute' },
  verify_badge: { product: 'example-app' }, create_checkout: { item: 'boost', product: 'example-app', points: 20 }, update_my_profile: { headline: 'Building Example App' },
  start_thread: { forum: 'feedback', title: 'What should I fix first on my landing page?', body: 'I launched yesterday and most visitors leave after a few seconds.' }, reply_to_thread: { thread: 'what-did-you-ship-this-week', text: 'I shipped dark mode.' },
};
export const exampleFor = name => EXAMPLES[name] || {};
const problem = (description, code, message, hint, headers) => ({
  description, ...(headers ? { headers } : {}),
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' }, example: { error: { code, message, hint, documentation_url: DOCS + '#errors' } } } },
});
const ref = (kind, name) => ({ $ref: `#/components/${kind}/${name}` });
const room = { 'RateLimit-Policy': ref('headers', 'RateLimit-Policy'), RateLimit: ref('headers', 'RateLimit') };

function operation(tool, group) {
  const [method, path] = tool.rest, reading = method === 'GET', input = plain(z.toJSONSchema(tool.input, { io: 'input' })), inPath = [...path.matchAll(/\{(\w+)\}/g)].map(found => found[1]);
  const fields = Object.entries(input.properties || {}), sample = EXAMPLES[tool.name] || {}, schema = share(answerOf(tool.output));
  const parameters = [
    ...inPath.map(name => ({ name, in: 'path', required: true, description: input.properties[name].description.replace(/\. Not needed .*$/, ''), schema: { type: 'string' }, example: sample[name] })),
    ...(reading ? fields.filter(([name]) => !inPath.includes(name)).map(([name, { description, ...rest }]) => ({ name, in: 'query', required: Boolean(input.required?.includes(name)), description, schema: rest, ...(sample[name] !== undefined ? { example: sample[name] } : {}) })) : [ref('parameters', 'IdempotencyKey')]),
  ];
  const good = (description, extra = {}) => ({ description, headers: { ...room, ...(tool.scope ? { 'Test-Mode': ref('headers', 'Test-Mode') } : {}), ...extra }, content: { 'application/json': { schema } } });
  const answers = tool.name === 'launch_product'
    ? { 200: good('A preview. Nothing was submitted.'), 201: good('The product is in the queue.'), 202: good('Waiting for payment. Open checkout.url, then ask GET /me/products until the status is live.') }
    : { [tool.status]: good(tool.status === 201 ? 'Done.' : 'The answer.', { ...(reading ? {} : { 'Idempotency-Replayed': ref('headers', 'Idempotency-Replayed') }), ...(schema.properties?.next_cursor ? { Link: ref('headers', 'Link') } : {}) }) };
  const body = fields.filter(([name]) => !inPath.includes(name));
  return {
    operationId: tool.name, tags: [group.title], summary: tool.title, description: tool.description, externalDocs: { url: `${DOCS}#${tool.name}` },
    security: tool.scope ? [{ oauth: [tool.scope] }, { personalKey: [] }] : [],
    ...(parameters.length ? { parameters } : {}),
    ...(reading ? {} : { requestBody: { required: Boolean(input.required?.some(name => !inPath.includes(name))), content: { 'application/json': {
      schema: { type: 'object', properties: Object.fromEntries(body), ...(input.required?.filter(name => !inPath.includes(name)).length ? { required: input.required.filter(name => !inPath.includes(name)) } : {}) },
      example: Object.fromEntries(Object.entries(sample).filter(([name]) => !inPath.includes(name))),
    } } } }),
    responses: {
      ...answers, 400: ref('responses', 'BadRequest'), ...(tool.scope ? { 401: ref('responses', 'SignInRequired'), 403: ref('responses', 'MissingPermission') } : {}),
      ...(inPath.length || fields.some(([name]) => name === 'product') ? { 404: ref('responses', 'NotFound') } : {}), ...(reading ? {} : { 409: ref('responses', 'Conflict'), 422: ref('responses', 'KeyReused') }),
      429: ref('responses', 'TooManyRequests'), 503: ref('responses', 'Unavailable'),
    },
  };
}

let made;
export function openapi() {
  if (made) return made;
  const paths = {};
  for (const group of GROUPS) for (const name of group.tools) {
    const tool = toolByName.get(name), [method, path] = tool.rest;
    (paths[path] ??= {})[method.toLowerCase()] = operation(tool, group);
  }
  return made = {
    openapi: '3.1.0',
    info: {
      title: 'Digivated API', version: API_VERSION, summary: 'Read The Floor, search indie products and news, and manage your own launches.',
      description: `Digivated is a live leaderboard for indie products. This API reads everything public without a key. With a personal key or an OAuth sign-in it also manages your own products, profile and posts.

**Keys.** Make a personal key at ${KEYS_URL} and send it as \`Authorization: Bearer dgk_…\`. It is free.

**Permissions.** ${Object.entries(SCOPES).map(([id, scope]) => `\`${id}\` lets an app ${scope.can.replace('them', 'your products')}`).join(', ')}.

**Paging.** Lists return \`next_cursor\` and a \`Link\` header. Send the value back as \`cursor\`. The last page returns null.

**Limits.** ${LIMITS.visitor} requests a minute without a key and ${LIMITS.maker} with one. Every answer has \`RateLimit\` headers, and a 429 has \`Retry-After\`.

**Retries.** Send an \`Idempotency-Key\` with POST and PATCH. The same request with the same key runs once and gets the same answer for ${LIMITS.idempotencyHours} hours.

**Test mode.** The second server, ${SANDBOX.api}, is a sandbox that needs no key. Sending \`${TEST_KEY}\` as the key to the first one does the same. You act as a made-up maker with one live product, \`example-app\`. Every check and error is the real one, nothing is saved, posted, charged or fetched, and the answers carry \`Test-Mode: true\`. More at ${DOCS}#sandbox.

**Looking first.** With your own key, \`launch_product\` with \`preview: true\` checks everything without submitting, and \`create_checkout\` only makes a payment link, so no request ever charges anyone.

**Versions.** Version 1 stays at /api/v1. New addresses and new fields can be added at any time. Anything that would break a program gets a new version, announced at ${DOCS}#versions with \`Deprecation\` and \`Sunset\` headers at least 90 days ahead.`,
      termsOfService: SITE + '/terms', contact: { name: 'Digivated', url: SITE + '/contact' }, license: { name: 'Digivated terms of use', url: SITE + '/terms' },
    },
    externalDocs: { description: 'Digivated API reference', url: DOCS },
    servers: [{ url: SITE + '/api/v1', description: 'Digivated' }, { url: SANDBOX.api, description: 'Sandbox. It needs no key, answers as a made-up maker and saves nothing. What is public is live.' }],
    tags: GROUPS.map(group => ({ name: group.title, description: group.about })),
    paths,
    components: {
      securitySchemes: {
        oauth: {
          type: 'oauth2', description: 'Sign in as a maker with OAuth 2.1 and PKCE (S256). Apps can register themselves.', 'x-oauth2-metadata-url': SITE + '/.well-known/oauth-authorization-server',
          flows: { authorizationCode: { authorizationUrl: SITE + '/oauth/authorize', tokenUrl: SITE + '/oauth/token', refreshUrl: SITE + '/oauth/token', scopes: Object.fromEntries(Object.entries(SCOPES).map(([id, scope]) => [id, scope.label])) } },
        },
        personalKey: { type: 'http', scheme: 'bearer', bearerFormat: 'dgk_…', description: `A key you make yourself in your dashboard’s settings, with the permissions you choose. \`${TEST_KEY}\` works for everyone and answers from the sandbox.` },
      },
      parameters: {
        IdempotencyKey: { name: 'Idempotency-Key', in: 'header', required: false, description: `Any text of up to 255 characters that is new for each new request, such as a UUID. Sending the same request again with it is safe for ${LIMITS.idempotencyHours} hours.`, schema: { type: 'string', maxLength: 255 }, example: '8f0a6c1e-5b0e-4f55-9d3a-0c9a5b7a2e11' },
      },
      headers: {
        'RateLimit-Policy': { description: 'How many requests fit in how many seconds.', schema: { type: 'string' }, example: `"default";q=${LIMITS.visitor};w=60` },
        RateLimit: { description: 'How many requests are left and when the count starts over, in seconds.', schema: { type: 'string' }, example: '"default";r=97;t=41' },
        'Retry-After': { description: 'Seconds to wait before the next request.', schema: { type: 'integer' }, example: 41 },
        'Idempotency-Replayed': { description: 'Set to true when this is the kept answer to an earlier request with the same Idempotency-Key.', schema: { type: 'string', enum: ['true'] } },
        'Test-Mode': { description: 'Set to true when the answer is made up, because the request went to the sandbox or came with the test key.', schema: { type: 'string', enum: ['true'] } },
        Link: { description: 'The address of the next page, with rel="next".', schema: { type: 'string' } },
        'WWW-Authenticate': { description: 'Where to sign in and which permissions are needed.', schema: { type: 'string' } },
      },
      responses: {
        BadRequest: problem('Something in the request is missing or not valid.', 'invalid_request', 'sort is not one of the choices.', 'Use one of: points, today, upvotes, newest, name.'),
        SignInRequired: problem('Send a personal key or an OAuth token.', 'sign_in_required', 'Sign in to Digivated to use this.', 'Connect with a personal key or sign in with OAuth.', { 'WWW-Authenticate': ref('headers', 'WWW-Authenticate') }),
        MissingPermission: problem('The key or app was not given this permission.', 'missing_permission', 'This key or app was not given permission for that.', 'Connect with a personal key or sign in with OAuth.', { 'WWW-Authenticate': ref('headers', 'WWW-Authenticate') }),
        NotFound: problem('There is nothing with that name or address.', 'not_found', 'No live product matches “indipvp”.', 'Closest live products: IndiePvP (indiepvp).'),
        Conflict: problem('It clashes with what is already there, or the first request with this Idempotency-Key is still running.', 'conflict', 'This website is already on Digivated.', 'Look at your own products.'),
        KeyReused: problem('This Idempotency-Key was used for a different request.', 'idempotency_key_reused', 'This Idempotency-Key was already used for a different request.', 'Use a new key for each new request.'),
        TooManyRequests: problem('Slow down for a moment.', 'rate_limited', 'Too many requests.', 'Try again in 41 seconds.', { 'Retry-After': ref('headers', 'Retry-After'), ...room }),
        Unavailable: problem('Digivated could not answer. Nothing was changed.', 'temporarily_unavailable', 'Digivated could not answer that right now.', 'Try again in a minute.', { 'Retry-After': ref('headers', 'Retry-After') }),
      },
      schemas: {
        Error: {
          type: 'object', description: 'What went wrong and what to try next.', required: ['error'],
          properties: { error: { type: 'object', required: ['code', 'message', 'documentation_url'], properties: {
            code: { type: 'string', description: 'Stays the same, so a program can act on it.', enum: errorCodes.map(([, code]) => code) },
            message: { type: 'string', description: 'What went wrong, for a person.' }, hint: { type: 'string', description: 'The next thing to try.' }, documentation_url: { type: 'string', format: 'uri' },
          } } },
        },
        ...named,
      },
    },
  };
}
