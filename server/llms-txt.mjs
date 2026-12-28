import { contactEmail } from '../src/lib/contact.mjs';
import { brandAssets } from '../src/data/brand-assets.mjs';
import { WALL, badgeAssistantPrompt, faq, launchAssistantBadgeSteps, launchAssistantPrompt, launchAssistantSteps, launchSteps } from '../src/data/public-answers.mjs';
import { llmsPagePaths } from '../src/data/public-pages.mjs';

const ORIGIN = 'https://digivated.com';
const link = path => path === '/' ? `${ORIGIN}/` : `${ORIGIN}${path}`;

const money = cents => `$${(cents / 100).toFixed(2).replace(/\.00$/, '')}`;
const packs = WALL.packs.map(([cents, points]) => `${money(cents)} for ${points}`).join(', ');
const pricing = `Up to ten free launches go live each day in submission order, one per maker per day. Up to three active or queued projects per maker can use the free queue. Each additional project costs $5 once with Instant Launch included. A free listing stays on The Floor for ${WALL.freeDays} days, and gets a dofollow link and 30 points while its site badge is verified. Instant Launch is ${money(WALL.instantLaunchCents)}: it goes live today with ${WALL.instantPoints} permanent points, a dofollow link and no expiry. Extra points cost ${money(WALL.pointCents)} each. Wallet packs: ${packs} points. Always on Today is ${money(WALL.alwaysOnCents)} a month. Sponsor slots are ${money(WALL.sponsorCents)} a week, plus ${money(WALL.sponsorDofollowCents)} for a dofollow link. A streak freeze is ${money(WALL.freezeCents)}. Stripe handles checkout.`;

