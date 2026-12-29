// The developer pages as Markdown. The .md addresses, the documentation server and the files for AI agents use them.
import { agentCode } from '../../src/data/agent-code.mjs';
import { agentFiles } from '../../src/data/agent-files.mjs';
import { connectApps, connectText, KEYS_URL, LOGIN_URL, MCP_URL } from '../../src/data/ai-connect.mjs';
import { SCOPES } from '../../src/data/ai-apps.mjs';
import { API_URL, basics } from '../../src/data/api-basics.mjs';
import { agentIntro, agentKey, connectIntro, connectQuestions, control, homeIntro, homeQuestions, terms, waysIn } from '../../src/data/developer-text.mjs';
import { codeFor } from '../../src/lib/api-code.mjs';
import { operationGroups } from '../../src/lib/api-operations.mjs';
import { link, SITE } from './data.mjs';
import { SANDBOX, TEST_KEY } from './limits.mjs';
import { ALL_SCOPES, askToSignIn, metadataUrl, RESOURCES, serverMetadata } from './oauth.mjs';
import { GROUPS, toolByName, TOOLS } from './tools.mjs';

const page = (...parts) => parts.flat().filter(Boolean).join('\n\n') + '\n';
const fence = (lang, text) => '```' + lang + '\n' + text + '\n```';
const table = (head, rows) => [head, head.map(() => '---'), ...rows].map(row => `| ${row.map(cell => String(cell).replaceAll('|', '\\|')).join(' | ')} |`).join('\n');
const list = rows => rows.map(([title, text]) => `- **${title}**: ${text}`).join('\n');
const answers = questions => questions.map(({ question, answer }) => `### ${question}\n\n${answer}`);
const ended = text => /[.!?]$/.test(text) ? text : text + '.';

/** How to connect one app. */
export const appGuide = app => page(`# Connect Digivated to ${app.name}`, `Where it works: ${app.where}.`, connectText(app));
/** One part of the API’s ground rules. */
export const partGuide = (part, level = '#') => page(`${level} ${part.title}`, part.text, part.code && [part.code.title + ':', fence('', part.code.text)], part.table && table(part.table.head, part.table.rows)).trimEnd();
/** One tool: what it does, what it takes, one example and its answer. */
export const toolGuide = (item, level = '#') => page(
  `${level} ${item.name}`, item.about, `${item.scope ? `Needs a sign-in or key with \`${item.scope}\`.` : 'Works without a key.'} In the API it is \`${item.method} /api/v1${item.path}\`.`,
  item.fields.length > 0 && item.fields.map(field => `- \`${field.name}\`${field.needed ? ' (required)' : ''}: ${[field.about && ended(field.about), field.kind].filter(Boolean).join(' ')}`).join('\n'),
  'Example:', fence('bash', codeFor('curl', item.request)), 'Example answer:', fence('json', JSON.stringify(item.answer, null, 2)),
).trimEnd();
let operations;
export const toolItems = () => operations ??= operationGroups().flatMap(group => group.operations);

