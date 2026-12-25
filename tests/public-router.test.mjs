import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { makePublicRouter } from '../server/public-router.mjs';

test('shared deployment entry preserves each original URL, method, body and headers', async () => {
  for (const route of ['content', 'saved-item', 'project-views']) {
    const req = { url: `/api/${route}?type=resource&id=example`, method: route === 'project-views' ? 'POST' : 'GET', headers: { origin:'https://digivated.com' }, body:{ fixture:true } };
    const res = {};
    let calls = 0;
    const router = makePublicRouter({ [route]: async (incoming, outgoing) => { assert.equal(incoming,req); assert.equal(outgoing,res); calls++; return 'handled'; } });
    assert.equal(await router(req,res),'handled');
    assert.equal(calls,1);
  }
});
test('unknown routes cannot invoke handlers, including prototype properties', () => {
  const router = makePublicRouter({ content:()=>assert.fail('unexpected dispatch') });
  for (const path of ['/api/unknown','/api/toString','/api/content/extra','/content']) {
    const headers={}; let body;
    const res={setHeader:(k,v)=>headers[k]=v,end:v=>body=JSON.parse(v)};
    router({url:path},res);
    assert.equal(res.statusCode,404); assert.equal(headers['Cache-Control'],'no-store'); assert.equal(body.error,'Not found.');
  }
});
test('retired community pages redirect without carrying old post or contact identifiers', () => {
  const router = makePublicRouter({});
  for (const [path, destination] of [['/creators?post=old-post', '/community'], ['/inbox/?id=old-contact', '/dashboard']]) {
    const headers = {};
    const res = {setHeader:(name,value)=>headers[name]=value,end(){}};
    router({url:path},res);
    assert.equal(res.statusCode,308);
    assert.equal(headers.Location,destination);
  }
});
test('deployment keeps all capabilities with the dedicated scheduled News worker on Pro', () => {
  const entries=readdirSync(new URL('../api/',import.meta.url)).filter(name=>name.endsWith('.js'));
  assert.ok(entries.includes('weekly-digest.js'));
  assert.equal(entries.includes('sitemap.js'), true);
  assert.equal(entries.includes('google-site-verification.js'), true);
  for (const name of ['[route].js','projects.js','submissions.js','admin.js','stripe-webhook.js','x-connect.js','x-research.js','x-publish.js']) assert.ok(entries.includes(name));
});
