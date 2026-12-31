import test from 'node:test';
import assert from 'node:assert/strict';
import { comparisons } from '../src/data/launch-options.mjs';
import { directories } from '../src/data/directories.mjs';
import { discoverySources } from '../src/lib/discovery-sources.mjs';
import { indexablePublicPagePaths } from '../src/data/public-pages.mjs';
test('comparison picks are distinct, sourced, and indexable',()=>{
  for(const group of comparisons){
    assert.ok(indexablePublicPagePaths.includes(group.path));
    const keys=[group.slug,...group.options.map(row=>row[0])];
    assert.equal(new Set(keys).size,4);
    for(const key of keys) assert.match(directories.find(d=>d.slug===key).source,/^https:/);
  }
  assert.ok(indexablePublicPagePaths.includes('/tools/launch-cost'));
});
test('AI referrals are exact hosts and remain distinct from organic search',()=>{
  const rows=['chatgpt.com / referral','www.perplexity.ai / organic','google / organic','notchatgpt.com / referral','chatgpt.com.fake / referral'].map(label=>({label,sessions:2}));
  assert.deepEqual(discoverySources(rows),{ai:rows.slice(0,2),search:[rows[2]]});
});
