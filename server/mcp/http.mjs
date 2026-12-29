// The address AI apps connect to: https://digivated.com/mcp. It answers the current protocol and the older one, keeps
// nothing between requests, and asks for a sign-in only when a tool needs one. /mcp?login asks for it straight away, for
// apps that only look for a sign-in while they connect. /mcp/sandbox answers everyone as the made-up maker of test mode,
// /mcp/no-payments is the same server with nothing to buy, and /mcp/docs serves the help on its own.
import { createMcpHandler, isLegacyRequest, WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server';
import { asApiError, makeContext, SITE } from './data.mjs';
import { TEST_KEY } from './limits.mjs';
import { noPayments } from './no-payments.mjs';
import { askToSignIn, checkToken, LOGIN, RESOURCES } from './oauth.mjs';
import { makeDocsServer, makeServer } from './server.mjs';
import { toolByName } from './tools.mjs';
import { addressOf, bearer, bodyOf, caller, limiter, openToAll, send, showRoom } from './wire.mjs';

const GUIDE = SITE + '/developers/mcp', GUIDES = { sandbox: SITE + '/developers/api#sandbox', 'no-payments': GUIDE + '#no-payments' };
// Many people can share the address of one AI provider, so visitors without a sign-in get more room than one person needs.
const visitors = limiter(600), makers = limiter(240);

const NEEDED = 'Sign in to Digivated to use this tool', FIRST = { status: 401, error: 'invalid_token', message: 'Sign in to Digivated to connect' };
/** What a call to a maker's tool is missing. The answer has to be a real 401 or 403, or apps never offer the sign-in. */
export function missing(messages, signed, known = toolByName) {
  const scopes = messages.flatMap(message => message?.method === 'tools/call' && known.get(message.params?.name)?.scope || []);
  if (!scopes.length) return null;
  if (!signed) return { status: 401, error: 'invalid_token', message: NEEDED, scopes: undefined };
  const lacking = scopes.filter(scope => !signed.scopes.includes(scope));
  return lacking.length ? { status: 403, error: 'insufficient_scope', message: 'The maker has to allow this first', scopes: [...new Set(['account:read', ...signed.scopes, ...lacking])] } : null;
}
const KEY = `send a personal key from ${SITE}/dashboard#ai-apps as a Bearer token`;
const hintFor = ({ kind, login }) => kind === 'no-payments' ? 'Sign in when your app offers it.' : login ? `Sign in when your app offers it, or ${KEY}.` : `If your app shows no sign-in page, connect it with ${LOGIN} instead, or ${KEY}.`;
const refuse = (req, res, { status, error, message, scopes }, at) => send(req, res, status, {
  error, error_description: message, ...(status === 401 ? { hint: hintFor(at) } : {}),
}, { headers: { 'WWW-Authenticate': askToSignIn(at.kind, { error, message, login: at.login, ...(scopes ? { scopes } : {}) }) } });
const rpcError = (req, res, status, code, message, id = null) => send(req, res, status, { jsonrpc: '2.0', id, error: { code, message } });

function webRequest(req, body) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) if (value !== undefined && !name.startsWith(':')) headers.set(name, String(value));
  // Every answer is one JSON body, so an app that only asks for JSON is served as well as one that also takes a stream.
  headers.set('accept', 'application/json, text/event-stream');
  headers.set('content-type', 'application/json');
  headers.delete('content-length');
  return new Request(addressOf(req), { method: 'POST', headers, body: JSON.stringify(body) });
}
// The app sent it wrong and is told so. That is not an error of this server, so it stays out of the log.
const SENT_WRONG = /^(?:Rejected inbound request|Unsupported protocol version|Bad Request|Not Acceptable|Parse error|Method not)/;
async function answer(server, req, body, authInfo) {
  const request = webRequest(req, body), options = { parsedBody: body, ...(authInfo ? { authInfo } : {}) };
  const onerror = error => { if (!SENT_WRONG.test(error.message)) console.error('MCP request failed', error.name); };
  if (await isLegacyRequest(request, body)) {
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    transport.onerror = onerror;
    const made = await server();
    await made.connect(transport);
    try { return await transport.handleRequest(request, options); } finally { await made.close(); }
  }
  // The server announces no changes, so an app that asks to listen gets an empty yes and a clean end, and nothing stays open.
  return createMcpHandler(server, { onerror }).fetch(request, options);
}

