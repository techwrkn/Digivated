// Display-only fills for existing public profiles. A creator's own fields always win.
const reviewed = new Map([
  // Logo and product description from each creator's own published launch.
  ['d910f499-0721-43f9-957a-438936228cf4', {name:'Rajkumar Thirunavukkarasu', site:'https://superlurk.com/', project:'Superlurk', bio:'Builds Superlurk, a tool for finding posts, creators, and conversations across social networks.'}],
  ['8a18cbb1-fbfb-4000-9d40-e5fd86a349b7', {name:'CompressVid', site:'https://compressvid.io/', project:'CompressVid', bio:'An online video compressor that lets you choose a target file size.'}],
  ['9133f552-f1e9-4795-84ed-73756073a038', {name:'Preetham', site:'https://www.zipora.online/', project:'Zipora', bio:'Builds Zipora, a browser toolkit for working with PDFs, images, and videos.'}],
  // GitHub links matched to the portfolios supplied on the creator profiles.
  // The same portfolio links directly to this LinkedIn profile (checked 2026-12-13).
  ['8c86d463-edd8-4ba1-bf0a-51694afb8ded', {name:'kamran zafar', site:'https://kamranzafar4343.github.io/portfolio_kz', github:'https://github.com/kamranzafar4343', linkedin:'https://www.linkedin.com/in/kamranzafar4343'}],
  // https://profiles.wordpress.org/m615926/ lists both the saved personal website and GitHub.
  ['c8249d29-4659-4235-9ae3-f251ba552093', {name:'Oberon Lai', site:'https://oberonlai.blog/', github:'https://github.com/oberonlai'}],
  // Short descriptions from each existing creator bio and its own product or company site.
  ['8368fb43-2898-4b53-94fa-7847dc0803c2', {name:'Cell-Media Brisbane', site:'https://cell-media.com/brisbane/', headline:'eLearning and compliance software'}],
  ['f07c324e-11ef-4c7c-bf82-1c3c0bdae35b', {name:'Motion Control AI', site:'https://motioncontrolai.online/', headline:'Motion-guided AI video editor'}],
  ['68cc17a7-052f-4b32-a477-d8eba63ffcff', {name:'Digital Love Letter', site:'https://digitalloveletter.online/', headline:'Create digital letters with photos and music'}],
  ['e89d2693-ace8-4e03-a1a5-b853ecade2ba', {name:'InMinutes', site:'https://inminutes.app/', headline:'AI website builder for businesses'}],
  ['6aee1863-8e23-4fad-b2fa-939a56e17cd2', {name:'Flyne AI', site:'https://flyne.ai/', headline:'AI video generator for text and images'}],
]);
const normalizeSite = value => {
  try {const u = new URL(value); return u.origin + u.pathname.replace(/\/+$/, '');}
  catch {return '';}
};
const blank = value => !String(value ?? '').trim();

export function reviewedCreatorDetails(id, profile, projects) {
  const entry=reviewed.get(id);
  if(!entry || entry.name!==profile.name || normalizeSite(entry.site)!==normalizeSite(profile.website))return {};
  // Only reuse a logo while the reviewed project is still published and linked to this same creator.
  const project=entry.project && projects.find(p=>p.name===entry.project && normalizeSite(p.url)===normalizeSite(entry.site));
  if(entry.project && !project)return {};
  const details={};
  for(const field of ['bio','headline','github','linkedin']){
    if(entry[field] && blank(profile[field]))details[field]=entry[field];
  }
  if(!profile.hasLogo && project && /^\/(?:api\/projects\?image=|media\/project-logos\/)/.test(project.image || '')){
    details.logoUrl=project.image;
  }
  return details;
}
