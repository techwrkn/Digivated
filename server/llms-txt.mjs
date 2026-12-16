import { WALL, badgeAssistantPrompt, faq, launchAssistantBadgeSteps, launchAssistantPrompt, launchAssistantSteps, launchSteps } from '../src/data/public-answers.mjs';
import { publicPagePaths } from '../src/data/public-pages.mjs';

const ORIGIN = 'https://digivated.com';
const link = path => path === '/' ? `${ORIGIN}/` : `${ORIGIN}${path}`;

const money = cents => `$${(cents / 100).toFixed(2).replace(/\.00$/, '')}`;
const packs = WALL.packs.map(([cents, points]) => `${money(cents)} for ${points}`).join(', ');
const pricing = `Listing is free through the daily launch queue; a free listing stays on The Wall for ${WALL.freeDays} days. Instant Launch is ${money(WALL.instantLaunchCents)}: it goes live today with ${WALL.instantPoints} permanent points, a dofollow link and no expiry. Extra points cost ${money(WALL.pointCents)} each. Wallet packs: ${packs} points. Always on Today is ${money(WALL.alwaysOnCents)} a month. Sponsor slots are ${money(WALL.sponsorCents)} a week, plus ${money(WALL.sponsorDofollowCents)} for a dofollow link. A streak freeze is ${money(WALL.freezeCents)}. Stripe handles checkout.`;

const pages = [
  ['/', 'The Wall', 'The indie leaderboard. Today LIVE ranks points gained today; All-time ranks total points. Ties go to the earlier listing. Sponsors are labeled and never change ranks.'],
  ['/submit', 'Submit a product', `List a product free in the launch queue, or go live today for ${money(WALL.instantLaunchCents)} with ${WALL.instantPoints} permanent points and a dofollow link. A logo upload is required.`],
  ['/daily', 'Daily Archive', 'Each day’s Today LIVE leaderboard, frozen at midnight UTC. Each date has its own page at /daily/YYYY-MM-DD.'],
  ['/how-to-launch', 'How to launch', 'The steps to create an account, submit a product, choose free or Instant Launch, and climb The Wall.'],
  ['/pricing', 'Pricing', pricing],
  ['/points', 'Feedback Points', 'Earn free points by visiting other products and leaving verified reviews, by referring visitors, and by keeping a Digivated badge on your site.'],
  ['/badges', 'Embed badges', 'Digivated badges for a product site. A verified badge on The Wall earns points while it stays live.'],
  ['/discover', 'Directory', 'The Digivated project directory. Search and filter published products by name, maker or category. Search uses /discover?q=.'],
  ['/projects', 'All projects', 'Every published directory project as HTML, grouped by category, with the maker and a short description. This list does not need JavaScript.'],
  ['/categories', 'Categories', 'Directory categories, with a link to each one.'],
  ['/community', 'Community', 'Find and follow makers and browsers by name or what they build.'],
  ['/threads', 'Threads', 'Community discussions for makers. Search uses /threads?q=.'],
  ['/tools', 'Tools', 'A curated list of tools and sites for designers, makers and founders. Visitors can upvote a link.'],
  ['/news', 'News', 'Short summaries of AI, tech, markets, security and indie building news. Each item links to its original publisher.'],
  ['/resources/guides', 'Guides', 'Short guides for makers, when articles are published.'],
  ['/about', 'About', 'What Digivated is, how The Wall ranks products, who runs the site, and the editorial policy.'],
  ['/faq', 'FAQ', 'Direct answers about free listings, points, pricing, the Daily Archive, badges and links to a product site.'],
  ['/invstr', 'For investors', 'A page that embeds the Invstr market dashboard.'],
  ['/privacy', 'Privacy', 'What Digivated collects, who handles it, and how to delete an account.'],
  ['/terms', 'Terms', 'Listing rules, payments, and the fact that makers run their own products.'],
];

function assertPagesCovered() {
  const listed = new Set(pages.map(([path]) => path));
  for (const path of publicPagePaths) {
    if (path === '/llms.txt' || path === '/llms-full.txt') continue;
    if (!listed.has(path)) throw new Error(`llms.txt is missing ${path}`);
  }
}

export function renderLlmsTxt() {
  assertPagesCovered();
  const lines = [
    '# Digivated',
    '',
    '> Digivated is The Wall, an open leaderboard for indie products. Makers list a product free or go live today for $1, then climb with points bought at $0.10 each or earned free through verified reviews, referrals and badges. Each day’s leaderboard is frozen at midnight UTC in the Daily Archive.',
    '',
    'Digivated (https://digivated.com) publishes this site. Product pages are written by the makers who submit them. News items summarize and link to their original publishers. Digivated does not promise traffic, rankings or sales.',
    '',
    `Pricing: ${pricing}`,
    '',
    'Product pages: every live product has a page at https://digivated.com/p/<slug> with its description, score breakdown and verified reviews. Paid listings link to the maker’s site with a dofollow link; free listings use a tracked nofollow link.',
    '',
    '## Main pages',
    '',
    ...pages.map(([path, name, summary]) => `- [${name}](${link(path)}): ${summary}`),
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
    '## More detail',
    '',
    `- [Full description](${ORIGIN}/llms-full.txt): the same facts, plus the FAQ and the launch steps`,
    `- [Sitemap](${ORIGIN}/sitemap.xml): public URLs, including live Wall products, daily snapshots, threads and news pages`,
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
    ...faq.flatMap(item => [`### ${item.question}`, '', item.answer, '']),
    '## Contact',
    '',
    '- Email: digivatedbiz@gmail.com',
    '- X: https://x.com/digivatedx',
    '- Product Hunt listing: https://www.producthunt.com/products/digivated',
    '- LaunchAI mark in the site footer: https://launchai.tools',
    '',
  ];
  return lines.join('\n');
}
