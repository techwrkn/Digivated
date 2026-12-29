// Answers used by the FAQ page, its FAQPage schema, the launch guide and llms-full.txt.
// Keep each answer as plain text so the visible sentence and the schema stay the same.
// The Floor's rules are the source of truth in AGENTS.md.
import { contactEmail } from '../lib/contact.mjs';

export const WALL = Object.freeze({
  pointCents: 10, instantLaunchCents: 100, instantPoints: 10, freeDays: 30,
  packs: [[200, 20], [500, 55], [1000, 120]], alwaysOnCents: 300, sponsorCents: 300, sponsorDofollowCents: 200, freezeCents: 50,
});

export const faq = [
  {
    id: 'what-is',
    question: 'What is Digivated?',
    answer: 'Digivated is an indie product launch platform where makers list apps, AI tools and side projects, collect feedback and compete on a public leaderboard called The Floor. Up to three projects can join the free daily queue. Instant Launch costs $1 and goes live today with 10 permanent points and a dofollow link.',
  },
  {
    id: 'free-place',
    question: 'Where can I launch a startup, side project, or AI tool for free?',
    answer: 'You can submit up to three active or queued projects per maker for free on Digivated. Up to ten free launches go live each day in submission order, one per maker per day. Each stays on The Floor for 30 days.',
  },
  {
    id: 'how-ranked',
    question: 'How are products ranked on The Floor?',
    answer: 'By points. Today LIVE ranks the points a product gained today and All-time ranks its total. When two products tie, the one listed first stays ahead. Each day’s Today board is frozen at midnight UTC in the Daily Archive.',
  },
  {
    id: 'price',
    question: 'How much does it cost to launch on Digivated?',
    answer: 'Up to three active or queued projects per maker can launch free, and a verified site badge gives a free listing a dofollow link. Every additional project costs $5 once with Instant Launch included. For the first three, Instant Launch costs $1 and it skips the queue and adds 10 permanent points, a dofollow link and no 30-day expiry. Extra points cost $0.10 each, from $1 for 10. Wallet packs are $2 for 20 points, $5 for 55 and $10 for 120. Always on Today is $3 a month and sponsor slots are $3 a week, plus $2 for a dofollow link. You can cancel either at any time in your dashboard. Stripe handles checkout.',
  },
  {
    id: 'earn-points',
    question: 'Can I earn points without paying?',
    answer: 'Yes. Each upvote on your product adds 1 point for as long as it stays. Each eligible unique referral visitor adds 1 point for 30 days, up to 100 visitor points per listing per UTC day, and a referred purchase adds 5 points for 180 days. A verified review of another product adds 2 points for 30 days, up to 5 reviews a day. A verified Digivated badge on your site adds 30 points while it stays up. The 30-day Discovery Streak adds a bonus when you finish it.',
  },
  {
    id: 'clicks-and-points',
    question: 'Why do clicks and points differ on Digivated?',
    answer: 'A click records activity. A new eligible referral visitor earns one point for the listing, including through a sponsor slot. Repeat clicks from the same recognized visitor and visits identified as your own earn no extra points. Each listing can earn up to 100 visitor points per UTC day. Visitor points expire after 30 days.',
  },
  {
    id: 'snipe',
    question: 'What is a snipe?',
    answer: 'When the product just above yours is less than 10 points ahead, you can overtake it in one click with points from your prepaid wallet. Snipes start at 1 point, which is $0.10.',
  },
  {
    id: 'when',
    question: 'When does a launch go live?',
    answer: 'Instant Launch goes live as soon as Stripe confirms the $1 payment. Free launches are released up to ten a day, just after midnight UTC, in submission order, one per maker per day. The submit page shows your queue date before you join.',
  },
  {
    id: 'backlink',
    question: 'Do I get a dofollow backlink from Digivated?',
    answer: 'Yes, free, if you add the Digivated badge to your site and verify it. Your listing keeps a direct dofollow link for as long as the badge stays up. Instant Launch, Always on Today and founding makers get a direct dofollow link without a badge. Other free listings link through Digivated’s referral redirect, which still counts referral points. Digivated can’t guarantee traffic, search rankings or sales.',
  },
  {
    id: 'badge',
    question: 'How does the Digivated badge work?',
    answer: 'Once your listing is live, copy the HTML badge from your product page and place it on your own site. Verify the page and your listing gets 30 points and a dofollow link. Digivated checks it daily and removes both after 7 failed checks in a row.',
  },
  {
    id: 'share-product',
    question: 'What do I need to submit a product?',
    answer: 'A free Digivated account, your product’s name, website, a one-line tagline, a category and a logo file (PNG, JPG or WebP). A description is optional.',
  },
  {
    id: 'ai-assisted-launch',
    question: 'Can ChatGPT, Claude, Gemini, or another AI help me launch on Digivated?',
    answer: 'Yes. An assistant can draft your name, tagline and description from your public website and give you a link that opens the launch form filled in. You sign in, review the listing and submit or pay yourself. If you connect Digivated to your AI app, it can also send the listing once you say yes.',
  },
  {
    id: 'connect-ai',
    question: 'Can I use Digivated inside ChatGPT, Claude or Cursor?',
    answer: 'Yes. Digivated has a free MCP server that works in ChatGPT, Claude, Cursor, VS Code and other AI apps. Ask who is leading, find a product, prepare a launch or see how yours is doing. Looking things up needs no account. Paying and upvoting always stay with you.',
  },
  {
    id: 'api',
    question: 'Does Digivated have an API?',
    answer: 'Yes, and it is free. The Digivated API answers in JSON with the live leaderboard, products, makers, threads, news and daily results, and reading needs no key. With a personal key your own code can also launch and edit your products and read their numbers, and a sandbox lets you build it without an account.',
  },
  {
    id: 'pilot',
    question: 'What can Pilot do for a maker on Digivated?',
    answer: 'Pilot is Digivated’s AI launch assistant. Sign in and paste your public product URL into a new Pilot chat to prepare a listing, creator profile, social posts and a seven-day plan. You review the drafts and confirm submission. Paid launches require checkout.',
  },
  {
    id: 'directory',
    question: 'Where can I discover new indie apps and AI tools?',
    answer: 'Digivated’s Products page lists every live product. Search it, sort by newest or most upvoted, or pick a category such as AI tools, developer tools, design or productivity. The Floor shows today’s rankings and all-time standings. The Daily Archive shows how each day ended at midnight UTC.',
  },
  {
    id: 'feedback',
    question: 'Where can I get feedback on my app?',
    answer: 'Verified reviews on your product page come from people who visited it, and Threads is the place to ask a focused question. Try asking what felt confusing on a first visit.',
  },
  {
    id: 'how-long',
    question: 'How long does my listing stay on The Floor?',
    answer: 'A free listing stays up for 30 days after it goes live. Instant Launch has no end date. If your free listing is still live, you can add Instant Launch for $1 to keep it up.',
  },
  {
    id: 'refunds',
    question: 'Can I cancel a subscription or get a refund?',
    answer: 'You can cancel Always on Today or a sponsor slot at any time. Open the settings in your dashboard and choose Cancel next to it. It stays on until the last day you’ve paid for, and you won’t be charged again. Purchases are final except where a refund is required by law, and the terms shown at checkout apply. To ask about a refund, email us the name of your listing and the date and amount of the payment.',
  },
  {
    id: 'edit-listing',
    question: 'Can I edit my listing after I submit it?',
    answer: 'Yes. Sign in and choose Edit next to the product in your dashboard, or Edit listing on its page. You can change the tagline, description, category and logo, before and after it goes live. If the name or website has to change, email us.',
  },
  {
    id: 'sign-in',
    question: 'How do I sign in to Digivated?',
    answer: 'Use your email and password, ask for a sign-in link by email, or continue with Google or another account shown on the sign-in page. If you forgot your password, choose Forgot password there. A Digivated account is free.',
  },
  {
    id: 'delete-account',
    question: 'How do I delete my account?',
    answer: 'Open the settings in your dashboard and choose Delete my account. This removes your sign-in, profile, posts, comments, alerts and follows, takes your launches off the site, cancels any subscription and disconnects your AI apps. Payment records stay, as tax law requires. It can’t be undone.',
  },
  {
    id: 'contact',
    question: 'How do I contact Digivated?',
    answer: `Email ${contactEmail} or message @techwrk on X. Say which page you’re asking about, what you expected and what happened instead. Never send a password, a sign-in code or card details.`,
  },
  {
    id: 'indie-platform',
    question: 'Is Digivated an indie maker launch platform or a Product Hunt alternative?',
    answer: 'Yes. Digivated is an independent launch board for indie makers, with a transparent points leaderboard instead of hidden voting.',
  },
];

