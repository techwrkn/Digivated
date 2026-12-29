import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { aiFiles, catalog, docsCard, serverCard } from '../server/mcp/files.mjs';
import { makePagesHandler } from '../server/mcp/pages.mjs';
import { aiPlace } from '../server/mcp/routes.mjs';
import { TOOLS } from '../server/mcp/tools.mjs';
import { agentFiles } from '../src/data/agent-files.mjs';
import { connectApps } from '../src/data/ai-connect.mjs';
import { basics } from '../src/data/api-basics.mjs';
import { connectQuestions } from '../src/data/developer-text.mjs';
import { resourceGroups } from '../src/data/link-resources.mjs';
import { directoryPages } from '../src/data/directories.mjs';
import { publicPagePaths } from '../src/data/public-pages.mjs';
import { markdownPath, pageOfMarkdown } from '../src/lib/markdown-pages.mjs';
import { pageMarkdown } from '../src/lib/page-markdown.mjs';
import { aiApps } from './helpers/ai-apps.mjs';

const SITE = 'https://digivated.com', live = Boolean(process.env.DIGIVATED_TEST_REDIS_PORT);
const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')), files = aiFiles();
const pages = readdirSync(new URL('../src/pages', import.meta.url), { recursive: true }).filter(name => name.endsWith('.astro') && !name.includes('['))
  .map(name => '/' + name.replace(/\.astro$/, '').replace(/(^|\/)index$/, '')).map(path => path.replace(/(.)\/$/, '$1'));

/** An address pattern of vercel.json as a regular expression: names, groups, their repeats and an optional last slash. */
function pattern(source) {
  const group = at => { let depth = 0, end = at; do { if (source[end] === '\\') end++; else if (source[end] === '(') depth++; else if (source[end] === ')') depth--; end++; } while (depth); return end; };
  let said = '', at = 0;
  while (at < source.length) {
    const name = /^:\w+/.exec(source.slice(at))?.[0] || '';
    if (name || source[at] === '(') {
      const from = at + name.length, end = source[from] === '(' ? group(from) : from, inside = end > from ? source.slice(from + 1, end - 1) : '[^/]+?', many = /^[*+?]/.exec(source.slice(end))?.[0] || '';
      if (many && said.endsWith('/')) said = said.slice(0, -1) + `(?:/${many === '?' ? `(?:${inside})` : `(?:${inside})(?:/(?:${inside}))*`})${many === '+' ? '' : '?'}`;
      else said += `(?:${inside})${many}`;
      at = end + many.length;
    } else if (source.startsWith('{/}?', at)) { said += '/?'; at += 4; } else if (source[at] === '\\') { said += source.slice(at, at + 2); at += 2; } else { said += source[at] === '.' ? '\\.' : source[at]; at++; }
  }
  return new RegExp(`^${said}$`);
}
const headersFor = path => Object.assign({}, ...vercel.headers.filter(rule => !rule.has && !rule.missing && pattern(rule.source).test(path)).map(rule => Object.fromEntries(rule.headers.map(({ key, value }) => [key, value]))));
const sentTo = path => vercel.rewrites.find(rule => !rule.has && pattern(rule.source).test(path))?.destination;

test('a rewrite never adds a field nobody asked for', () => {
  // Vercel puts every named part that the destination leaves out into the query, and the API refuses fields it does not know.
  for (const { source, destination } of vercel.rewrites) {
    for (const [, name] of source.replaceAll('(?:', '(').matchAll(/:([A-Za-z_]\w*)/g)) assert.match(destination, new RegExp(`:${name}\\b`), `${source} would add “${name}” to ${destination}`);
  }
});