export function makeMcpHandler(deps = {}) {
  return async (req, res) => {
    if (openToAll(req, res, 'GET, POST, DELETE')) return;
    const url = addressOf(req), place = /\/(docs|sandbox|no-payments)\/?$/.exec(url.pathname)?.[1], docs = place === 'docs', sandbox = place === 'sandbox', login = !place && url.searchParams.has('login');
    const edition = place === 'no-payments' ? noPayments : null, at = { kind: edition?.kind || 'mcp', login }, guide = GUIDES[place] || GUIDE;
    if (req.method !== 'POST') {
      res.setHeader('Vary', 'Accept');
      if (['GET', 'HEAD'].includes(req.method) && /text\/html/i.test(req.headers.accept || '')) return send(req, res, 307, '', { headers: { Location: guide.slice(SITE.length) } });
      if (login && !req.headers.authorization) return refuse(req, res, FIRST, at);
      return send(req, res, 405, { error: 'method_not_allowed', message: 'This is Digivated’s MCP server. Add this address to an AI app, which will send POST requests to it.', guide }, { headers: { Allow: 'POST, OPTIONS' } });
    }
    // In the sandbox a key that was sent is not looked at, so nobody's account can be reached from there by mistake.
    const token = docs ? null : sandbox ? TEST_KEY : bearer(req), now = (deps.now || Date.now)();
    let signed = null;
    if (token || (!docs && req.headers.authorization)) {
      try { signed = token && await checkToken(makeContext(deps).redis(), token, RESOURCES[at.kind], { now, account: deps.account, env: deps.env }); }
      catch { return send(req, res, 503, { error: 'temporarily_unavailable', error_description: 'Digivated could not check the sign-in. Try again in a minute.' }, { headers: { 'Retry-After': '30' } }); }
      if (!signed) return refuse(req, res, { status: 401, error: 'invalid_token', message: 'This sign-in has ended' }, at);
    }
    const room = signed && !signed.user.test ? makers(signed.user.id) : visitors(caller(req));
    showRoom(res, room);
    if (!room.ok) return rpcError(req, res, 429, -32029, `Too many requests. Try again in ${room.reset} seconds.`);
    if (login && !signed) return refuse(req, res, FIRST, at);
    let body;
    try { body = await bodyOf(req); } catch (error) { return error.status === 413 ? rpcError(req, res, 413, -32600, error.message) : rpcError(req, res, 400, -32700, 'Parse error: the body is not valid JSON.'); }
    if (!body || typeof body !== 'object') return rpcError(req, res, 400, -32600, 'Send one JSON-RPC request.');
    const messages = Array.isArray(body) ? body : [body];
    // ChatGPT and Codex read the sign-in request from the tool's own answer, so theirs goes through to the tool.
    const lacks = docs || /^openai-mcp\//i.test(req.headers['user-agent'] || '') ? null : missing(messages, signed, edition?.toolByName);
    if (lacks) return refuse(req, res, lacks, at);
    try {
      const ctx = makeContext({ ...deps, user: signed?.user || null, scopes: signed?.scopes || [], ...(edition ? { sells: false, help: edition.help } : {}) });
      const authInfo = signed && { token, clientId: signed.client, scopes: signed.scopes, expiresAt: signed.expiresAt, resource: new URL(RESOURCES[at.kind]) };
      const reply = await answer(() => docs ? makeDocsServer(ctx) : makeServer(ctx, { sandbox, ...(edition ? { edition } : {}) }), req, body, authInfo);
      const text = await reply.text();
      return send(req, res, reply.status, text, { type: reply.headers.get('content-type') || 'application/json; charset=utf-8', headers: Object.fromEntries([...reply.headers].filter(([name]) => name.startsWith('mcp-') || name === 'www-authenticate')) });
    } catch (error) {
      asApiError(error);
      return rpcError(req, res, 500, -32603, 'Digivated could not answer that right now. Try again in a minute.', Array.isArray(body) ? null : body.id ?? null);
    }
  };
}