// Shown under the list on /products and in its FAQPage schema.
export const productAnswers = [
  {
    id: 'whats-listed',
    question: 'What will I find in the Digivated product directory?',
    answer: 'Every product that is live on Digivated right now: AI tools, developer tools, apps and side projects submitted by independent makers. Each one has its own page with a description, its points, its upvotes and any verified reviews.',
  },
  {
    id: 'new-products',
    question: 'How often are new indie products added?',
    answer: 'Up to ten free launches go live each day, just after midnight UTC. Instant Launch products appear as soon as payment is confirmed. The list opens with the newest first.',
  },
  {
    id: 'find-a-product',
    question: 'How do I find the right app or AI tool?',
    answer: 'Search by name or by what it does, or choose a category: AI tools, developer tools, productivity, design, marketing, business or other products. You can sort any list by newest, most upvoted, most points or name.',
  },
  {
    id: 'upvotes-and-points',
    question: 'What is the difference between upvotes and points?',
    answer: 'An upvote comes from a signed-in visitor and adds 1 point for as long as it stays. Points also come from referral visits, reviewing other products and a verified site badge, or can be bought at $0.10 each. Points decide the rank on The Floor.',
  },
  {
    id: 'add-a-product',
    question: 'How do I add my own product?',
    answer: 'Create a free account, then submit a name, website, one-line tagline, category and logo. Up to three projects per maker can join the free daily queue, or Instant Launch puts one live today for $1.',
  },
];

