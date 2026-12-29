// Editorial register. URL is the publisher's entry point. Empty fields mean unknown.
// name | URL | focus | lowest listed USD | advertised follow conditions | timing | advice | evidence | instant USD
const records = `
Product Hunt|www.producthunt.com/launch|Launch|0||Scheduled|Lead with a clear demo and prepare a maker comment for launch day.
Uneed|www.uneed.best/submit-a-tool|Launch|0||Queue|Use the waiting list if your date is flexible. Fast-track and choosing a specific date are separate upgrades.|www.uneed.best/pricing
Peerlist|peerlist.io/launchpad|Launch|0||Weekly|Verify your maker profile and build out the project before entering the weekly Launchpad.
Digivated|digivated.com/submit|Launch|0|Verified badge or Instant Launch|Queue|The free listing lasts 30 days. Choose Instant Launch for a permanent spot on The Floor.|digivated.com/pricing|1
Fazier|fazier.com/submit|Launch|0||Within 30 days|Basic review requires a homepage or footer link. Use Lite for immediate or scheduled publication.||29
BetaList|betalist.com/submit|Launch|Paid||Selection|Bring an early-stage startup with a working sign-up page. Paying for submission does not guarantee selection.|betalist.com/faq
DevHunt|devhunt.org/login|Developer|0|Paid launch only|Launch week|List a developer tool for a permanent nofollow page. A scheduled launch costs $49.|devhunt.org/faq
Findly.tools|findly.tools/submit|Launch|0|Badge or premium|Review|Choose the free badge route for one link or a paid listing if you cannot add a badge.|findly.tools/pricing
Show HN|news.ycombinator.com/showhn.html|Developer|0||Self-post|Give readers something they can try without signing up. Explain what you built and how it works.
Indie Hackers|www.indiehackers.com/products|Launch|0||Maker profile|Pair a product profile with an honest milestone or a breakdown of what you learned.
SaaSHub|www.saashub.com/services/submit|SaaS|||Review|Identify direct alternatives and explain when a buyer would switch to your software.
PeerPush|peerpush.com/submit|Launch|0||Queue|Free submissions wait for a launch slot. Check the live queue before paying to skip it.|peerpush.com/pricing|45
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
PitchWall|pitchwall.co/submit|Launch|0||Launch day|Prepare your launch materials before choosing the free plan with one day of homepage visibility.
Startup Buffer|www.startupbuffer.com/site/submit|Launch|||Review|Pitch a startup with a clear target user and a working homepage for the editorial team.
StartupBase|www.startupbase.io/submit|Launch|||Launch board|Show one outcome in your opening line and use the launch listing to collect early reactions.
Betabound|www.betabound.com/announce/|Launch|||Testing|Describe the device, region and time commitment your beta testers need.
SideProjectors|www.sideprojectors.com|Launch|||Showcase|Use a showcase for feedback. Choose a sale listing only if you want acquisition inquiries.
Indie Page|indiepa.ge|Launch|||Portfolio|Group multiple projects under one founder profile and send visitors to the one you are growing.
Startup Guys|www.startupguys.net/submit-startup/|Launch|||Editorial|Give editors a concrete founding story and the market problem behind your startup.
Product Radar|www.productradar.ru/submit|Launch|||Community|Prepare Russian-language copy for a local community of startup makers.
FoundrList|www.foundrlist.com|Launch|||Launch board|Compare current launches before deciding whether your audience fits the community.
SaaS Directory|www.saasdirectory.com/suggest-an-app.php|SaaS|||Suggestion|Suggest one web app and identify its primary business function for the directory.
SaaS Surf|www.saassurf.com/submit-a-product|SaaS|||Curation|Show how a developer or designer can use the product in an existing workflow.
SaaSList|saaslist.io/products/new|SaaS|||Curation|Choose a narrow software category and include the public product URL.
Micro SaaS Examples|www.microsaasexamples.com/submit|SaaS|||Editorial|Show the niche your small software business serves and include public traction if available.
SaaSPirate|www.saaspirate.com/submit-a-deal/|SaaS|||Deal|Include the actual discount, redemption instructions and the last valid date.
AppSumo|appsumo.com|SaaS|||Marketplace|Model long-term support costs and usage caps before offering lifetime access.
Dealify|www.dealify.com|SaaS|||Marketplace|Prepare a limited offer for growth teams and clarify the limits for every license.
Software Connect|www.softwareconnect.com/partnership/|SaaS|||Partnership|Prepare the industries, business sizes and implementation requirements your software supports.
Crozdesk|crozdesk.com/user/signup|SaaS|||Vendor account|Start a vendor profile and describe integrations and deployment options for software buyers.
TrustRadius|www.trustradius.com|SaaS|||Vendor profile|Look for an existing product page before requesting a new profile for verified reviews.
G2|www.g2.com|SaaS|||Vendor profile|Check your category and claim an existing profile before inviting customers to review.
Capterra|www.capterra.com/vendors/|SaaS|||Vendor review|Prepare buyer-facing screenshots, pricing details and customer support options.
GetApp|www.getapp.com|SaaS|||Vendor profile|Highlight integrations and the company sizes that get the most value from the product.
Software Advice|www.softwareadvice.com|SaaS|||Vendor profile|Describe the buying problem and implementation timeline for teams evaluating software.
GoodFirms|www.goodfirms.co|SaaS|||Review|Choose a software listing for a product or a company profile for an agency.
SoftwareSuggest|www.softwaresuggest.com|SaaS|||Vendor profile|List billing options, supported markets and the features buyers compare most.
SaaSworthy|www.saasworthy.com|SaaS|||Review|Provide a public pricing page and name the tools your product can replace.
AlternativeTo|alternativeto.net|SaaS|||Community|Identify the exact app you replace, supported operating systems and licensing model.
Trustpilot|www.trustpilot.com|SaaS|||Business profile|Claim your business domain to manage customer reviews and respond publicly.
Crunchbase|www.crunchbase.com|SaaS|||Company profile|Use the company name and documented founding details. Keep product-specific launches elsewhere.
Toolify|www.toolify.ai/submit|AI|||Submission|Pick the most specific AI task and supply a direct link to try the product.
Future Tools|www.futuretools.io/submit-a-tool|AI|||Editorial|Choose the primary use case, disclose the pricing model and give the reviewer a working demo.
AI Tools Directory|aitoolsdirectory.com/submit-tool|AI|||Editorial|Explain the result in plain language and review the fast-track option if timing matters.
AI Agents Directory|aiagentsdirectory.com/submit-agent|AI|0||Editorial|Use the agent form for a working agent. Agencies have a separate submission route.
AI Agent Store|aiagentstore.ai/new-agent|AI|||Submission|Describe the task the agent completes, tools it can call and any human approval it needs.
AIPURE|aipure.ai/submit|AI|||Submission|Select the tool listing for a product and keep company-wide information on the organization profile.
aitools.fyi|aitools.fyi/submit-my-tool|AI|||Submission|Include a specific input and output so users can compare your tool with similar AI products.
ToolPilot|www.toolpilot.ai/pages/submit-your-ai-tool|AI|||Submission|Prepare a clean product image and a short description of the main task the tool handles.
AIForest|aiforest.app/submit-tool|AI|0||Community|The free route requires supporting other makers first. Budget time for that step.
AI Tool Board|aitoolboard.com/submit|AI|0||Review|Basic submissions await review. Use the official product URL and check paid placement separately.|aitoolboard.com/pricing
AIFinder|aifinder.site/submit|AI|0|Standard listing|Within 72 hours|Send a working AI product for review and check the listing link after publication.|aifinder.site/pricing
LaunchAI|launchai.tools/submit-ai-tool|AI|0||Verification|Verify a LaunchAI badge for the free route or use the paid option to publish without a badge.|launchai.tools/pricing
AI Center|aicenter.ai/submit-tools|AI|15||Submission|Prepare the use cases and pricing model before selecting the Basic plan.
Toolkitly|www.toolkitly.com/submit|AI|29||Usually 48 hours|Paid listings receive editorial review. Make your domain and demo accessible to reviewers.|www.toolkitly.com/pricing
Popular AI Tools|popularaitools.ai/submit-a-tool|AI||Featured plan|Review|Compare the turnaround and placement period for each plan before choosing.
AI Top Tools|aitoptools.com/claim-your-tool/|AI|||Claim or submit|Look up your tool before submitting so you can claim an existing listing.
Toolio|toolio.ai/submit|AI|||Review|Give the starting price and describe the task in one or two sentences.
Toolhunt|toolhunt.io/submit/|AI|||Submission|Show the exact workflow your tool speeds up with one example of the result.
AI Parabellum|aiparabellum.com/submit-your-ai-tool/|AI|||Eligibility check|Check eligibility before writing your pitch and match the tool to one primary task.
AI Tools Club|www.aitoolsclub.com/submit/|AI|||Editorial|Send a concise explanation of what changed for the person using the AI tool.
AI Collection|www.thataicollection.com/submit|AI|||Submission|Choose a generative AI category and show an original example of what users can create.
AI Tools Marketer|www.aitoolsmarketer.com/submit/|AI|||Marketing|Focus the listing on a measurable marketing task such as editing a campaign.
Trending AI Tools|www.trendingaitools.com/submit-a-tool/|AI|||Review|Describe a specific reason to try your tool now and link to its latest release.
AI Toolhouse|www.aitoolhouse.com/get-featured|AI|||Feature request|Check the placement terms before requesting a feature for your AI app.
AI Wizard|www.aiwizard.ai/submit-new|AI|||Account|Sign in before starting the listing and prepare a short walkthrough for new users.
AI Tools List|aitoolslist.io/submit-ai-tool/|AI|||Submission|Tell readers what they can accomplish on the first visit and which tier they need.
AI Tool Mall|aitoolmall.com/submit/|AI|||Submission|Include supported platforms and an accessible example for prospective users.
AI Hub|www.aihub.cn/submit|AI|||Submission|Prepare a Chinese description and confirm the product works for regional visitors.
AI Directory|www.aidirectory.org/user-submit/|AI|||Submission|Distinguish your company from an individual tool and provide the corresponding URL.
AI Agents List|www.aiagentslist.com/submit|AI|||Submission|Describe one autonomous task and the data sources the agent needs to finish it.
AI for Everyone|www.aiforeveryone.org/submit-ai|AI|||Submission|Spell out what visitors can use for free and where paid limits begin.
ToolsFine|www.toolsfine.com/submit-ai-tools-or-product|AI|||Review|Choose a product or service submission and focus on the working use case.
Find My AI Tool|findmyaitool.com/submit-tool|AI|||Submission|Use the tool form for an app. Standalone agents have a separate entry form.
Launchtory|www.launchtory.com/projects/new|AI|||Submission|Choose a specific task such as writing or publishing and link to the product itself.
Startup Stash|startupstash.com/submit-ai-tool/|AI|||Curation|Explain which startup job your AI product helps a founder complete.
Hugging Face Spaces|huggingface.co/spaces|AI|0||Self-publish|Publish an interactive model demo with sample inputs. Check compute costs for heavier workloads.
Replicate|replicate.com|AI|||Model hosting|Package a model with reproducible examples and document the hardware it needs.
PulseMCP|www.pulsemcp.com/submit|Developer|||Catalog|Submit your AI catalog so its MCP servers can be discovered together.
Glama|glama.ai/mcp/servers|Developer|||MCP registry|Document your server tools, authorization and installation steps in a public repository.
MCP Servers|mcpservers.org|Developer|||MCP registry|Prepare a server description and a minimal client configuration that readers can run.
OpenAlternative|openalternative.co/submit|Developer|||Review|Sign in with a public repository and identify a proprietary alternative your project can replace.
Open Source Alternative|opensourcealternative.to|Developer|||Curation|Include the license and link directly to the source so maintainers can evaluate it.
OSS Gallery|oss.gallery|Developer|||Community|Link to a maintained open-source project and make the quick start easy to find.
LibHunt|www.libhunt.com/repo/submit|Developer|||Repository|Submit the repository URL and check its programming language and topics.
SourceForge|sourceforge.net/create/|Developer|0||Project hosting|Prepare a project description, license and release files for an open-source audience.
WordPress Plugins|wordpress.org/plugins/developers/add/|Developer|0||Review|Check plugin guidelines and prepare the installable ZIP and readme before review.
Firefox Add-ons|addons.mozilla.org/en-US/developers/|Developer|0||Review|Package the extension and explain each requested permission to reviewers.
Chrome Web Store|chromewebstore.google.com|Developer|||Review|Prepare extension screenshots and a privacy disclosure before using the developer dashboard.
Shopify App Store|apps.shopify.com|Developer|||App review|Build a test-store walkthrough and explain how the app handles merchant data.
Atlassian Marketplace|marketplace.atlassian.com|Developer|||App review|Specify supported Atlassian products and document installation for administrators.
Slack Marketplace|slack.com/marketplace|Developer|||App review|Show a complete workspace flow and explain why your app needs its requested scopes.
Zapier|zapier.com/apps|Developer|||Integration|Prepare triggers, actions and example automations for a public integration.
Webflow Apps|webflow.com/apps|Developer|||App review|Show the change your app makes inside a Webflow site and include a working example.
Vercel Marketplace|vercel.com/marketplace|Developer|||Integration|Document the connection flow from installation to a working deployment.
Supabase Partners|supabase.com/partners/integrations|Developer|||Integration|Share a tested Supabase integration guide and a reproducible sample project.
Postman|www.postman.com/explore|Developer|||Workspace|Publish a public collection with sample responses and remove private credentials first.
RapidAPI|rapidapi.com/hub|Developer|||API marketplace|Document your endpoints, rate limits and a working request for potential subscribers.
Built At Lightspeed|www.builtatlightspeed.com/submit|Developer|||Templates|Identify the framework, license and live preview for your theme or UI kit.
Awwwards|www.awwwards.com/submit/|Design|Paid||Jury review|Check your mobile experience and animation performance before entering a finished website.
CSS Design Awards|www.cssdesignawards.com/submit|Design|Paid||Jury review|Submit a live site and credit the design and development team.
One Page Love|onepagelove.com/submit|Design|||Editorial|Submit a single-page website with a complete narrative and a clear main action.
Curated Design|www.curated.design|Design|||Curation|Choose an original website with a distinctive layout and a polished first screen.
Landingfolio|www.landingfolio.com|Design|||Gallery|Link directly to a public landing page and keep the main product benefit visible.
Dark Mode Design|www.darkmodedesign.com|Design|||Gallery|Make the dark theme easy to reach on the submitted URL and check text contrast.
Footer|www.footer.design|Design|||Gallery|Include a direct link to a page where visitors can see the footer without signing in.
Minimal Gallery|minimal.gallery|Design|||Gallery|Select a restrained website and make the primary action clear at mobile widths.
Dribbble|dribbble.com|Design|||Portfolio|Publish a project shot that highlights an interaction and credits its creators.
CSS Light|www.csslight.com|Design|||Gallery|Submit a finished site with a representative screenshot and an accurate category.
Design Nominees|www.designnominees.com|Design|||Awards|Choose the submission type that matches your website, theme, game or app.
TOOOLS.design|www.toools.design|Design|||Curation|Show how a designer can use your resource during a specific design task.
Framer Marketplace|www.framer.com/marketplace|Design|||Templates|Prepare an original template with a working preview and responsive layouts.
Notion Marketplace|www.notion.com/templates|Design|||Templates|Share a clean template with example data and instructions for duplicating it.
`.trim().split('\n');

