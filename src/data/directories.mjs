import { comparisons } from './launch-options.mjs';
import { DOMAIN_RATING } from './domain-rating.mjs';
// Editorial register. URL is the publisher's entry point. Empty fields mean unknown.
// name | URL | focus | lowest listed USD | advertised follow conditions | timing | advice | evidence | instant USD
const records = `
Product Hunt|www.producthunt.com/launch|Launch|0||Scheduled|Lead with a clear demo and prepare a maker comment for launch day.|help.producthunt.com/en/articles/17734646-8-launch-faq-and-myths
Uneed|www.uneed.best/submit-a-tool|Launch|0|Free launch with 20 upvotes, or qualifying paid launch|Queue|Use the waiting list if your date is flexible. Fast-track and choosing a specific date are separate upgrades.|www.uneed.best/pricing
Digivated|digivated.com/submit|Launch|0|Verified badge or Instant Launch|Queue|The free listing lasts 30 days. Choose Instant Launch for a permanent spot on The Floor.|digivated.com/pricing|1
Fazier|fazier.com/submit|Launch|0|Premium launch|Within 30 days|Basic review requires a homepage or footer link. Use Lite for immediate or scheduled publication.||29
DevHunt|devhunt.org/login|Developer|0|Paid launch only|Launch week|List a developer tool for a permanent nofollow page. A scheduled launch costs $49.|devhunt.org/faq
Findly.tools|findly.tools/submit|Launch|0|Badge or premium|Review|Choose the free badge route for one link or a paid listing if you cannot add a badge.|findly.tools/pricing
PeerPush|peerpush.com/submit|Launch|0||Queue|Free submissions wait for a launch slot. Check the live queue before paying to skip it.|peerpush.com/submit|45
Smol Launch|smollaunch.com/pricing|Launch|0||Weekly|Free entry requires a badge and votes for five other launches. Premium lets you choose an open week.
TinyLaunch|www.tinylaunch.com/dashboard/products/new|Launch|0|Top three or premium|Queue|Pick Standard if you can wait. Premium skips the queue and includes a link.|www.tinylaunch.com/pricing
Open Launch|open-launch.com/projects/submit|Launch|12|Premium|Next day on premium|The free calendar was full at review. Check for reopened slots before paying.|open-launch.com/pricing
LaunchIgniter|launchigniter.com/submit|Launch|0|Weekly winners or paid plan|Weekly|Verify the badge before requesting a free review. Prepare to share your page during its featured week.|launchigniter.com/pricing
LaunchVault|www.launchvault.dev/projects/submit|Launch|0|Top three with badge or premium|Weekly|The free schedule requires a verified badge and a domain rating of at least 10.|www.launchvault.dev/pricing
Firsto|firsto.co/projects/submit|Launch|0|Daily top three with badge or premium|Queue|The standard queue can run months. A paid next-day launch removes the badge requirement.|firsto.co/pricing
LaunchBoard|www.launchboard.dev/dashboard/submit|Launch|0|Paid launch|Badge or paid|List with a badge or buy a single launch. Check which plan includes a permanent link.|www.launchboard.dev/pricing
Launching Next|www.launchingnext.com/submit/|Launch|0||Review|Send a short startup pitch. The optional upgrade speeds up consideration without guaranteeing publication.
LaunchNest|launchnest.io/submit|Launch|0|Featured listing|Community vote|Use the free listing to collect votes. Featured placement includes a permanent followed link.|launchnest.io/pricing
Twelve Tools|twelve.tools/submit|Launch|0|Free with backlink or featured|Review|Check the free link-back requirements before submitting. Featured removes that requirement.
SumoDir|sumodir.com/submit|Launch|0|Free with backlink or premium|Within 14 days|Free listings require a link back. Premium skips the review queue and removes that condition.|sumodir.com/pricing|15
Turbo0|turbo0.com/submit|Launch|0|Free and paid plans|Within 14 days|The free tier needs a backlink and DR above 10. Check the Basic conditions for immediate publication.|turbo0.com/pricing|29.90
ShowMySites|www.showmysites.com/how-to-submit-website|Launch|0|Active reciprocal link or badge|Verification|Keep the badge or reciprocal link live if you want the listing link to stay followed.|www.showmysites.com/pricing
Indie.Deals|indie.deals/submit|Launch|19||Within 72 hours|Standard goes through review. Pro skips the queue and features your deal for 15 days.|indie.deals/pricing|49
IndieVoice|indievoice.app/submit|Launch|0|Verified free plan|Within 7 days|Start with the reviewed listing. Consider the monthly feature only if you need faster placement.
PitchWall|pitchwall.co/submit|Launch|0|Free and paid launches|Minimum 30 days on free plan|Prepare your launch materials while the free submission is in the queue.
Micro SaaS Examples|www.microsaasexamples.com/submit|SaaS|3|Pro or Featured|Within 7 days|Basic requires a permanent backlink. Pro includes a followed link and review within 24 hours.
Trustpilot|trustpilot.com|SaaS|0||Business profile|Claim your business profile to manage customer reviews and respond publicly.|business.trustpilot.com/pricing
AI Tool Board|aitoolboard.com/submit|AI|0||Review|Basic submissions await review. Use the official product URL and check paid placement separately.|aitoolboard.com/pricing
AIFinder|aifinder.site/submit|AI|0|Standard listing|Within 72 hours|Send a working AI product for review and check the listing link after publication.|aifinder.site/pricing
LaunchAI|launchai.tools/submit-ai-tool|AI|0|Published product pages|Verification|Verify a LaunchAI badge for the free route or use the paid option to publish without a badge.|launchai.tools/pricing
Toolkitly|www.toolkitly.com/submit|AI|29||Usually 48 hours|Paid listings receive editorial review. Make your domain and demo accessible to reviewers.|www.toolkitly.com/pricing
CSS Design Awards|www.cssdesignawards.com/submit|Design|50||Jury review|Submit a live site and credit the design and development team.
Launchy|www.launchy.tools/submit|Launch|0|Top three by votes or paid launch|Weekly batch|Free products join the next available batch. Highlight publishes instantly.|www.launchy.tools/pricing|19
DailyPings|dailypings.com/submit|Launch|0|Free while badge is active, or premium|Badge verification|Add a homepage badge to publish free or choose Premium to publish immediately without a badge.|dailypings.com/pricing|19
EarlyHunt|earlyhunt.com/submit|Launch|0|Top three on free plan or premium|Queue|Free entry requires a badge and starts with a nofollow link. Check the winner rules before submitting.|earlyhunt.com/pricing
`.trim().split('\n');