test('every address for agents reaches the code that answers it', () => {
  const places = {
    '/mcp': '/api/mcp', '/mcp/': '/api/mcp', '/mcp/docs': '/api/mcp', '/mcp/sandbox': '/api/mcp', '/mcp/sandbox/': '/api/mcp', '/mcp/no-payments': '/api/mcp', '/mcp/no-payments/': '/api/mcp', '/api/sandbox/v1': '/api/v1', '/api/sandbox/v1/': '/api/v1', '/ask': '/api/ask', '/products/feed.jsonl': '/api/schema-feed', '/products/llms.txt': '/api/ai-pages', '/news/llms.txt': '/api/ai-pages', '/p/orbit.md': '/api/ai-pages',
    ...Object.fromEntries(['authorize', 'token', 'register', 'revoke'].map(step => ['/oauth/' + step, '/api/oauth'])),
    ...Object.fromEntries(['oauth-protected-resource', 'oauth-protected-resource/mcp', 'oauth-protected-resource/mcp/no-payments', 'oauth-protected-resource/api/v1', 'oauth-authorization-server', 'oauth-authorization-server/mcp'].map(path => ['/.well-known/' + path, '/api/oauth-discovery'])),
    ...Object.fromEntries(TOOLS.flatMap(tool => ['/api/v1', '/api/sandbox/v1'].map(base => [base + tool.rest[1].replace(/\{\w+\}/g, 'x'), '/api/v1']))),
  };
  for (const [path, place] of Object.entries(places)) {
    assert.equal(sentTo(path), place, path);
    assert.equal('/api/' + aiPlace(path), place, path + ' in the router');
  }
  // The consent page is a file of its own, and one more word after a known address is not that address.
  for (const path of ['/oauth/consent', '/mcpx', '/mcp/docs/server-card', '/mcp/server-card', '/mcp/sandboxes', '/mcp/payments', '/api/sandbox', '/api/sandbox/v2/me', '/asked', '/.well-known/ai-catalog.json']) assert.equal(sentTo(path), undefined, path);
});

test('someone who guesses where the sandbox is gets there', () => {
  const forward = path => vercel.redirects.find(rule => !rule.has && pattern(rule.source).test(path));
  for (const [path, place] of [['/sandbox', '/developers/api#sandbox'], ['/docs/sandbox', '/developers/api#sandbox'], ['/developers/sandbox/', '/developers/api#sandbox'], ['/api/sandbox', '/api/sandbox/v1'], ['/api/sandbox/', '/api/sandbox/v1']]) {
    assert.deepEqual([forward(path)?.destination, forward(path)?.permanent], [place, false], path);
  }
  for (const path of ['/sandboxes', '/api/sandbox/v1', '/api/sandbox/v1/me', '/developers', '/mcp/sandbox', '/docs']) assert.equal(forward(path), undefined, path);
});

