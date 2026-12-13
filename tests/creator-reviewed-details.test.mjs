import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewedCreatorDetails } from '../server/creator-reviewed-details.mjs';

const id='d910f499-0721-43f9-957a-438936228cf4';
const p={name:'Rajkumar Thirunavukkarasu',website:'https://superlurk.com/'};
const logo='/api/projects?image=14333124-c7e2-4731-85df-3f62be4d4ffb&v=b4e897cdc312';
const project={name:'Superlurk',url:'https://superlurk.com/',image:logo};

test('a reviewed creator borrows the logo and bio only from their own matching public launch',()=>{
 const fields=reviewedCreatorDetails(id,p,[project]);
 assert.equal(fields.logoUrl,logo);
 assert.match(fields.bio,/Builds Superlurk/);
 assert.deepEqual(reviewedCreatorDetails(id,p,[]),{});
 assert.deepEqual(reviewedCreatorDetails(id,p,[{...project,url:'https://wrong.example'}]),{});
 assert.deepEqual(reviewedCreatorDetails(id,{...p,website:'https://wrong.example'},[project]),{});
 assert.deepEqual(reviewedCreatorDetails('someone-else',p,[project]),{});
 assert.deepEqual(reviewedCreatorDetails(id,{...p,name:'Changed profile'},[project]),{});
 assert.equal(reviewedCreatorDetails(id,p,[{...project,image:'https://other.example/logo.png'}]).logoUrl,undefined);
});
test('custom logo and bio win, and no saved profile data is touched',()=>{
 const custom=Object.freeze({...p,bio:'My own bio',hasLogo:true});
 assert.deepEqual(reviewedCreatorDetails(id,custom,[project]),{});
 assert.equal(custom.bio,'My own bio');
});
test('verified links only fill blanks without changing the existing website',()=>{
 const kamran='8c86d463-edd8-4ba1-bf0a-51694afb8ded';
 const profile={name:'kamran zafar',website:'https://kamranzafar4343.github.io/portfolio_kz'};
 assert.deepEqual(reviewedCreatorDetails(kamran,profile,[]),{github:'https://github.com/kamranzafar4343',linkedin:'https://www.linkedin.com/in/kamranzafar4343'});
 assert.deepEqual(reviewedCreatorDetails(kamran,{...profile,github:'https://github.com/custom',linkedin:'https://www.linkedin.com/in/custom'},[]),{});
});