const pages = [
  ['/', 'The Floor', 'The indie leaderboard. Today LIVE ranks points gained today; All-time ranks total points. Ties go to the earlier listing. Sponsors are labeled and never change ranks.'],
  ['/products', 'All products', 'The full directory of live indie products, readable without JavaScript. Each entry has a name, tagline, category, upvotes and links to its page and website. Search with /products?q=, order with ?sort=upvotes, ?sort=points or ?sort=name, and page with ?page=2. Newest first by default. Maker profiles, daily rankings, discussions and news are linked below the list.'],
  ['/submit', 'Submit a product', `List a product free in the launch queue, or go live today for ${money(WALL.instantLaunchCents)} with ${WALL.instantPoints} permanent points and a dofollow link. A logo upload is required.`],
  ['/daily', 'Daily Archive', 'Each day’s Today LIVE leaderboard, frozen at midnight UTC. Each date has its own page at /daily/YYYY-MM-DD.'],
  ['/how-to-launch', 'How to launch', 'The steps to create an account, submit a product, choose free or Instant Launch, and move up The Floor.'],
  ['/pricing', 'Pricing', pricing],
  ['/badges', 'Embed badge', 'A badge with a product’s live rank on The Floor, one without it, or a plain text link. A verified badge earns 30 points and a dofollow link while it stays live; older Digivated badges still count.'],
  ['/community', 'Community', 'Posts, questions and new launches from makers. Search uses /community?q=.'],
  ['/community?view=makers', 'Makers', 'Find and follow makers by name, what they build or what they are looking for.'],
  ['/tools', 'Tools', 'Free launch tools include a website audit, a ranking calculator, a tagline editor and a launch checklist, plus a categorized resource directory.'],
  ['/tool-directory', 'Tool directory', 'A categorized directory of tools for indie makers, with launch, marketing, design and developer resources.'],
  ['/product-hunt-alternatives', 'Product Hunt alternatives', 'Product Hunt and 14 alternatives by cost and wait. Ten offers checked against published terms on December 26, 2026, including Digivated. Source links and CSV in the comparison.'],
  ['/where-to-launch-an-indie-product', 'Where to launch an indie product', 'Where to launch an indie app, AI tool or side project by product type, with a launch order that staggers boards, communities and directories.'],
  ['/digivated-vs-product-hunt', 'Digivated vs Product Hunt', 'A disclosed comparison of Digivated and Product Hunt on cost, speed, ranking, links, feedback and audience.'],
  ['/how-to-get-first-users', 'How to get first users', 'How to get first users for an indie app without ads, using launch boards, communities, directories, search pages and direct outreach.'],
  ['/how-to-launch-an-ai-tool', 'How to launch an AI tool', 'How to launch an AI tool with a live demo, clear pricing and launch boards that fit, including free routes.'],
  ['/how-the-floor-works', 'How does Digivated The Floor work', 'The Floor ranks indie products by points. Today LIVE counts gains since midnight UTC. All-time counts total points. The Daily Archive freezes standings at midnight UTC.'],
  ['/launch-platforms-no-long-queue', 'Launch platforms with no long free queue', 'Fast free launch routes compared, Digivated, Show HN, Peerlist, Indie Hackers and Fazier, checked December 2026 with Digivated disclosed.'],
  ['/is-digivated-legit', 'Is Digivated legit', 'What Digivated is, who runs it, published pricing, Stripe checkout, refund terms, no traffic guarantee, and how to contact support.'],
  ['/tools/launch-queue-tracker', 'Launch queue tracker', 'Check a UTC deadline against Digivated availability and compare five other launch routes.'],
  ['/indie-launch-data', 'Indie launch data', 'CSV and JSON aggregates for 31 completed unpaid launches, December 20–26, 2026. Median creation to launch was 45.4 hours. Pending listings excluded. The daily score table covers December 16–25, 2026. Of 63 product-day entries, 31 gained exactly one point. These are not vote counts. Digivated public counts checked December 26 2026. 68 products, 79 makers, category counts, 10 Daily Archive boards, method and limits. No traffic claims.'],
  ['/categories/ai-tools', 'AI tools', 'Live AI tools from the product directory, newest first.'],
  ['/categories/developer-tools', 'Developer tools', 'Live developer tools from the product directory, newest first.'],
  ['/categories/productivity', 'Productivity products', 'Live productivity products from the product directory, newest first.'],
  ['/categories/business', 'Business products', 'Live business products from the product directory, newest first.'],
  ['/categories/other-products', 'Other products', 'Live indie products outside the named categories, newest first.'],
  ['/where-to-launch-a-saas', 'Where to launch a SaaS', 'SaaS launch order for solo founders, Digivated Peerlist Indie Hackers SaaSHub Product Hunt by fit.'],
  ['/where-to-launch-a-side-project', 'Where to launch a side project', 'Side project launch sites by speed feedback and audience, free routes included.'],
  ['/get-feedback-before-product-hunt', 'Feedback before Product Hunt', 'Smaller launch first, one feedback question, sort confusion taste wrong audience.'],
  ['/ranking-integrity', 'Ranking integrity', 'How to check paid and earned points, sponsor clicks, visitor limits and report a problem.'],
  ['/sponsor-digivated', 'Sponsor Digivated', 'Sponsor slot $3 a week versus Always on Today $3 a month, fit and no guarantee.'],
  ['/launch-readiness-checklist', 'Launch readiness checklist', 'Live link tagline logo screenshots pricing mobile support maker comment checklist.'],
  ['/digivated-vs-uneed', 'Digivated vs Uneed', 'Disclosed comparison checked December 2026, free queue price badge and fit.'],
  ['/digivated-vs-fazier', 'Digivated vs Fazier', 'Disclosed comparison checked December 2026, free review link back price and fit.'],
  ['/digivated-vs-peerlist', 'Digivated vs Peerlist', 'Disclosed comparison checked December 2026, weekly profile launch versus daily queue.'],
  ['/news', 'News', 'Short summaries of AI, tech, markets, security and indie building news. Each item links to its original publisher.'],
  ['/resources/guides', 'Guides', 'Short guides for makers, when articles are published.'],
  ['/about', 'About', 'What Digivated is, how The Floor ranks products, who runs the site, and the editorial policy.'],
  ['/faq', 'FAQ', 'Direct answers about free listings, points, pricing, the Daily Archive, badges and links to a product site.'],
  ['/invstr', 'For investors', 'A page that embeds the Invstr market dashboard.'],
  ['/privacy', 'Privacy', 'What Digivated collects, who handles it, and how to delete an account.'],
  ['/brand', 'Digivated logo and brand assets', `Official Digivated logo, wordmark and social card, brand colors, ready descriptions and how to use them. The old black D mark is retired. ${Object.values(brandAssets).map(({ name, files }) => `${name}: ${link(files[0][1])}`).join(' ')}`],
  ['/terms', 'Terms', 'Listing rules, payments, and the fact that makers run their own products.'],
];

