import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withCardProfiles} from '../server/card-profiles.mjs';
import {byline} from '../server/home-render.mjs';
import {directoryRows} from '../server/directory-rows.mjs';

const id='11111111-1111-4111-8111-111111111111';
const project={id:'sample',creator:'Old name',name:'App',pageUrl:'/projects/app',url:'https://example.org'};
const record={...project,accountId:id};
const key='digivated:creator:profile:'+id;
const redisFor=data=>async ([op,...keys])=>{
 assert.equal(op,'MGET');
 return keys.map(k=>data[k]??null);
};

test('public credit refreshes after upload and exposes only the safe display fields',async()=>{
 const data={[key]:JSON.stringify({name:'Ada',email:'private@example.org'})};
 const lookup=()=>withCardProfiles(redisFor(data),[record],[project]);
 const [initial]=await lookup();
 assert.match(byline(initial),/creator\?id=/);
 assert.doesNotMatch(byline(initial),/<img/);
 data[key]=JSON.stringify({name:'Ada & Jo',hasLogo:true,email:'private@example.org'});
 const [updated]=await lookup();
 assert.deepEqual(updated.cardProfile,{name:'Ada & Jo',id,hasLogo:true});
 for(const html of [byline(updated),directoryRows([updated])]){
  assert.match(html,/creator-profile\?logo=/);
  assert.match(html,/By Ada &amp; Jo/);
 }
 assert.match(byline({...updated,hunted:true}),/Submitted by Ada/);
});

test('explicit guest links only apply to makers, never inferred from matching names',async()=>{
 const data={['digivated:submission:guest-maker:sample']:id,[key]:JSON.stringify({name:'Sam'})};
 const [guest]=await withCardProfiles(redisFor(data),[project],[project]);
 assert.equal(guest.cardProfile.id,id);
 const [shared]=await withCardProfiles(redisFor(data),[project],[{...project,hunted:true}]);
 assert.equal(shared.cardProfile,undefined);
});
test('missing, merged and unavailable profiles leave the original listing intact',async()=>{
 for(const redis of [redisFor({}),redisFor({[key]:JSON.stringify({name:'Ada',mergedInto:id})}),async()=>{throw Error('offline');}]){
  assert.deepEqual(await withCardProfiles(redis,[record],[project]),[project]);
 }
});