export const checked = '2026-12-29';
export const ratingSource = 'https://ahrefs.com/';
// Ahrefs public-domain-rating-free, dr3. Publish only domains with an editorial
// pricing check AND a direct DR reading from the Dec 29 snapshot.
const verified = {
  "producthunt.com": 92,
  "uneed.best": 77,
  "digivated.com": DOMAIN_RATING, // read again on Dec 30
  "fazier.com": 86,
  "devhunt.org": 72,
  "findly.tools": 83,
  "peerpush.com": 80,
  "smollaunch.com": 77,
  "tinylaunch.com": 75,
  "open-launch.com": 71,
  "launchigniter.com": 76,
  "launchvault.dev": 67,
  "firsto.co": 58,
  "launchboard.dev": 54,
  "launchingnext.com": 59,
  "launchnest.io": 72,
  "twelve.tools": 86,
  "sumodir.com": 71,
  "turbo0.com": 82,
  "showmysites.com": 74,
  "indie.deals": 59,
  "indievoice.app": 49,
  "pitchwall.co": 77,
  "microsaasexamples.com": 48,
  "trustpilot.com": 94,
  "aitoolboard.com": 31,
  "aifinder.site": 52,
  "launchai.tools": 32,
  "toolkitly.com": 14,
  "cssdesignawards.com": 80,
  "launchy.tools": 33,
  "dailypings.com": 71,
  "earlyhunt.com": 66
};
// Direct anchors to digivated.com in the public HTML. Scope is one profile per site.
const samples = {
  'twelve-tools':['twelve.tools/digivated','noopener'],
  turbo0:['turbo0.com/item/digivated','noopener noreferrer'],
  fazier:['fazier.com/launches/digivated','noreferrer'],
  peerpush:['peerpush.com/p/digivated','noopener'],
  sumodir:['sumodir.com/item/digivated',''],
  showmysites:['www.showmysites.com/techwrk/digivated/','noopener'],
  launchnest:['launchnest.io/p/digivated','noopener noreferrer nofollow'],
};
export const directories = records.map((line, index) => {
  const [name, host, focus, price, follow, timing, advice, source, instant] = line.split('|');
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  const url = 'https://' + host;
  const domain = new URL(url).hostname.replace(/^www\./,'');
  const dr = verified[domain];
  if (!price || !Number.isFinite(dr) || dr < 0 || dr > 100) throw new Error('Missing directory verification for '+domain);
  const sample = samples[slug];
  const evidence = sample ? {
    url:'https://' + sample[0], rel:sample[1], checked:'2026-12-29',
    link:sample[1].includes('nofollow') ? 'Nofollow' : 'Followed',
  } : null;
  return { evidence, priceChecked:checked, name, slug, path: '/directories/' + slug, url, domain, focus,
    price: price === '0' ? 'Free' : '$' + price,
    follow, timing, advice, source: source ? 'https://' + source : url, instant: instant ? '$' + instant : '',
    dr, added: index, checked };
});
export const views = {
  all: ['All','Startup directories','Compare places to launch a product by audience, entry cost, link conditions and timing. Save a shortlist and track your submissions.'],
  free: ['Free','Free startup directories','Find launch sites with a free submission route. Check badge requirements, eligibility and queue times before you submit.'],
  dofollow: ['Dofollow','Dofollow directories','Compare directories that advertise followed links. Check which plans, placements or badges qualify before submitting.'],
  instant: ['Instant','Instant launch directories','Compare immediate publication options and the price of skipping the queue. Check plan conditions at the source.'],
  ai: ['AI','AI tool directories','List an AI app, model or agent. Compare AI directories and find the publisher’s submission page, entry terms and review process.'],
  saas: ['SaaS','SaaS launch directories','Compare SaaS directories by entry fee, review time and link terms. Check the official sources before listing your software.'],
  new: ['Recently added','New directory listings','Browse the 24 latest additions to Digivated’s directory catalog. Check listing terms, compare sites and save your shortlist.'],
  leaderboard: ['Leaderboard','Directory leaderboard','Compare Ahrefs Domain Ratings for startup directories and marketplaces, with dated sources and listing terms.'],
};
export function entries(view) {
  switch (view) {
    case 'free': return entries('leaderboard').filter(d => d.price === 'Free');
    case 'dofollow': return entries('leaderboard').filter(d => d.follow);
    case 'instant': return entries('leaderboard').filter(d => d.instant);
    case 'ai': case 'saas': return entries('leaderboard').filter(d => d.focus.toLowerCase() === view);
    case 'new': return directories.slice(-24).reverse();
    case 'all': case 'leaderboard':
      return [...directories].sort((a,b) => b.dr-a.dr || a.name.localeCompare(b.name));
    default: return directories;
  }
}
export const viewPath = key => '/directories' + (key === 'all' ? '' : '/' + key);
export const directoryPages = [
  ...comparisons.map(c=>[c.path,c.name+' alternatives',c.intro]),
  ['/tools/launch-cost','Launch cost calculator','Compare entry fees and instant publication prices across startup directories and total your launch budget.'],
  ...Object.entries(views).map(([key, [,title,desc]]) => [viewPath(key), title, desc]),
  ['/directories/guides','Directory launch guides','Find the official submission page, entry price, backlink conditions and Ahrefs Domain Rating for each verified launch directory.'],
  ['/directories/submit','List your directory','Directory owners list free while any official Digivated badge stays live on their site with a followed link, rechecked daily. Or $10 once through Stripe for a permanent followed listing with no badge. Owner listings are labeled and carry no Domain Rating until verified. The 33 verified entries keep checked prices and Ahrefs Domain Rating.'],
  ['/directories/tracker','Submission tracker','Build a directory launch plan, mark submissions as sent or live and export your saved sites to CSV. Your tracker stays in this browser.'],
  ['/tools/backlink-checker','Backlink checker','Inspect a link in pasted HTML for nofollow, sponsored and UGC attributes.'],
  ['/launch-statistics','Launch statistics','Compare daily rankings, directory prices and review windows.'],
  ...directories.map(d => [d.path, d.name, d.advice]),
];

// Use confirmed entry rates only. A free tier can have extra conditions.
export function launchPlan(audience, budget, limit) {
  let estimated = 0;
  const plan = [];
  const candidates = directories.filter(d => d.focus === audience || d.focus === 'Launch')
    .sort((a,b) => Number(b.focus === audience) - Number(a.focus === audience));
  for (const d of candidates) {
    const amount = d.price === 'Free' ? 0 : d.price.startsWith('$') ? Number(d.price.slice(1)) : NaN;
    if (!Number.isFinite(amount) || estimated + amount > budget) continue;
    estimated += amount;
    plan.push(d);
    if (plan.length === limit) break;
  }
  return { plan, estimated };
}
