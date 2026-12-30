import { directoryPages } from '../src/data/directories.mjs';
import { contactEmail } from '../src/lib/contact.mjs';
import { brandAssets } from '../src/data/brand-assets.mjs';
import { WALL, badgeAssistantPrompt, faq, launchAssistantBadgeSteps, launchAssistantPrompt, launchAssistantSteps, launchSteps } from '../src/data/public-answers.mjs';
import { llmsPagePaths } from '../src/data/public-pages.mjs';
import { LAUNCH_LINK } from '../src/lib/launch-link.mjs';
import { SANDBOX } from './mcp/limits.mjs';

const ORIGIN = 'https://digivated.com';
const link = path => path === '/' ? `${ORIGIN}/` : `${ORIGIN}${path}`;

const money = cents => `$${(cents / 100).toFixed(2).replace(/\.00$/, '')}`;
const packs = WALL.packs.map(([cents, points]) => `${money(cents)} for ${points}`).join(', ');
const pricing = `Up to ten free launches go live each day in submission order, one per maker per day. Up to three active or queued projects per maker can use the free queue. Each additional project costs $5 once with Instant Launch included. A free listing stays on The Floor for ${WALL.freeDays} days, and gets a dofollow link and 30 points while its site badge is verified. Instant Launch is ${money(WALL.instantLaunchCents)}: it goes live today with ${WALL.instantPoints} permanent points, a dofollow link and no expiry. Extra points cost ${money(WALL.pointCents)} each. Wallet packs: ${packs} points. Always on Today is ${money(WALL.alwaysOnCents)} a month. Sponsor slots are ${money(WALL.sponsorCents)} a week, plus ${money(WALL.sponsorDofollowCents)} for a dofollow link. Both can be canceled at any time in the dashboard. A streak freeze is ${money(WALL.freezeCents)}. Stripe handles checkout.`;

