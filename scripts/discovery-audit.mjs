// Run after npm run build. Optional private input: {rows: Search Console query/page rows, answers: [{engine,prompt,mentioned,citations:[url]}]}.
import { readFileSync,existsSync } from 'node:fs';
import { indexablePublicPagePaths as paths } from '../src/data/public-pages.mjs';
import { comparisons } from '../src/data/launch-options.mjs';
import { directories } from '../src/data/directories.mjs';
const read=path=>readFileSync(path,'utf8');
const input=process.argv[2]?JSON.parse(read(process.argv[2])):{};
const origin='https://digivated.com';
const watched=[...comparisons.map(c=>c.path),'/tools/launch-cost','/launch-statistics',...directories.map(d=>d.path)];
const incoming=new Map(watched.map(path=>[path,new Set()]));
const errors=[];
for(const path of paths){
  const file='dist'+(path==='/'?'':path)+'/index.html';
  if(!existsSync(file))continue;
  const html=read(file);
  const body=(html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||html).replace(/<footer\b[^>]*class="wall-footer[\s\S]*?<\/footer>/g,'');
  for(const [,link] of body.matchAll(/<a\b[^>]*?href="(\/[^"#?]*)/g)){
    if(link!==path)incoming.get(link)?.add(path);
  }
}
for(const [path,links] of incoming){
  const file='dist'+path+'/index.html';
  if(!links.size)errors.push('No incoming links '+path);
  if(!existsSync(file)||!read(file).includes('href="'+origin+path+'"'))errors.push('Check canonical '+path);
  if(!existsSync('dist'+path+'.md'))errors.push('Missing Markdown '+path);
}
const queries=new Map();
for(const {keys:[query,url],impressions,clicks,position} of input.rows||[]){
  if(new URL(url).origin!==origin||impressions<10)continue;
  if(!queries.has(query))queries.set(query,[]);
  queries.get(query).push({url,impressions,clicks,position});
}
const overlap=[...queries].filter(([,pages])=>new Set(pages.map(p=>p.url)).size>1);
const opportunities=[...queries].flatMap(([query,pages])=>pages.filter(p=>p.position>=4&&p.position<=20).map(p=>({query,...p}))).sort((a,b)=>b.impressions-a.impressions).slice(0,25);
const results=new Map(),sites=new Map();
for(const {engine,mentioned,citations} of input.answers||[]){
  const domains=new Set(citations.map(url=>new URL(url).hostname.replace(/^www\./,'')));
  const row=results.get(engine)||{samples:0,mentions:0,cited:0};
  row.samples++;if(mentioned===true)row.mentions++;if(domains.has('digivated.com'))row.cited++;
  results.set(engine,row);
  for(const host of domains)if(host!=='digivated.com')sites.set(host,(sites.get(host)||0)+1);
}
console.log(JSON.stringify({errors,links:[...incoming].map(([path,set])=>[path,set.size]),overlap,opportunities,engines:[...results],citationProspects:[...sites].sort((a,b)=>b[1]-a[1])},null,2));
if(errors.length)process.exitCode=1;
