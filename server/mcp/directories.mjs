import { z } from 'zod';
import { directories, ratingSource, checked, launchPlan } from '../../src/data/directories.mjs';
import { ApiError } from './data.mjs';
import { OFFER } from './offers.mjs';

const audience = z.enum(['AI','SaaS','Developer','Design','Launch']).describe('Primary audience or general launch board');
const filters = {
  audience: audience.optional(),
  free: z.boolean().default(false).describe('Only show sites with a free route'),
  limit: z.number().int().min(1).max(30).default(10).describe('Maximum number of sites'),
};
const site = z.object({
  slug:z.string(),name:z.string(),audience:z.string(),entry:z.string(),listing:z.string(),
  price_checked:z.string().nullable(),
  link_sample:z.object({url:z.string(),rel:z.string(),checked:z.string(),link:z.string()}).nullable(),
  follow_terms:z.string().nullable(),dr:z.number(),dr_attribution:z.string(),advice:z.string(),url:z.string(),source:z.string(),profile:z.string(),
});
const output = {directories:z.array(site),checked:z.string(),dr_source:z.string(),total:z.number()};
function result(ctx,items,limit=items.length) {
  const clean = value => ctx.sells === false && OFFER.test(value) ? 'See directory profile' : value;
  return {checked,dr_source:ratingSource,total:items.length,directories:items.slice(0,limit).map(d=>({
    slug:d.slug,name:d.name,audience:d.focus,entry:clean(d.price),listing:clean(d.timing),
    price_checked:d.priceChecked,link_sample:d.evidence,
    follow_terms:d.follow?clean(d.follow):null,dr:d.dr,dr_attribution:"Domain Rating by [Ahrefs](https://ahrefs.com/)",advice:clean(d.advice),
    url:ctx.sells === false ? 'https://'+d.domain : d.url,source:ctx.sells === false ? 'https://digivated.com'+d.path : d.source,profile:'https://digivated.com'+d.path,
  }))};
}
function lookup(key) {
  const q=key.trim().toLowerCase().replace(/^https?:\/\/(www\.)?/,'').split('/')[0];
  const d=directories.find(d=>[d.slug,d.name.toLowerCase(),d.domain].includes(q));
  if (!d) throw new ApiError(404,'Directory not found. Search directories first.');
  return d;
}
function selected(args) {
  return directories.filter(d=>(!args.audience || args.audience===d.focus) && (!args.free || d.price==='Free'));
}
export const directoryTools = [
  {
    name:'search_directories',title:'Find launch directories',rest:['GET','/directories'],
    description:'Search launch directories by name, domain or audience. Returns editorial notes, listing routes and the date checked.',
    input:{...filters,query:z.string().trim().max(100).default('').describe('Name, domain or topic')},output,
    run:(ctx,args)=>result(ctx,selected(args).filter(d=>[d.name,d.domain,d.focus,d.advice].join(' ').toLowerCase().includes(args.query.toLowerCase())),args.limit),
  },
  {
    name:'get_directory',title:'Read a directory profile',rest:['GET','/directories/{directory}'],
    description:'Look up one launch directory by name, domain or slug with its official entry point and submission conditions.',
    input:{directory:z.string().min(1).max(150).describe('Directory name, domain or slug')},output,
    run:(ctx,args)=>result(ctx,[lookup(args.directory)]),
  },
  {
    name:'compare_directories',title:'Compare launch sites',rest:['GET','/compare-directories'],
    description:'Compare two to six launch sites by audience, timing, link conditions and reported domain rating when available.',
    input:{sites:z.string().max(600).describe('Comma-separated directory names or slugs')},output,
    run:(ctx,args)=>{
      const sites=[...new Set(args.sites.split(',').map(lookup))];
      if(sites.length<2 || sites.length>6) throw new ApiError(400,'Choose two to six different sites.');
      return result(ctx,sites);
    },
  },
  {
    name:'find_dofollow_directories',title:'Find dofollow directories',rest:['GET','/dofollow-directories'],
    description:'Find sites advertising followed links. A free listing may have different link terms. Check follow_terms and source for eligibility.',
    input:filters,output,run:(ctx,args)=>result(ctx,selected(args).filter(d=>d.follow),args.limit),
  },
  {
    name:'build_launch_plan',title:'Plan a directory launch',rest:['GET','/launch-plan'],
    description:'Build an ordered submission plan for a product audience within a USD budget. Uses known entry rates. Does not submit anything.',
    input:{audience,budget_usd:z.number().min(0).max(10000).default(0).describe('Maximum total USD for listed entry tiers'),limit:filters.limit},
    output:{...output,steps:z.array(z.string()),estimated_usd:z.number()},
    run:(ctx,args)=>{
      const { plan, estimated } = launchPlan(args.audience, ctx.sells === false ? 0 : args.budget_usd, args.limit);
      return {...result(ctx,plan),estimated_usd:estimated,steps:['Prepare a demo, logo and one-line pitch for '+args.audience+' audiences.','Start with review queues. Confirm each eligibility rule before submitting.','Space out launches and record referral visits for each listing.']};
    },
  },
];