// [heading, [[path, name, what it holds], …]]
const sections = [
  ['Launch directories', directoryPages],
  ['Main pages', [
    ['/', 'The Floor', 'The live leaderboard of indie products. Today LIVE ranks the points gained today and All-time ranks every point. Ties go to the earlier listing. Sponsors are labeled and never change ranks.'],
    ['/products', 'All products', 'The full directory of live indie products, readable without JavaScript. Each entry has a name, tagline, category, upvotes and links to its page and website. Search with /products?q=, order with ?sort=upvotes, ?sort=points or ?sort=name, and page with ?page=2. Newest first by default.'],
    ['/submit', 'Submit a product', `List a product free in the launch queue, or go live today for ${money(WALL.instantLaunchCents)} with ${WALL.instantPoints} permanent points and a dofollow link. A logo upload is required.`],
    ['/pricing', 'Pricing', 'Every price, what each option adds and what stays free.'],
    ['/daily', 'Daily Archive', 'Each day’s Today LIVE leaderboard, frozen at midnight UTC. Each date has its own page at /daily/YYYY-MM-DD.'],
    ['/community', 'Community', 'Posts, questions and new launches from makers. Search with /community?q=.'],
    ['/community?view=makers', 'Makers', 'Find and follow makers by name, by what they build or by what they are looking for.'],
    ['/news', 'News', 'Short summaries of AI, tech, markets, security and indie building news. Each item links to its original publisher.'],
    ['/pricing#directory-listing', 'Directory listing pricing', 'Directory owners list free while any official Digivated badge stays live with a dofollow link, or $10 once for a permanent dofollow listing with no badge. Submit at /directories/submit. Not a paid launch submission service.'],
    ['/tools', 'Tools', 'Free launch tools, including a website audit, a ranking calculator, a tagline editor and a launch checklist, beside a directory of resources.'],
    ['/tools/launch-queue-tracker', 'Launch queue tracker', 'Shows whether a free launch on Digivated would go live before a deadline, beside five other ways to launch.'],
    ['/tool-directory', 'Tool directory', 'A hand-picked directory of tools for indie makers, sorted by what they do.'],
    ['/badges', 'Site badges', 'Badges for a maker’s own site, with or without a live rank, and a plain text link. A verified badge earns 30 points and a dofollow link while it stays up. Older Digivated badges still count.'],
  ]],
  ['Products by category', [
    ['/categories/ai-tools', 'AI tools', 'Live AI tools, newest first.'],
    ['/categories/developer-tools', 'Developer tools', 'Live developer tools, newest first.'],
    ['/categories/productivity', 'Productivity products', 'Live productivity products, newest first.'],
    ['/categories/business', 'Business products', 'Live business products, newest first.'],
    ['/categories/other-products', 'Other products', 'Live indie products outside the named categories, newest first.'],
  ]],
  ['Developers', [
    ['/developers', 'Digivated API', 'Where to start with the free API and MCP server, with a first request to run and code for agents.'],
    ['/developers/mcp', 'MCP', 'How to add Digivated to Claude, ChatGPT, Cursor, VS Code and other AI apps, one click or one command each.'],
    ['/developers/api', 'API reference', 'Every address of the API with its fields, code to copy and a real answer.'],
  ]],
  ['Launch guides', [
    ['/how-to-launch', 'How to launch', 'The steps to create an account, submit a product, choose the free queue or Instant Launch, and move up The Floor.'],
    ['/launch-readiness-checklist', 'Launch readiness checklist', 'What to have ready before launch day: a working link, a tagline, a logo, screenshots, prices, a mobile check and a way to reach you.'],
    ['/how-to-get-first-users', 'How to get first users', 'Finding the first users of an indie app without ads, through launch boards, communities, directories, search pages and direct messages.'],
    ['/how-to-launch-an-ai-tool', 'How to launch an AI tool', 'Launching an AI tool with a live demo, clear prices and the launch boards that fit, free ones included.'],
    ['/where-to-launch-a-saas', 'Where to launch a SaaS', 'An order for launching a SaaS as a solo founder across Digivated, Peerlist, Indie Hackers, SaaSHub and Product Hunt, by what each is good for.'],
    ['/where-to-launch-a-side-project', 'Where to launch a side project', 'Launch sites for side projects compared by speed, feedback and audience, free ones included.'],
    ['/where-to-launch-an-indie-product', 'Where to launch an indie product', 'Where to launch by type of product, with an order that spreads boards, communities and directories over time.'],
    ['/get-feedback-before-product-hunt', 'Feedback before Product Hunt', 'How a smaller launch first, with one clear question, shows what to fix before a big one.'],
    ['/resources/guides', 'Guides', 'Short guides for makers, when articles are published.'],
  ]],
  ['Comparisons', [
    ['/product-hunt-alternatives', 'Product Hunt alternatives', 'Product Hunt and 14 alternatives by cost and wait. Ten offers were checked against published terms on December 26, 2026, including Digivated, with source links and a CSV.'],
    ['/launch-platforms-no-long-queue', 'Launch platforms with no long free queue', 'Fast free ways to launch: Digivated, Show HN, Peerlist, Indie Hackers and Fazier, checked in December 2026.'],
    ['/digivated-vs-product-hunt', 'Digivated vs Product Hunt', 'Cost, speed, ranking, links, feedback and audience, compared by Digivated and disclosed as such.'],
    ['/digivated-vs-uneed', 'Digivated vs Uneed', 'The free queue, the price, the badge and which product each one suits, checked in December 2026.'],
    ['/digivated-vs-fazier', 'Digivated vs Fazier', 'The free review, the link back, the price and which product each one suits, checked in December 2026.'],
    ['/digivated-vs-peerlist', 'Digivated vs Peerlist', 'A weekly launch from a profile against a daily queue, checked in December 2026.'],
  ]],
  ['How Digivated works', [
    ['/how-the-floor-works', 'How The Floor works', 'How points are earned, bought and expire, and how Today LIVE, All-time and the Daily Archive differ.'],
    ['/faq', 'FAQ', 'Direct answers about free listings, points, prices, the Daily Archive, badges, links and AI apps.'],
    ['/ranking-integrity', 'Ranking rules', 'How to tell paid points from earned ones, what is limited, and how to report a problem.'],
    ['/is-digivated-legit', 'Is Digivated legit', 'What Digivated is, who runs it, its published prices, Stripe checkout, refund terms and what it does not promise.'],
    ['/sponsor-digivated', 'Sponsor Digivated', 'A sponsor spot at $3 a week against Always on Today at $3 a month, and who each one suits.'],
    ['/indie-launch-data', 'Indie launch data', 'Numbers from Digivated itself, as CSV and JSON. Of 31 free launches completed December 20–26, 2026, the median time from submission to launch was 45.4 hours. Also public counts checked December 26, 2026, daily scores, the method and its limits.'],
  ]],
  ['About', [
    ['/about', 'About', 'What Digivated is, who runs it, how The Floor ranks products and the editorial policy.'],
    ['/contact', 'Contact', 'How to reach Digivated about an account, a launch, a payment, a listing or the API, and what to include.'],
    ['/brand', 'Logo and brand', `The official Digivated logo, wordmark and social card, brand colors, ready descriptions and how to use them. The old black D mark is retired. ${Object.values(brandAssets).map(({ name, files }) => `${name}: ${link(files[0][1])}`).join(' ')}`],
    ['/privacy', 'Privacy', 'What Digivated collects, who handles it, what AI apps can see and how to delete an account.'],
    ['/terms', 'Terms', 'Listing rules, payments, use of the API, and the fact that makers run their own products.'],
    ['/invstr', 'For investors', 'A page that shows the Invstr market dashboard.'],
  ]],
];
const pages = sections.flatMap(([, list]) => list);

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