export const launchSteps = [
  { id: 'account', title: 'Create a free account', body: 'Sign up with your email or an account you already have. Your email stays private.' },
  { id: 'submit', title: 'Submit your product', body: 'Add the name, website, a one-line tagline, a category and a logo file (PNG, JPG or WebP). The description is optional.' },
  { id: 'plan', title: 'Choose free or Instant Launch', body: 'After three projects, each additional launch costs $5. For your first three, join the free queue, which releases up to ten launches a day, one per maker per day, or pay $1 for Instant Launch: live now, 10 permanent points and a dofollow link.' },
  { id: 'live', title: 'Go live on The Floor', body: 'Free launches go live in queue order just after midnight UTC, one per maker per day, and stay for 30 days. Instant Launch listings stay permanently.' },
  { id: 'climb', title: 'Climb', body: 'Share your referral link, review other products, add your badge and keep your Discovery Streak. Buy points at $0.10 each when you want to move faster.' },
];

// Shared by the public launch guide and the machine-readable site guide.
export const launchAssistantSteps = [
  'Share your public URL. Ask for a name, a one-line tagline, a category, a short description and a launch link with all of it.',
  'Open the link, and the launch form is filled in. Sign in directly on Digivated, and keep passwords and payment details out of chat.',
  'Check the logo, review the listing, then choose the free queue or Instant Launch yourself.',
];

export const launchAssistantBadgeSteps = [
  'Open your live product page on Digivated and copy the HTML badge.',
  'Paste it unchanged into a visible part of a page on your product’s website and publish.',
  'Enter that page’s URL on your Digivated product page to verify it.',
];

export const launchAssistantPrompt = 'Read https://digivated.com/how-to-launch#ai-assisted-launch. Draft a Digivated listing from my public URL: a name, a one-line tagline, a short description and a category (ai, developer-tools, productivity, design, marketing, business or other). Ask about missing details and show me the draft. Once I agree, give me a launch link with my details in it, URL-encoded: https://digivated.com/submit?url=…&name=…&tagline=…&category=…&description=… Leave sign-in, submitting and payment to me.';
export const badgeAssistantPrompt = 'Add this exact badge to the visible footer of my site, on the page I verify on Digivated. Keep the link, and the text or image inside it, intact. Include it in the original HTML so it works without JavaScript. Show me the change before publishing.';
