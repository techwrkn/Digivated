import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {primaryLinks,workspaceLinks,moreLinks,footerGroups,footerSocial} from '../src/data/site-navigation.mjs';
import {footerSections,footerCompany} from '../src/data/footer.mjs';
import {floorCategories} from '../server/floor-categories.mjs';
import {lineIcons} from '../src/lib/line-icons.mjs';
test('shared public destinations use canonical current routes without repeated footer links',async()=>{
 const header=[...primaryLinks,...workspaceLinks,...moreLinks];
 const footer=footerGroups.flatMap(group=>group.links);
 assert.equal(new Set(header.map(([href])=>href)).size,header.length);
 assert.deepEqual(primaryLinks.map(([href])=>href),['/','/daily','/news','/community','/directories']);
 assert.deepEqual(workspaceLinks.map(([href])=>href),['/submit','/dashboard','/saved']);
 assert.deepEqual(moreLinks.map(([href])=>href),['/how-to-launch','/pricing','/faq','/about']);
 for(const [href,label,icon] of [...primaryLinks,...workspaceLinks,...moreLinks])assert.ok(lineIcons[icon],`${label} (${href}) has a line icon`);
 assert.equal(new Set(footer.map(([href])=>href)).size,footer.length);
 for(const [link] of [...header,...footer]){
  if(!link.startsWith('/'))continue;
  const href=link.split(/[?#]/)[0];
  assert.ok(!['/membership','/directory','/promote','/founding-members','/people'].includes(href));
  const base=href==='/'?'/index':href;
  await readFile(new URL('../src/pages'+base+'.astro',import.meta.url)).catch(()=>readFile(new URL('../src/pages'+base+'/index.astro',import.meta.url)));
 }
 const config=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
 assert.equal(config.redirects.find(r=>r.source==='/pricing'),undefined,'/pricing is the shop page');
 for(const [source,destination] of [['/winners','/daily'],['/directory','/products'],['/discover','/products'],['/projects','/products'],['/categories','/products'],['/points','/pricing']]){
  assert.ok(![...header,...footer].some(([href])=>href===source));
  assert.deepEqual(config.redirects.find(r=>r.source===source),{source,destination,permanent:true});
 }
 for(const source of ['/membership','/promote','/founding-members']){
  assert.deepEqual(config.redirects.find(r=>r.source===source),{source,destination:'/pricing',permanent:true});
 }
});

test('footer socials retain X and Pinterest without a Product Hunt icon',()=>{
 assert.ok(footerSocial.some(([brand])=>brand==='x'));
 assert.ok(footerSocial.some(([brand])=>brand==='pinterest'));
 assert.ok(!footerSocial.some(([brand,href])=>brand==='producthunt'||href.includes('producthunt.com')));
});

test('every footer link is unique, final and has a page',async()=>{
 const links=[...footerSections.flatMap(([,items])=>items),...footerCompany];
 assert.equal(new Set(links.map(([,href])=>href)).size,links.length);
 assert.equal(new Set(links.map(([label])=>label)).size,links.length);
 const {redirects}=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
 const {publicPagePaths}=await import('../src/data/public-pages.mjs');
 for(const [label,href] of links){
  assert.ok(!redirects.some(rule=>rule.source===href&&!rule.has),`${label} must not redirect`);
  if(href.startsWith('/categories/')){assert.ok(Object.hasOwn(floorCategories,href.slice(12)),href);continue;}
  if(/\.(md|txt)$/.test(href)||publicPagePaths.includes(href))continue;
  await readFile(new URL('../src/pages'+href+'.astro',import.meta.url)).catch(()=>readFile(new URL('../src/pages'+href+'/index.astro',import.meta.url)));
 }
});
