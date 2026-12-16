import { PLANS } from '../src/lib/plans.mjs';
import { badgeAssistantPrompt, faq, launchAssistantBadgeSteps, launchAssistantPrompt, launchAssistantSteps, launchSteps } from '../src/data/public-answers.mjs';
import { publicPagePaths } from '../src/data/public-pages.mjs';

const ORIGIN = 'https://digivated.com';
const link = path => path === '/' ? `${ORIGIN}/` : `${ORIGIN}${path}`;

const pages = [
  ['/', 'Home', 'This week’s launches, rising products, and last week’s ranked launches. Scheduled launches go live daily at 9 AM Eastern.'],
  ['/discover', 'Directory', 'Search and filter launched products by name, maker, or category. Search uses /discover?q=.'],
  ['/projects', 'All projects', 'Every published product as HTML, grouped by category, with the maker and a short description. This list does not need JavaScript.'],
  ['/categories', 'Categories', 'Product categories, with a link to the directory for each one. The full names and descriptions are on All projects.'],
  ['/launch', 'New Launch', 'Submit a product. All plans can launch instantly or schedule for 9 AM Eastern. Free requires a verified badge.'],
  ['/how-to-launch', 'How to launch', 'The steps to create an account, submit a product, add a badge, and go live.'],
  ['/pricing', 'Pricing', `Free is $${PLANS.free.priceUSD} for ${PLANS.free.limit} project and needs a verified badge to launch. Starter is a one-time $${PLANS.starter.priceUSD} payment for up to ${PLANS.starter.limit} projects. Pro is a one-time $${PLANS.member.priceUSD} payment for unlimited projects and 1on1 Verified Direct Product Feedback for one project. Both paid plans include a promotional post on X and do not require a badge. Stripe handles checkout.`],
  ['/badges', 'Embed badges', 'Listed on Digivated badges: a plain text link or a black or white badge with an upvote counter. Add your project link to the visible HTML of the page you submit.'],
  ['/points', 'Feedback Points', 'Earn points by leaving specific feedback after visiting someone else’s project. Points from the past seven days can add a boost to your own projects in the Top directory.'],
  ['/community', 'Community', 'Find and follow makers and browsers by name or what they build.'],
  ['/threads', 'Threads', 'Community discussions for makers. Search uses /threads?q=.'],
  ['/tools', 'Tools', 'A curated list of tools and sites for designers, makers, and founders. Visitors can upvote a link.'],
  ['/news', 'News', 'Short summaries of AI, tech, markets, security, and indie building news. Each item links to its original publisher.'],
  ['/resources/guides', 'Guides', 'Short guides for makers, when articles are published.'],
  ['/about', 'About', 'What Digivated is, how launches are ranked, who runs the site, and the editorial policy.'],
  ['/faq', 'FAQ', 'Direct answers about free launches, feedback, badges, pricing, and links to a product site.'],
  ['/invstr', 'For investors', 'A page that embeds the Invstr market dashboard.'],
  ['/privacy', 'Privacy', 'What Digivated collects, who handles it, and how to delete an account.'],
  ['/terms', 'Terms', 'Listing rules, plan limits, and the fact that makers run their own products.'],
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
    '> Digivated is a free launch platform for independent builders. Makers publish a product, visitors try it and leave feedback, and makers can earn Feedback Points. Every plan supports instant publishing. Scheduled launches go live daily at 9 AM Eastern.',
    '',
    'Digivated (https://digivated.com) publishes this site. Launch pages are written by the makers who submit them. News items summarize and link to their original publishers. Digivated does not promise traffic, rankings, or sales.',
    '',
    `Plans: Free is $${PLANS.free.priceUSD} for ${PLANS.free.limit} project and needs a visible Digivated badge. Starter is $${PLANS.starter.priceUSD} once for up to ${PLANS.starter.limit} projects. Pro is $${PLANS.member.priceUSD} once for unlimited projects. Paid plans do not require a badge.`,
    '',
    'Backlinks: every live launch page links to the maker’s site with a normal dofollow link, on every plan. Launch pages are plain HTML, so the link works without JavaScript.',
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
    `- [Sitemap](${ORIGIN}/sitemap.xml): public URLs, including live project, thread, and news pages`,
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
