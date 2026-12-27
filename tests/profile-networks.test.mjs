import test from 'node:test';
import assert from 'node:assert/strict';
import {profileLink,networks} from '../src/lib/profile-networks.mjs';
import {profileExtras,publicExtras} from '../server/creator-profile.mjs';

test('social handles support each listed platform and discard tracking parameters',()=>{
 for(const id of Object.keys(networks)){
  const url=profileLink('@ada',id);
  assert.ok(url.startsWith('https://'),id);
  assert.equal(profileLink(url+'?utm_source=post#share'),url);
 }
 assert.equal(profileLink('youtube.com/@ada'),'https://youtube.com/@ada');
 assert.equal(profileLink('ada','instagram'),'https://instagram.com/ada');
});
test('extra profiles cannot leak credentials, bypass hidden LinkedIn, or spoof hosts',()=>{
 for(const value of ['https://linkedin.com/in/ada','javascript:alert(1)','https://x.com.attacker.com/ada','https://user:pass@x.com/ada','https://x.com/',null,{},'data:text/html,hello']){
  assert.ok(profileExtras({socialLinks:[value]}).error);
  assert.deepEqual(publicExtras({socialLinks:[value]}).socialLinks,[]);
 }
 assert.ok(profileExtras({socialLinks:['x.com/ada','https://x.com/ada']}).error);
 assert.ok(profileExtras({socialLinks:Array.from({length:14},(_,i)=>'x.com/a'+i)}).error);
});
test('omission differs from explicitly clearing links for older clients',()=>{
 assert.equal(Object.hasOwn(profileExtras({}).fields,'socialLinks'),false);
 assert.deepEqual(profileExtras({socialLinks:[]}).fields.socialLinks,[]);
 const fields=profileExtras({socialLinks:['instagram.com/ada','youtube.com/@ada']}).fields;
 assert.deepEqual(publicExtras(fields).socialLinks,['https://instagram.com/ada','https://youtube.com/@ada']);
});
