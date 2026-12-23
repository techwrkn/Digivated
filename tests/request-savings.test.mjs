import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeCreatorProfileHandler } from '../server/creator-profile.mjs';
import { makePublicHandler } from '../server/public-community.mjs';
import { storageKey } from '../server/admin-store.mjs';
import { projectLogoVersion } from '../server/project-display-logo.mjs';
import { reusable, reuseAssets } from '../qa/asset-cache.mjs';

const alice = '123e4567-e89b-42d3-a456-426614174000';
const png = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64');

async function request(handler, url, headers = {}) {
  const sent = {};
  const res = { setHeader(name, value) { sent[name.toLowerCase()] = value; }, getHeader: name => sent[name.toLowerCase()], end(body) { this.body = body; } };
  await handler({ method: 'GET', url, headers }, res);
  return { status: res.statusCode, headers: sent };
}
const store = values => async ([command, ...args]) => {
  if (command === 'GET') return values[args[0]] ?? null;
  if (command === 'MGET') return args.map(key => values[key] ?? null);
  return null;
};

test('a public photo is kept only by the visitor’s own browser, for ten minutes', async () => {
  const redis = store({ ['digivated:creator:profile:' + alice]: JSON.stringify({ name: 'Alice', public: true, hasLogo: true }), ['digivated:creator:logo:' + alice]: png });
  const reply = await request(makeCreatorProfileHandler({ redis, env: {} }), '/api/creator-profile?logo=' + alice);
  assert.equal(reply.status, 200);
  assert.equal(reply.headers['cache-control'], 'private, max-age=600');
  assert.equal(reply.headers['vercel-cdn-cache-control'], 'no-store');
});

test('a private photo, a missing photo and account data are never kept', async () => {
  const redis = store({ ['digivated:creator:profile:' + alice]: JSON.stringify({ name: 'Alice', mergedInto: 'another-account', hasLogo: true }), ['digivated:creator:logo:' + alice]: png });
  const handler = makeCreatorProfileHandler({ redis, env: {}, verifyAccount: async req => req.headers.authorization ? { id: alice } : null });
  for (const [url, headers, status] of [
    ['/api/creator-profile?logo=' + alice, { authorization: 'Alice' }, 200],
    ['/api/creator-profile?logo=' + alice, {}, 404],
    ['/api/creator-profile?action=avatar', { authorization: 'Alice' }, 200],
  ]) {
    const reply = await request(handler, url, headers);
    assert.equal(reply.status, status);
    assert.equal(reply.headers['cache-control'], 'private, no-store');
  }
});

test('a project logo is kept for a week only under its exact current version', async () => {
  const record = { id: 'sample', name: 'Sample', url: 'https://sample.example/', description: 'A sample project', creator: 'Alice', category: 'Productivity', status: 'approved', consent: true, image: png, date: '2026-12-01T00:00:00.000Z' };
  const redis = store({ 'digivated:public:submission:sample': '1', [storageKey('submission', 'sample')]: JSON.stringify(record) });
  const handler = makePublicHandler('projects', { redis });
  const current = await request(handler, `/api/projects?image=sample&v=${projectLogoVersion(record)}`);
  assert.equal(current.status, 200);
  assert.equal(current.headers['cache-control'], 'public, max-age=604800');
  assert.equal(current.headers['vercel-cdn-cache-control'], 'public, s-maxage=600, stale-while-revalidate=86400');
  for (const url of ['/api/projects?image=sample', '/api/projects?image=sample&v=000000000000'])
    assert.equal((await request(handler, url)).headers['cache-control'], 'public, max-age=600, stale-while-revalidate=86400');
});

test('static logos have a browser lifetime and other media keep the default', () => {
  const { headers } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url)));
  const rules = headers.filter(rule => rule.source.startsWith('/media/project-logos/'));
  const lifetime = path => rules.filter(rule => {
    const pattern = rule.source.replace(/:file\((.*)\)$/, '($1)');
    return new RegExp('^' + pattern + '$').test(path);
  }).map(rule => rule.headers[0].value);
  assert.deepEqual(lifetime(`/media/project-logos/${alice}.webp`), ['public, max-age=600']);
  assert.deepEqual(lifetime(`/media/project-logos/${alice}.9b11d564b758.png`), ['public, max-age=86400']);
  assert.deepEqual(lifetime('/media/launchai-rocket-mark.webp'), []);
});