export const checked = '2026-12-29';
export const ratingSource = 'https://findly.tools/directories/leaderboard';
// Snapshot of reported Ahrefs DR, independent of link policy and pricing.
const ratings = {
  trustpilot:94, dribbble:93, sourceforge:93, 'notion-marketplace':92, 'slack-marketplace':92, zapier:92,
  capterra:91, crunchbase:91, g2:91, 'show-hn':91, awwwards:89, goodfirms:87, 'software-advice':87,
  getapp:86, 'twelve-tools':86, trustradius:85, alternativeto:83, appsumo:83, 'findly-tools':83,
  saashub:83, 'indie-hackers':82, turbo0:82, 'css-design-awards':80, toolpilot:80, 'one-page-love':79,
  peerpush:79, softwaresuggest:78, betalist:77, pitchwall:77, 'ai-agents-directory':76,
  saasworthy:76, showmysites:74, toolify:73, devhunt:72,
};
export const directories = records.map((line, index) => {
  const [name, host, focus, price, follow, timing, advice, source, instant] = line.split('|');
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  const url = 'https://' + host;
  return { name, slug, path: '/directories/' + slug, url, domain: new URL(url).hostname.replace(/^www\./,''), focus,
    price: price === '0' ? 'Free' : !price ? 'Check site' : price === 'Paid' ? price : '$' + price,
    follow, timing, advice, source: source ? 'https://' + source : url, instant: instant ? '$' + instant : '',
    dr: ratings[slug] ?? null, added: index, checked };
});
export const views = {
  all: ['All','Startup directories','Compare places to launch a product by audience, entry cost, link conditions and timing. Save a shortlist and track your submissions.'],
  free: ['Free','Free startup directories','Find launch sites with a free submission route. Check badge requirements, eligibility and queue times before you submit.'],
  dofollow: ['Dofollow','Dofollow directories','Compare directories that advertise followed links. Check which plans, placements or badges qualify before submitting.'],
  instant: ['Instant','Instant launch directories','Compare immediate publication options and the price of skipping the queue. Check plan conditions at the source.'],
  ai: ['AI','AI tool directories','List an AI app, model or agent. Compare AI directories and find the publisher’s submission page, entry terms and review process.'],
  saas: ['SaaS','SaaS launch directories','Compare SaaS review platforms, business software directories and deal marketplaces for your next business software launch.'],
  new: ['Recently added','New directory listings','Browse the 24 latest additions to Digivated’s directory catalog. Check listing terms, compare sites and save your shortlist.'],
  leaderboard: ['Leaderboard','Directory leaderboard','Compare reported Ahrefs Domain Ratings for startup directories and marketplaces, with dated sources and listing terms.'],
};
export function entries(view) {
  switch (view) {
    case 'free': return directories.filter(d => d.price === 'Free');
    case 'dofollow': return directories.filter(d => d.follow);
    case 'instant': return directories.filter(d => d.instant);
    case 'ai': case 'saas': return directories.filter(d => d.focus.toLowerCase() === view);
    case 'new': return directories.slice(-24).reverse();
    case 'leaderboard': return directories.filter(d => d.dr).sort((a,b) => b.dr-a.dr || a.name.localeCompare(b.name));
    default: return directories;
  }
}
export const viewPath = key => '/directories' + (key === 'all' ? '' : '/' + key);
export const directoryPages = [
  ...Object.entries(views).map(([key, [,title,desc]]) => [viewPath(key), title, desc]),
  ['/directories/submit','Submit a directory','Suggest a launch directory, claim your listing or correct an existing profile. Send a public source so Digivated can review your request.'],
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