export const homeGuide = () => page(
  '# Digivated API and MCP server', homeIntro, `Your first request:`, fence('bash', `curl "${API_URL}/leaderboard?limit=3"`),
  '## Three ways in', waysIn(TOOLS.length).map(([path, name, about]) => `- [${name}](${link(path)}): ${about}`).join('\n'),
  `MCP server: \`${MCP_URL}\`. Documentation on its own: \`${MCP_URL}/docs\`. API: \`${API_URL}\`.`,
  '## In your own agent', agentIntro, agentCode.map(item => [`### ${item.name}, ${item.title}`, fence('bash', item.install), fence('js', item.text)]), `${agentKey} Keys are made in [your dashboard](${KEYS_URL}).`,
  '## Free, with clear limits', list(terms),
  '## Files for agents', agentFiles.map(([path, about]) => `- [${path}](${link(path)}): ${about}`).join('\n'),
  '## Questions', answers(homeQuestions),
);
export const connectGuide = () => page(
  '# Connect Digivated to your AI', connectIntro, `The address for every app is \`${MCP_URL}\`. Some apps only look for a sign-in while they connect, and for those it is \`${LOGIN_URL}\`. The steps below use the right one.`,
  connectApps.map(app => [`## ${app.name}`, `Where it works: ${app.where}.`, connectText(app)]),
  '## What it can do', GROUPS.map(group => [`### ${group.title}`, group.about, group.tools.map(name => `- \`${name}\`: ${toolByName.get(name).title}`).join('\n')]),
  '## You stay in control', list(control), '## Questions', answers(connectQuestions),
);
export const referenceGuide = () => page(
  '# Digivated API reference', `Every address begins with \`${API_URL}\`. You send and get JSON, and times are in UTC. Reading what is public needs no key. The whole API is also in [one OpenAPI file](${SITE}/openapi.json).`,
  basics.map(part => partGuide(part, '##')), operationGroups().map(group => [`## ${group.title}`, group.about, group.operations.map(item => toolGuide(item, '###'))]),
);