test('the monitor reuses files but never pages, live data or other sites', () => {
  const origin = 'https://digivated.com';
  for (const path of ['/theme.js', '/_astro/a.css', '/fonts/geist-variable.woff2', '/api/projects?image=a&v=b', '/api/creator-profile?logo=a'])
    assert.equal(reusable(origin + path, origin), true, path);
  for (const path of ['/', '/news', '/api/projects', '/api/projects?ranking=1', '/api/wall', '/api/creator-profile?id=a', '/api/site-activity', '/llms.txt'])
    assert.equal(reusable(origin + path, origin), false, path);
  assert.equal(reusable('https://www.googletagmanager.com/gtag.js', origin), false);
  assert.equal(reusable(origin + '/theme.js', origin, 'POST'), false);
});

test('the monitor downloads a good file once and asks for a broken file every time', async () => {
  let handler, matches;
  const calls = {}, cache = new Map(), answers = [];
  const context = { route: async (matcher, run) => { matches = matcher; handler = run; } };
  await reuseAssets(context, 'https://digivated.com', cache);
  const open = async (path, status = 200, fail = false) => {
    const address = 'https://digivated.com' + path;
    assert.equal(matches(new URL(address)), true);
    await handler({
      request: () => ({ method: () => 'GET', url: () => address }),
      fetch: async () => { calls[path] = (calls[path] || 0) + 1; if (fail) throw Error('offline'); return { status: () => status, headers: () => ({ 'content-type': 'text/css', 'content-encoding': 'br', 'content-length': '9' }), body: async () => Buffer.from('ok') }; },
      fulfill: async answer => { answers.push([path, answer.status, answer.headers]); },
      continue: async () => { answers.push([path, 'continued']); },
      fallback: async () => {},
    });
  };
  await open('/a.css'); await open('/a.css');
  await open('/gone.css', 404); await open('/gone.css', 404);
  await open('/late.css', 200, true); await open('/late.css');
  assert.deepEqual(calls, { '/a.css': 1, '/gone.css': 2, '/late.css': 2 });
  assert.deepEqual(answers.map(([path, status]) => [path, status]), [['/a.css', 200], ['/a.css', 200], ['/gone.css', 404], ['/gone.css', 404], ['/late.css', 'continued'], ['/late.css', 200]]);
  assert.deepEqual(answers[0][2], { 'content-type': 'text/css' });
});

// Runs the workflow's own gate script with a stand-in for the GitHub command line.
function gate({ event = 'schedule', passed = '', failed = 'none', mode = 'ACTIVE', broken = false }) {
  const workflow = readFileSync(new URL('../.github/workflows/qa-monitor.yml', import.meta.url), 'utf8');
  const script = workflow.split('        id: switch\n')[1].split('        run: |\n')[1].split('      - uses:')[0].replace(/^ {10}/gm, '');
  const dir = mkdtempSync(join(tmpdir(), 'digivated-gate-'));
  const gh = join(dir, 'gh');
  writeFileSync(gh, `#!/bin/bash
case "$2" in
  *mode.json*) echo '{"mode":"${mode}"}' | base64 ;;
  *artifacts*) ${broken ? 'echo \'{"message":"Not Found"}\'; exit 1' : `echo "${passed}"`} ;;
  *status=failure*) ${broken ? 'echo \'{"message":"Not Found"}\'; exit 1' : `echo "${failed}"`} ;;
esac
`);
  chmodSync(gh, 0o755);
  const output = join(dir, 'output');
  writeFileSync(output, '');
  const run = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', script], { encoding: 'utf8', env: { ...process.env, PATH: dir + ':' + process.env.PATH, GITHUB_OUTPUT: output, GITHUB_REPOSITORY: 'a/b', EVENT: event, DEPLOY_ENV: 'Production', BYPASS: '' } });
  const active = readFileSync(output, 'utf8').trim();
  rmSync(dir, { recursive: true, force: true });
  assert.equal(run.status, 0, run.stderr);
  return active;
}
const ago = hours => new Date(Date.now() - hours * 3600000).toISOString().replace(/\.\d+Z$/, 'Z');

test('a timed run is skipped only after a recent pass with no later failure', () => {
  assert.equal(gate({ passed: ago(1) }), 'active=false');
  assert.equal(gate({ passed: ago(1), failed: ago(3) }), 'active=false');
  assert.equal(gate({ passed: ago(2), failed: ago(1) }), 'active=true');
  assert.equal(gate({ passed: ago(5) }), 'active=true');
  assert.equal(gate({ passed: '' }), 'active=true');
  assert.equal(gate({ broken: true }), 'active=true');
});
test('deployments and manual runs are never skipped, and STOP still wins', () => {
  assert.equal(gate({ event: 'deployment_status', passed: ago(1) }), 'active=true');
  assert.equal(gate({ event: 'workflow_dispatch', passed: ago(1) }), 'active=true');
  assert.equal(gate({ mode: 'STOP' }), 'active=false');
});
