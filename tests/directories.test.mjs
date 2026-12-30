import assert from 'node:assert/strict';
import test from 'node:test';
import { directories, entries, directoryPages } from '../src/data/directories.mjs';
import { runTool,toolByName } from '../server/mcp/tools.mjs';
import { indexablePublicPagePaths } from '../src/data/public-pages.mjs';
import { markdownPath } from '../src/lib/markdown-pages.mjs';
const api=(name,args)=>runTool({sells:true},toolByName.get(name),args);
test('directory routes, sources and verified subsets stay consistent',()=>{
  assert.equal(new Set(directoryPages.map(([path])=>path)).size,directoryPages.length);
  for(const d of directories){
    assert.equal(new URL(d.source).protocol,'https:');
    assert.ok(indexablePublicPagePaths.includes(d.path));
    assert.equal(markdownPath(d.path),d.path+'.md');
  }
  assert.ok(entries('free').every(d=>d.price==='Free'));
  assert.ok(entries('dofollow').every(d=>d.follow));
  assert.ok(entries('instant').every(d=>d.instant));
  assert.ok(entries('leaderboard').every((d,i,a)=>d.dr && (!i || d.dr<=a[i-1].dr)));
});
test('directory tools handle partial data, duplicate input and a zero budget',async()=>{
  assert.equal((await api('get_directory',{directory:'DevHunt'})).directories[0].slug,'devhunt');
  assert.equal((await api('search_directories',{query:'xyz-does-not-exist'})).total,0);
  await assert.rejects(api('compare_directories',{sites:'uneed,uneed'}));
  const results=await api('find_dofollow_directories',{});
  assert.ok(results.directories.every(d=>d.follow_terms));
  const plan=await api('build_launch_plan',{audience:'AI',budget_usd:0});
  assert.equal(plan.estimated_usd,0);
  assert.equal(plan.directories[0].audience,'AI');
  assert.ok(plan.directories.every(d=>d.entry==='Free'));
});
test('source badges require matching publisher domains and scoped link evidence', async()=>{
  const host = url=>new URL(url).hostname.replace(/^www\./,'');
  for(const site of directories) {
    assert.ok(Number.isFinite(site.dr) && site.priceChecked);
    if(site.priceChecked) {
      assert.ok(host(site.source)===site.domain || host(site.source).endsWith('.'+site.domain));
      assert.notEqual(site.price,'Check site');
    }
    if(site.evidence) {
      assert.equal(host(site.evidence.url),site.domain);
      assert.equal(site.evidence.link,/nofollow|ugc|sponsored/i.test(site.evidence.rel)?'Nofollow':'Followed');
    }
  }
  const launch = (await api('get_directory',{directory:'LaunchNest'})).directories[0];
  assert.equal(launch.link_sample.link,'Nofollow');
  assert.equal(launch.follow_terms,'Featured listing');
});