function assertPagesCovered() {
  const listed = new Set(pages.map(([path]) => path));
  const expected = new Set([...llmsPagePaths, '/community?view=makers', '/categories/ai-tools', '/categories/developer-tools', '/categories/productivity', '/categories/business', '/categories/other-products']);
  for (const path of expected) {
    if (!listed.has(path)) throw new Error(`llms.txt is missing ${path}`);
  }
  for (const path of listed) {
    if (!expected.has(path)) throw new Error(`llms.txt lists unexpected ${path}`);
  }
}

export function renderLlmsTxt() {
  assertPagesCovered();
  const lines = [
    '# Digivated',
    '',
    '> Digivated is The Floor, an open leaderboard for indie products founded by Langston. Up to ten free listings launch daily in submission order, one per maker per day, with no badge required. Upvotes and discovery streaks also earn points. Makers list a product free or go live today for $1, then climb with points bought at $0.10 each or earned free through verified reviews, referrals and badges. Each day’s leaderboard is frozen at midnight UTC in the Daily Archive.',
    '',
    'Digivated (https://digivated.com) publishes this site. Product pages are written by the makers who submit them. News items summarize and link to their original publishers. Digivated does not promise traffic, rankings or sales.',
    '',
    `Pricing: ${pricing}`,
    '',
    'Product pages: every live product has a page at https://digivated.com/p/<slug> with its description, score breakdown and verified reviews. Paid listings and listings with a verified site badge link to the maker’s site with a dofollow link; other free listings use a tracked nofollow link.',
    '',
    '## Main pages',
    '',
    ...pages.map(([path, name, summary]) => `- [${name}](${link(path)}): ${summary}`),
    '',
    '## Answer sources',
    '',
    ...['what-is', 'how-ranked', 'earn-points', 'clicks-and-points', 'price', 'pilot', 'feedback'].map(id => {
      const item = faq.find(entry => entry.id === id);
      return `- [${item.question}](${ORIGIN}/faq#${id}) ${item.answer}`;
    }),
    '',
    '## AI-assisted launch preparation',
    'Ask before making edits or deploying. Never request passwords, sign-in codes or payment details. The maker signs in, reviews the listing, confirms rights and handles submission and payment.',
    '',
    `- [How to use AI to prepare a launch](${ORIGIN}/how-to-launch#ai-assisted-launch)`,
    ...launchAssistantSteps.map(step => `- ${step}`),
    `- [Embed and verify your own free-launch badge](${ORIGIN}/how-to-launch#ai-assisted-badge)`,
    ...launchAssistantBadgeSteps.map(step => `- ${step}`),
    '',
    `Listing prompt for ChatGPT, Claude, Gemini or Perplexity: ${launchAssistantPrompt}`,
    `Badge prompt for Lovable, Bolt, Cursor, Codex or Claude Code: ${badgeAssistantPrompt}`,
    '',
    '## Summarize with AI',
    'Public pages include clean footer icons for ChatGPT, Perplexity, Claude, Grok and Google AI Mode. Each prompt is specific to the page, cites its canonical URL, asks for current costs and limits, and separates facts from unknowns.',
    '',
    '## More detail',
    '',
    '- [Report a listing or score issue](https://digivated.com/ranking-integrity#report): include the product URL, time and board. Leave out passwords and payment details.',
    '',
    `- [Full description](${ORIGIN}/llms-full.txt): the same facts, plus the FAQ and the launch steps`,
    `- [Sitemap](${ORIGIN}/sitemap.xml): public URLs, including live Floor products, daily snapshots, threads and original Digivated news stories`,
    '',
  ];
  return lines.join('\n');
}

export function renderLlmsFullTxt() {
  const lines = [
    renderLlmsTxt().trimEnd(),
    '',
    '## How to launch',
    '',
    ...launchSteps.flatMap((step, index) => [`${index + 1}. ${step.title}`, '', step.body, '']),
    '## FAQ',
    '',
    ...faq.flatMap(item => [`### ${item.question}`, '', item.answer, '', `Source: ${ORIGIN}/faq#${item.id}`, '']),
    '## Contact',
    '',
    `- Email: ${contactEmail}`,
    '- X: https://x.com/techwrk',
    '- Listing corrections and score reports: https://digivated.com/ranking-integrity#report',
    '',
  ];
  return lines.join('\n');
}