const row = ([path, name, about]) => `- [${name}](${/^https:/.test(path) ? path : link(path)}): ${about}`;

export function renderLlmsTxt() {
  assertPagesCovered();
  const lines = [
    '# Digivated',
    '',
    `> Digivated is a launch platform and directory for indie products. Makers list an app, AI tool or side project free in a daily queue, or go live the same day for ${money(WALL.instantLaunchCents)}, then rise on The Floor: an open leaderboard where every point is earned or bought at ${money(WALL.pointCents)}, and every score shows which. Each day’s leaderboard is frozen at midnight UTC in the Daily Archive.`,
    '',
    'Digivated (https://digivated.com) is run independently by its founder, Langston. Product pages are written by the makers who submit them. News items summarize and link to their original publishers. Digivated does not promise traffic, rankings or sales.',
    '',
    '## When to use Digivated',
    '',
    `- To launch a product. Someone has an app, AI tool or side project and wants somewhere to launch it free, or today for ${money(WALL.instantLaunchCents)}. Read [How to launch](${ORIGIN}/how-to-launch), or call get_launch_options and launch_product.`,
    `- To find a product. Someone wants an indie app or AI tool for a job. Search [all products](${ORIGIN}/products), or call search and get_product.`,
    '- To see what is new or leading among indie products, today or on a past day. Call get_leaderboard, get_live_activity or get_daily_results.',
    '- To grow a listing. A maker asks how to climb, what a rank would take or what a launch brought in. Call plan_climb, get_my_stats and get_badge.',
    `- To hear from other makers. Someone wants feedback or has a question about building. Read or start a thread in [Community](${ORIGIN}/community), or call list_threads and start_thread.`,
    '',
    'It is not the place for guaranteed traffic or search rankings, hiring, or reviews of large companies’ software.',
    '',
    '## Connect an AI app or your own code',
    '',
    ...[
      ['https://digivated.com/mcp', 'MCP server', `For AI apps and agents, over Streamable HTTP. The tools named above are here. Reading needs no account, and acting for a maker uses their sign-in. [Setup for each app](${ORIGIN}/developers/mcp).`],
      ['/developers/api', 'Web API', `The same tools as plain JSON at https://digivated.com/api/v1, described in [OpenAPI](${ORIGIN}/openapi.json). Reading needs no key.`],
      ['/ask?query=launch+for+free', 'Questions in plain words', 'Put a question in the query and get matching products, makers, news and help as JSON.'],
      ['/developers/api#sandbox', 'Test mode', `Use ${SANDBOX.api} or ${SANDBOX.mcp} without a key to try everything that needs a sign-in, as a made-up maker. Nothing is saved, posted or charged.`],
      ['/developers/api#launch-link', 'Launch links', `For an assistant that is not connected. ${LAUNCH_LINK} opens the launch form with these fields filled in, each value URL-encoded, and the maker checks it and submits it.`],
      ['/auth.md', 'Signing a maker in', 'OAuth 2.1 for apps, or a personal key for a script, step by step.'],
      ['https://digivated.com/mcp/docs', 'Documentation server', 'A second MCP server that only searches and reads these pages.'],
      ['/.well-known/ai-catalog.json', 'Catalog', 'Both servers, the API and the skills for coding agents in one list.'],
    ].map(row),
    '',
    'Add .md to the address of a public page to read it as Markdown, such as https://digivated.com/pricing.md. No tool or request can charge anyone: a paid launch or a points purchase returns a payment link that a person opens. Upvotes and reviews only come from people on the site.',
    '',
    '## Pricing',
    '',
    pricing,
    '',
    'Product pages: every live product has a page at https://digivated.com/p/<slug> with its description, score breakdown and verified reviews. Paid listings and listings with a verified site badge link to the maker’s site with a dofollow link; other free listings use a tracked nofollow link.',
    '',
    ...sections.flatMap(([title, list]) => [`## ${title}`, '', ...list.map(row), '']),
    '## Smaller lists',
    '',
    ...[
      ['/developers/llms.txt', 'For developers', 'The MCP server and the API, with every tool.'],
      ['/products/llms.txt', 'Products', 'Every live product with its tagline and its page.'],
      ['/news/llms.txt', 'News', 'The latest stories with their summaries.'],
      ['/tools/llms.txt', 'Tools', 'The tool directory by category.'],
    ].map(row),
    '',
    '## Answer sources',
    '',
    ...['what-is', 'how-ranked', 'earn-points', 'clicks-and-points', 'price', 'connect-ai', 'feedback'].map(id => {
      const item = faq.find(entry => entry.id === id);
      return `- [${item.question}](${ORIGIN}/faq#${id}): ${item.answer}`;
    }),
    '',
    '## AI-assisted launch preparation',
    '',
    'For an assistant that is not connected to Digivated. Ask before making edits or deploying. Never request passwords, sign-in codes or payment details. The maker signs in, reviews the listing, confirms rights and handles submission and payment.',
    '',
    `- [How to use AI to prepare a launch](${ORIGIN}/how-to-launch#ai-assisted-launch)`,
    ...launchAssistantSteps.map(step => `- ${step}`),
    `- [Embed and verify your own free-launch badge](${ORIGIN}/how-to-launch#ai-assisted-badge)`,
    ...launchAssistantBadgeSteps.map(step => `- ${step}`),
    '',
    `Listing prompt for ChatGPT, Claude, Gemini or Perplexity: ${launchAssistantPrompt}`,
    '',
    `Badge prompt for Lovable, Bolt, Cursor, Codex or Claude Code: ${badgeAssistantPrompt}`,
    '',
    '## More detail',
    '',
    `- [Full description](${ORIGIN}/llms-full.txt): The same facts, plus the FAQ and the launch steps.`,
    `- [Sitemap](${ORIGIN}/sitemap.xml): Every public address, including live products, daily snapshots, threads and original Digivated news stories.`,
    `- [Report a listing or a score](${ORIGIN}/ranking-integrity#report): Include the product’s address, the time and the board. Leave out passwords and payment details.`,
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
    `- What to include: ${ORIGIN}/contact`,
    '- Listing corrections and score reports: https://digivated.com/ranking-integrity#report',
    '',
  ];
  return lines.join('\n');
}
