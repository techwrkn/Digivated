// What every program that uses the public API needs to know once. The reference page, the AI docs and /auth.md share it.
import { API_VERSION, LIMITS, SANDBOX, TEST_KEY } from '../../server/mcp/limits.mjs';
import { codeFor } from '../lib/api-code.mjs';
import { launchLink, LINK_FIELDS } from '../lib/launch-link.mjs';
import { SCOPES } from './ai-apps.mjs';
import { KEYS_URL } from './ai-connect.mjs';

const SITE = 'https://digivated.com';
export const API_URL = SITE + '/api/v1';

/** What an error code means, with the HTTP status it comes with. */
export const errorCodes = [
  [400, 'invalid_request', 'Something is missing or not valid. The message names it.'],
  [400, 'unknown_field', 'The address has no field with that name.'],
  [401, 'sign_in_required', 'It needs a key or a sign-in, or the one you sent no longer works.'],
  [403, 'missing_permission', 'The key or app was not given that permission.'],
  [403, 'not_allowed', 'This account can’t do that.'],
  [404, 'not_found', 'There is nothing with that name or address.'],
  [405, 'method_not_allowed', 'The address exists, but not for this method.'],
  [409, 'conflict', 'It clashes with what is already there, such as a website that is already listed.'],
  [409, 'in_progress', 'The first request with this Idempotency-Key is still running.'],
  [410, 'expired', 'It was open for a while and has ended.'],
  [413, 'too_large', 'The request or the picture is too large.'],
  [415, 'unsupported_format', 'Digivated can’t read that kind of file.'],
  [422, 'idempotency_key_reused', 'This Idempotency-Key was used for a different request.'],
  [429, 'rate_limited', 'Too many requests. Wait the seconds in Retry-After.'],
  [503, 'temporarily_unavailable', 'Digivated could not answer. Nothing was changed, so it is safe to try again.'],
];
export const errorExample = { error: { code: 'not_found', message: 'No live product matches “indipvp”.', hint: 'Closest live products: IndiePvP (indiepvp).', documentation_url: SITE + '/developers/api#errors' } };

const firstTest = { method: 'GET', path: '/me/products', sandbox: true };

/** Each part has a title, Markdown paragraphs and sometimes a table or something to copy, or to run when it has a request. */
export const basics = [
  {
    id: 'sign-in', title: 'Keys and sign-in',
    text: [
      'Reading what is public needs no key. To work with your own account, send a key or a sign-in token with each request, as `Authorization: Bearer YOUR_KEY`.',
      `**For your own scripts and agents**, make a personal key in [your dashboard](${KEYS_URL}). It is free, it is shown once, and you can remove it at any time.`,
      `**For an app that other makers use**, send them through Digivated’s own sign-in. It is OAuth 2.1 with PKCE, apps can register themselves, and [the sign-in guide](${SITE}/auth.md) has every address.`,
      'Each key and each app has only the permissions its maker gave it.',
    ],
    code: { title: 'Keep the key out of your code', text: 'export DIGIVATED_KEY="dgk_…"' },
    table: { head: ['Permission', 'What it allows'], rows: Object.entries(SCOPES).map(([id, scope]) => ['`' + id + '`', scope.detail]) },
  },
  {
    id: 'sandbox', title: 'Test mode',
    text: [
      'Build without an account. In the sandbox you act as Ada Moreno, a made-up maker with one live product, `example-app`, and everything that needs a sign-in answers without one.',
      `**By address.** Send your requests to \`${SANDBOX.api}\`, or connect [your AI app](${SITE}/developers/mcp) to \`${SANDBOX.mcp}\`. You need no key.`,
      `**By key.** Keep the normal address and send \`${TEST_KEY}\` as your key.`,
      'The checks, the errors and the shape of every answer are the real ones, and nothing is saved, posted, charged or fetched. These answers carry the header `Test-Mode: true`. What is public, such as the leaderboard, stays live. Ada and her app have no pages of their own, so their links open this one.',
      '**With your own key** you can look before you act as well. `launch_product` with `preview: true` checks the whole listing without submitting it. `create_checkout` only makes a payment link, and nothing is paid until a person opens it.',
    ],
    code: { title: 'Your first test', text: codeFor('curl', firstTest), request: firstTest },
    table: { head: ['To see', 'Send'], rows: [
      ['A website that is already listed', '`launch_product` with the website `https://example.com`. The answer is `409`.'],
      ['A website that can’t be opened', '`read_website` or `launch_product` with an address that ends in `.invalid`. The answer is `422`.'],
      ['A product that isn’t yours', 'Any `product` other than `example-app`. The answer is `404`.'],
      ['A badge that isn’t there yet', '`verify_badge` with the `page_url` `https://example.com/no-badge`. The answer has `found: false`.'],
      ['A key that stopped working', 'Any other key you make up, to the normal address. The answer is `401`.'],
    ] },
  },
  {
    id: 'launch-link', title: 'Launch links',
    text: [
      'A launch link opens the launch form with a listing already filled in. It is only an address, so it needs no key and no request. An AI app or a script that can’t sign a maker in can still hand them a finished listing.',
      'Put each value in the address, URL-encoded. Every field is optional. The maker opens the link, signs in, checks the listing and submits it, and nothing is sent before that.',
    ],
    code: { title: 'A launch link', text: launchLink({ url: 'https://example.com', name: 'Lanternfish', tagline: 'Read later, calmly', category: 'productivity' }) },
    table: { head: ['Field', 'What it holds'], rows: Object.entries(LINK_FIELDS).map(([name, about]) => ['`' + name + '`', about]) },
  },
  {
    id: 'errors', title: 'Errors',
    text: ['An error has a normal HTTP status and a body that says what went wrong and what to try next. The `code` never changes, so a program can act on it.'],
    code: { title: 'An error', text: JSON.stringify(errorExample, null, 2) },
    table: { head: ['Status', 'Code', 'What it means'], rows: errorCodes.map(([status, code, about]) => [String(status), '`' + code + '`', about]) },
  },
  {
    id: 'limits', title: 'Limits',
    text: [
      `You can send ${LIMITS.visitor} requests a minute without a key or with the test key, and ${LIMITS.maker} with your own. Every answer says how many are left.`,
      'Past the limit you get a 429 with a `Retry-After` header: the number of seconds to wait.',
    ],
    code: { title: 'In every answer', text: `RateLimit-Policy: "default";q=${LIMITS.visitor};w=60\nRateLimit: "default";r=97;t=41` },
  },
  {
    id: 'paging', title: 'Paging',
    text: ['Long lists come in pages. Each page has a `next_cursor`. Send it back as `cursor` to get the next one, or follow the address in the `Link` header. On the last page it is `null`.'],
    code: { title: 'The next page', text: `curl "${API_URL}/products?limit=20&cursor=ZnJvbToyMA"` },
  },
  {
    id: 'retries', title: 'Safe retries',
    text: [`Send an \`Idempotency-Key\` with every POST and PATCH, such as a new UUID. If the connection drops, send the same request with the same key again. It runs once, and you get the first answer back. Digivated remembers each key for ${LIMITS.idempotencyHours} hours, and for ${LIMITS.testMinutes} minutes in test mode.`],
  },
  {
    id: 'versions', title: 'Versions',
    text: [
      `This is version 1 (${API_VERSION}), and it stays at \`/api/v1\`. New addresses and new fields can appear at any time, so ignore what you don’t know.`,
      'Anything that would break a program gets a new version. The old one keeps working for at least 90 days, and its answers carry `Deprecation` and `Sunset` headers with the dates.',
    ],
  },
];