test('public pages have a Markdown address, and private ones never do', () => {
  const given = vercel.redirects.filter(rule => rule.destination === '/:path.md').map(rule => pattern(rule.source));
  assert.equal(given.length, 2, 'One rule reads the Accept header and one knows agent browsers.');
  const open = [...publicPagePaths.filter(path => path !== '/'), ...resourceGroups.map(group => '/tools/' + group.slug), '/p/orbit', '/categories/ai-tools', '/threads/a-first-thread', '/creator/ada-moreno', '/@ada', '/daily/2026-12-27', '/news/a-story-0123456789abcdef01234567'];
  for (const path of open) {
    assert.equal(markdownPath(path), path + '.md', path);
    assert.equal(pageOfMarkdown(path + '.md'), path);
    for (const rule of given) assert.ok(rule.test(path) && rule.test(path + '/'), `${path} is missing in vercel.json`);
  }
  assert.equal(markdownPath('/'), '/index.md');
  assert.equal(pageOfMarkdown('/index.md'), '/');
  const closed = [...pages.filter(path => path !== '/' && !publicPagePaths.includes(path) && !/^\/tools\//.test(path)), '/threads/new', '/threads/thread', '/oauth/authorize', '/mcp', '/api/v1/me', '/ask', '/p/orbit/edit', '/llms.txt'];
  assert.ok(closed.includes('/dashboard') && closed.includes('/admin') && closed.includes('/oauth/consent'));
  for (const path of closed) {
    assert.equal(markdownPath(path), '', path);
    for (const rule of given) assert.ok(!rule.test(path), `${path} must stay out of the Markdown rules`);
  }
});

test('each file says what it is, and any app may read it', () => {
  const kinds = [[/\.md$/, 'text/markdown; charset=utf-8'], [/server-card$/, 'application/mcp-server-card+json'], [/\/(?:ai-catalog|ard)\.json$/, 'application/ai-catalog+json'], [/\/api-catalog$/, 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"'], [/\.json$/, 'application/json; charset=utf-8']];
  for (const [path, text] of Object.entries(files)) {
    const headers = headersFor(path), kind = kinds.find(([name]) => name.test(path));
    if (kind) assert.equal(headers['Content-Type'], kind[1], path);
    assert.equal(headers['Access-Control-Allow-Origin'], '*', path);
    assert.ok(text.endsWith('\n') && text.length > 100, path);
    if (/json$|card$|catalog$/.test(path)) assert.doesNotThrow(() => JSON.parse(text), path);
    if (/\.(?:md|txt)$/.test(path)) assert.match(text, /^(?:---\n[\s\S]+?\n---\n+)?# \S/, `${path} has no title`);
  }
  // A copy on another address names the page it belongs to, so search engines show the page.
  assert.equal(headersFor('/pricing.md').Link, '<https://digivated.com/:path>; rel="canonical"');
  assert.equal(headersFor('/index.md').Link, '<https://digivated.com/>; rel="canonical"');
  assert.equal(headersFor('/auth.md').Link, undefined);
  // The same address answers a person and an agent differently, and a cache has to know.
  for (const path of ['/', '/index.md', '/pricing.md', '/p/orbit.md']) assert.equal(headersFor(path).Vary, 'Accept', path);
  for (const place of ['/index.md', '/llms.txt', '/openapi.json', '/developers', '/.well-known/api-catalog']) assert.ok(headersFor('/').Link.includes(`<${place}>`), place);
});

test('the file that proves the domain to the MCP registry is plain text at its own address', () => {
  // The registry follows no redirect and wants one record a line: github.com/modelcontextprotocol/registry, authentication.
  const path = '/.well-known/mcp-registry-auth', record = readFileSync(new URL('../public' + path, import.meta.url), 'utf8');
  const [, key] = /^v=MCPv1; k=ed25519; p=([A-Za-z0-9+/]{43}=)\n$/.exec(record);
  assert.equal(Buffer.from(key, 'base64').length, 32);
  assert.equal(headersFor(path)['Content-Type'], 'text/plain; charset=utf-8');
  assert.equal(sentTo(path), undefined);
  assert.ok(!vercel.redirects.some(rule => !rule.has && pattern(rule.source).test(path)));
});

test('the listing in the MCP registry is the server that is live', () => {
  // docs/app-directories.md says how to send a newer one.
  const listed = JSON.parse(readFileSync(new URL('../docs/mcp-registry.json', import.meta.url), 'utf8')), card = serverCard();
  assert.deepEqual([listed.name, listed.title, listed.description, listed.websiteUrl], [card.name, card.title, card.description, SITE]);
  assert.deepEqual(listed.remotes, [{ type: 'streamable-http', url: card.remotes[0].url }]);
  for (const { src } of listed.icons) assert.ok(readFileSync(new URL('../public' + src.slice(SITE.length), import.meta.url)).length, src);
});

test('the server cards and the catalog describe what is really there', () => {
  for (const [card, address] of [[serverCard(), SITE + '/mcp'], [docsCard(), SITE + '/mcp/docs']]) {
    assert.match(card.name, /^com\.digivated\/[a-z-]+$/);
    assert.match(card.version, /^\d+\.\d+\.\d+$/);
    assert.ok(card.title.length <= 100 && card.description.length <= 100, card.name);
    assert.equal(card.remotes[0].url, address);
    assert.ok(card.remotes[0].supportedProtocolVersions.includes('2025-06-18'));
  }
  for (const path of ['/mcp/server-card', '/.well-known/mcp/server-card.json']) assert.equal(files[path], files['/server-card']);
  assert.equal(files['/.well-known/ard.json'], files['/.well-known/ai-catalog.json']);
  const { entries } = catalog();
  assert.equal(new Set(entries.map(item => item.identifier)).size, entries.length);
  for (const { url, displayName, description, representativeQueries } of entries) {
    assert.ok(files[url.replace(SITE, '')], `${displayName} points to a file that is not made: ${url}`);
    assert.ok(description.length > 40 && representativeQueries.length >= 2, displayName);
  }
  for (const { name, description, url, digest } of JSON.parse(files['/.well-known/agent-skills/index.json']).skills) {
    const text = files[url], [, top] = /^---\n([\s\S]+?)\n---\n/.exec(text);
    assert.equal(digest, 'sha256:' + createHash('sha256').update(text).digest('hex'), name);
    assert.ok(url.includes(`/${name}/`) && top.includes(`name: ${name}`) && top.includes(description), name);
    assert.ok(/^[a-z0-9-]{1,64}$/.test(name) && description.length <= 1024, name);
  }
  for (const [path] of agentFiles) assert.ok(files[path] || ['/llms.txt', '/ask'].includes(path.split('?')[0]), path);
});

test('no file for agents holds a dead link', () => {
  const assets = readdirSync(new URL('../public', import.meta.url), { recursive: true }).map(name => '/' + name);
  const known = new Set([...assets, ...pages, ...directoryPages.map(([path]) => path), ...Object.keys(files), ...publicPagePaths.map(markdownPath), ...resourceGroups.flatMap(group => ['/tools/' + group.slug, `/tools/${group.slug}.md`]), '/llms.txt', '/llms-full.txt', '/sitemap.xml']);
  const shapes = [/^\/(?:p|creator|threads|news|daily|badge|categories)\/[^/]+$/, /^\/@[^/]+$/, /^\/api\/v1(?:\/|$)/, /^\/api\/ref\/[^/]+$/];
  const anchors = { '/developers/api': [...TOOLS.map(tool => tool.name), ...basics.map(part => part.id)], '/developers/mcp': [...connectApps.map(app => app.id), ...connectQuestions.map(item => item.id)] };
  let seen = 0;
  for (const [file, text] of Object.entries(files)) {
    for (const [found] of text.matchAll(/https:\/\/digivated\.com[^\s"'<>)\]`\\,*]*/g)) {
      const { pathname, hash } = new URL(found.replace(/[.:;?]+$/, '')), path = decodeURI(pathname).replace(/(.)\/$/, '$1');
      seen++;
      assert.ok(known.has(path) || sentTo(path) || shapes.some(shape => shape.test(path)) || /[{}]|YOUR|SLUG/.test(path), `${file} links to ${found}`);
      if (hash && anchors[path]) assert.ok(anchors[path].includes(hash.slice(1)), `${file} links to a part that is not there: ${found}`);
    }
  }
  assert.ok(seen > 300, `Only ${seen} links were found.`);
});

test('a page turns into clean Markdown', () => {
  const text = pageMarkdown(`<!doctype html><html><head><title>x</title></head><body><nav><a href="/menu">Menu</a></nav><main>
    <p>Section name</p><h1>How the <em>board</em> works</h1><p>Points decide the <b>rank</b>. Read <a href="/pricing">the prices</a>.<br>Or ask.</p>
    <div aria-hidden="true">Decoration</div><p hidden>Later</p><p role="status">Loading…</p><form><label>Name</label><input></form><button>Press</button><script>alert(1)</script>
    <h2>Steps</h2><ol><li>Sign up</li><li>Submit<ul><li>A name</li><li>A logo</li></ul></li></ol>
    <table><thead><tr><th>Way</th><th>Points</th></tr></thead><tbody><tr><td>Upvote</td><td>1</td></tr><tr><td>A | B</td><td>2</td></tr></tbody></table>
    <dl><div><dt>Cost</dt><dd>One dollar</dd></div></dl><details><summary>Is it free?</summary><p>Yes, it is.</p></details>
    <pre><code>curl https://digivated.com/api/v1
  | jq .</code></pre><a href="/submit"><b>Launch</b><span>Takes a minute</span></a><a href="javascript:alert(1)">Bad</a>
  </main><footer>Footer</footer></body></html>`, '/how-the-floor-works');
  assert.equal(text, [
    '# How the *board* works', 'Page: https://digivated.com/how-the-floor-works', 'Points decide the **rank**. Read [the prices](https://digivated.com/pricing).\nOr ask.', '## Steps',
    '1. Sign up\n\n2. Submit\n\n   - A name\n   - A logo', '| Way | Points |\n| --- | --- |\n| Upvote | 1 |\n| A \\| B | 2 |', '- **Cost**: One dollar', '### Is it free?', 'Yes, it is.',
    '```\ncurl https://digivated.com/api/v1\n  | jq .\n```', '[Launch](https://digivated.com/submit): Takes a minute Bad',
  ].join('\n\n') + '\n');
  assert.equal(pageMarkdown('<main><p>No title</p></main>', '/x'), null);
  assert.equal(pageMarkdown('<p>No main part</p>', '/x'), null);
});

test('pages that change all day are written when someone asks', { skip: !live }, async t => {
  const app = await aiApps({ redisDb: 15, handlers: { '\\.md$|/llms\\.txt$|^/nothing': makePagesHandler } });
  t.after(() => app.close());
  const get = async (path, options) => { const answer = await fetch(app.url + path, options); return { status: answer.status, headers: answer.headers, text: await answer.text() }; };
  const all = await Promise.all(['/index.md', '/products.md', '/p/orbit.md', '/categories/productivity.md', '/community.md', `/threads/${app.thread.slug}.md`, '/creator/ada.md', '/@ada.md', '/news.md', '/daily.md'].map(async path => ({ path, ...await get(path) })));
  for (const { path, status, headers, text } of all) {
    assert.equal(status, 200, `${path}: ${text}`);
    assert.equal(headers.get('content-type'), 'text/markdown; charset=utf-8');
    assert.match(headers.get('cache-control'), /s-maxage=60/);
    assert.equal(headers.get('access-control-allow-origin'), '*');
    assert.match(text, /^# \S[^\n]*\n\n/, path);
    assert.match(text, /Add \.md to the address of any page here[^\n]*\n$/, path);
    // Nothing that belongs to one person, and nothing that is not live yet.
    assert.doesNotMatch(text, /@example\.com|quillbox|cobalt-ci|marrow|undefined|null|NaN|\[object/i, path);
  }
  const text = path => all.find(item => item.path === path).text;
  assert.match(text('/index.md'), /1\. \[Tidepool\]\(https:\/\/digivated\.com\/p\/tidepool\)/);
  assert.match(text('/p/orbit.md'), /^# Orbit\n\nA calm calendar for small teams\n\nRank 2 on Digivated with 23 points/);
  assert.match(text('/creator/ada.md'), /Profile: https:\/\/digivated\.com\/creator\/ada-moreno/);
  assert.equal(text('/@ada.md'), text('/creator/ada.md'));

  const lists = await get('/products/llms.txt');
  assert.equal(lists.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.match(lists.text, /\[Tidepool\]\(https:\/\/digivated\.com\/p\/tidepool\.md\)/);

  for (const path of ['/p/quillbox.md', '/p/orbi.md', '/categories/nope.md', '/threads/nope.md', '/creator/nobody.md', '/daily/2020-01-01.md', '/dashboard.md', '/nothing', '/p/%3Cb%3E.md']) {
    const lost = await get(path);
    assert.equal(lost.status, 404, path);
    assert.match(lost.text, /^# Page not found\n[\s\S]+\/llms\.txt/, path);
    assert.doesNotMatch(lost.text, /<b>/);
  }
  const head = await get('/p/orbit.md', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.text, '');
  assert.equal((await get('/p/orbit.md', { method: 'POST' })).status, 405);
});