const CALLBACK = 'http://localhost:8765/callback';
/** The sign-in for an app or an agent that nobody has set up before, one step after another. */
export const authGuide = () => page(
  '# Signing in to Digivated', 'How an app or an AI agent gets permission to act for a maker on Digivated, step by step. Everything public works without any of this.',
  `Digivated is its own OAuth 2.1 server. The same sign-in covers the MCP server at \`${RESOURCES.mcp}\` and the API at \`${RESOURCES.api}\`.`,

  '## Discover', 'Ask for anything that needs an account without a token. The answer is a 401 with a `WWW-Authenticate` header that says where to start:',
  fence('http', 'WWW-Authenticate: ' + askToSignIn('api', { error: 'invalid_token', message: 'Sign in to Digivated to use this.' })),
  `1. Read the protected resource metadata (RFC 9728): [for the MCP server](${metadataUrl('mcp')}) or [for the API](${metadataUrl('api')}).\n2. Read the authorization server metadata (RFC 8414): <${SITE}/.well-known/oauth-authorization-server>. Every address below is in it.`,

  '## Pick a method', table(['You are', 'Use'], [
    ['An AI app that speaks MCP', `Connect to \`${RESOURCES.mcp}\`. The app does every step below by itself.`],
    ['A script or an agent for one maker', `A personal key. The maker makes it in [the dashboard](${KEYS_URL}) in a few seconds, picks its permissions and gives it to you as \`DIGIVATED_KEY\`. Go to “Use the access_token”.`],
    ['An app that many makers use', 'OAuth: register, send the maker to the sign-in, and exchange the code.'],
    ['An assistant that can’t sign anyone in', `A [launch link](${SITE}/developers/api#launch-link). It opens the launch form with your draft filled in, and the maker signs in on the site and submits it.`],
    ['Still building', `The sandbox. \`${SANDBOX.api}\` and \`${SANDBOX.mcp}\` need no key, and \`${TEST_KEY}\` is a key that does the same at the normal addresses. It speaks for a made-up maker, and nothing is saved. [How test mode answers](${SITE}/developers/api#sandbox).`],
  ]),
  'Ask only for the permissions you need:', table(['Permission', 'What it allows'], Object.entries(SCOPES).map(([id, scope]) => ['`' + id + '`', scope.detail])),

  '## Register', `An app can use a client ID metadata document: an https address it owns, sent as the \`client_id\`, with a JSON document there that names the app and its \`redirect_uris\`. There is nothing to register.`,
  'Any other app registers itself with one request (RFC 7591). No account and no secret are needed:',
  fence('bash', `curl ${serverMetadata.registration_endpoint} \\\n  -H "Content-Type: application/json" \\\n  -d '{ "client_name": "My agent", "redirect_uris": ["${CALLBACK}"] }'`),
  'The answer has a `client_id`. Keep it and use it again. A `redirect_uri` is an https address, an address on the same computer with any port, or an app’s own link.',

  '## Claim', 'The maker gives the permission, and an agent cannot do this part alone. Open this address in the maker’s browser:',
  fence('', `${serverMetadata.authorization_endpoint}\n  ?response_type=code\n  &client_id=CLIENT_ID\n  &redirect_uri=${encodeURIComponent(CALLBACK)}\n  &scope=${ALL_SCOPES.slice(0, 2).join('+')}\n  &resource=${encodeURIComponent(RESOURCES.api)}\n  &state=RANDOM_TEXT\n  &code_challenge=BASE64URL_SHA256_OF_THE_VERIFIER\n  &code_challenge_method=S256`),
  `They sign in, see what the app asks for and switch off what they don’t want. Then the browser returns to your \`redirect_uri\` with \`code\`, \`state\` and \`iss\`. Check that \`state\` is yours and that \`iss\` is \`${SITE}\`. PKCE with S256 is required. The request stays open for an hour and the code works once, for five minutes.`,

  '## Exchange', 'Trade the code for tokens:',
  fence('bash', `curl ${serverMetadata.token_endpoint} \\\n  -d grant_type=authorization_code \\\n  -d client_id=CLIENT_ID \\\n  -d code=CODE \\\n  -d redirect_uri=${CALLBACK} \\\n  -d code_verifier=THE_VERIFIER`),
  fence('json', JSON.stringify({ access_token: 'dga_…', token_type: 'Bearer', expires_in: 3600, refresh_token: 'dgr_…', scope: ALL_SCOPES.slice(0, 2).join(' ') }, null, 2)),
  'The access token works for an hour. Before it ends, send `grant_type=refresh_token` with the `refresh_token` and `client_id` to the same address. You get a new pair every time, so keep the newest one. A connection that nobody uses for 90 days ends by itself.',

  '## Use the access_token', 'Send the token, or a personal key, with each request:',
  fence('bash', `curl ${RESOURCES.api}/me \\\n  -H "Authorization: Bearer $DIGIVATED_KEY"`),
  'A token for the API works at the API, and a token for the MCP server works at the MCP server. A personal key works at both.',

  '## Errors', table(['Answer', 'What it means', 'What to do'], [
    ['401 `sign_in_required` or `invalid_token`', 'There is no token, or it has ended.', 'Use the refresh token. If that fails too, ask the maker to sign in again.'],
    ['403 `missing_permission` or `insufficient_scope`', 'The maker did not allow this.', 'Send them to the sign-in again with the `scope` named in the header.'],
    ['400 `invalid_grant`', 'The code or refresh token was used before or has ended.', 'Start again at “Claim”.'],
    ['400 `invalid_redirect_uri`', 'The return address is missing or not safe.', 'Register one of the kinds named under “Register”.'],
    ['`error=access_denied` in the redirect', 'The maker said no.', 'Stop, and say what won’t work without it.'],
    ['429', 'Too many requests.', 'Wait the seconds in `Retry-After`.'],
  ]),

  '## Revocation', `Send either token to \`${serverMetadata.revocation_endpoint}\` (RFC 7009) and the whole connection ends:`,
  fence('bash', `curl ${serverMetadata.revocation_endpoint} -d token=TOKEN`), `Makers can do the same in [the dashboard](${KEYS_URL}) at any time, and it works at once.`,

  '## What is not offered', 'Digivated has no `agent_auth` block. It takes no `identity_assertion`, ID-JAG or `service_auth`, and has no `identity_endpoint` where an agent can sign up without a person. Every connection belongs to a maker who said yes.',
  `More: [connect an AI app](${SITE}/developers/mcp), [API reference](${SITE}/developers/api), [privacy](${SITE}/privacy).`,
);
