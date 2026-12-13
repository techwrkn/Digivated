import { PLANS } from '../lib/plans.mjs';
import { BOOST_POINTS_PER_VOTE, DAILY_POINT_CAP, REVIEW_MIN_SECONDS } from '../lib/feedback-score.mjs';

const free = PLANS.free;
const starter = PLANS.starter;
const pro = PLANS.member;

// Answers used by the FAQ page, its FAQPage schema, and llms-full.txt.
// Keep each answer as plain text so the visible sentence and the schema stay the same.
export const faq = [
  {
    id: 'what-is',
    question: 'What is Digivated?',
    answer: 'Digivated is a free launch platform for independent builders. You publish a product, visitors try it and leave feedback, and you can earn Feedback Points. A free launch goes live on a Monday at 9 AM Eastern after the Digivated badge on your site is verified.',
  },
  {
    id: 'free-place',
    question: 'Where can I launch a startup, side project, or AI tool for free?',
    answer: `On Digivated. The Free plan includes ${free.limit} project. Create an account, submit the product, and add a Digivated badge to the page you submitted. After the badge is verified, it goes live on the Monday you chose, at 9 AM Eastern. The same listing rules apply to a startup, a side project, and an AI tool.`,
  },
  {
    id: 'indie-platform',
    question: 'Is Digivated an indie maker launch platform or a Product Hunt alternative?',
    answer: 'Digivated is an independent launch board for products from indie makers. Visitors browse weekly launches, upvote, and discuss them. One project can launch for free. Digivated has a Product Hunt listing, linked from the site footer, and the footer also shows a Featured on LaunchAI mark for Digivated itself. Makers embed a separate Featured on Digivated badge. Digivated does not publish comparison scores against other launch sites.',
  },
  {
    id: 'ai-assisted-launch',
    question: 'Can ChatGPT, Claude, Gemini, or another AI help me launch on Digivated?',
    answer: 'Yes. An AI assistant can draft your listing, help fill the official New Launch form with your permission, and help embed your own Digivated badge for a free launch. You sign in directly, review your details and site changes, and submit or pay yourself.',
  },
  {
    id: 'feedback',
    question: 'Where can I get feedback on my app?',
    answer: 'Each published project has a discussion on its launch page. Threads is a forum where makers ask questions and talk about building. Visitors can try a product and leave a specific comment, which can earn them Feedback Points.',
  },
  {
    id: 'points',
    question: 'How do Feedback Points work?',
    answer: `Sign in, spend at least ${REVIEW_MIN_SECONDS} seconds on someone else's product, and leave a specific comment. You can earn points once per project, and comments on your own project do not earn points. The daily cap is ${DAILY_POINT_CAP} points. The Feedback Points page lists the current amounts. Every ${BOOST_POINTS_PER_VOTE} points from the past seven days adds 1 to the Top directory score of your published projects. Boosts are shown separately from upvotes. During the first 24 hours of a Monday launch, the weekly order rotates hourly and upvote counts stay hidden.`,
  },
  {
    id: 'badge',
    question: 'How does the Digivated badge work?',
    answer: 'The badge is a snippet you paste on your site. It links to your Digivated listing and can show live upvotes. A free launch needs that badge visible on the page you submitted. Dark, light, terminal, and text styles all verify. The checker reads the page HTML, so the badge has to be in the HTML and not only inside a component that loads later. Starter and Pro do not require a badge. The Featured on LaunchAI mark in the Digivated footer belongs to this site. It is not the badge makers embed.',
  },
  {
    id: 'backlink',
    question: 'Does a Digivated launch link to my new product?',
    answer: 'A published launch page links to the product website, and the Visit button on the homepage does too. The badge on your site links back to your Digivated listing. Digivated does not promise search rankings, a set number of visits, or sales.',
  },
  {
    id: 'price',
    question: 'How much does it cost to launch on Digivated?',
    answer: `Free is $${free.priceUSD} and includes ${free.limit} project, with Monday launches after a badge check. Starter is a one-time $${starter.priceUSD} payment for up to ${starter.limit} projects. Pro is a one-time $${pro.priceUSD} payment for unlimited projects. Starter and Pro publish right away and do not need a badge. Pro also includes a promotional post on X and product testing and feedback for one project. Stripe handles checkout. Live and pending projects both count toward a limit. Archive or delete one to free a slot.`,
  },
  {
    id: 'when',
    question: 'When does a launch go live?',
    answer: 'A verified free launch goes live on its own on the Monday you chose, at 9 AM Eastern. Your dashboard shows that date. Starter and Pro go live when payment is complete. For the first 24 hours after the Monday handoff, launch order rotates hourly and upvote counts stay hidden.',
  },
];

export const launchSteps = [
  {
    id: 'account',
    title: 'Create a free account',
    body: 'Sign up with Google or email. The email on a launch stays private and is not shown on the public listing.',
  },
  {
    id: 'submit',
    title: 'Submit the product',
    body: 'On New Launch, add the product URL, name, category, and a description of 20 to 600 characters. Upload a square logo as a PNG, JPG, or WebP, up to 10 MB. Say what the product does and who it is for.',
  },
  {
    id: 'plan',
    title: 'Choose Free, Starter, or Pro',
    body: `Free includes ${free.limit} project and goes live on a Monday you choose, at 9 AM Eastern, after the badge check. Starter is $${starter.priceUSD} once for up to ${starter.limit} projects. Pro is $${pro.priceUSD} once for unlimited projects. Starter and Pro publish immediately and do not need a badge. Checkout is handled by Stripe.`,
  },
  {
    id: 'badge',
    title: 'Add the badge if you are launching free',
    body: 'Copy the badge from your dashboard and paste it on the page you submitted. Keep it where people can see it. Dark, light, terminal, and a text link all verify. The checker reads that page’s HTML. If the badge only appears after JavaScript runs, paste it into the page HTML, publish, and verify again.',
  },
  {
    id: 'live',
    title: 'Wait for Monday, or publish now',
    body: 'A verified free launch publishes by itself at 9 AM Eastern on that Monday. Paid plans go live when the payment completes. The dashboard shows the date. During the first 24 hours, this week’s board rotates hourly and upvote counts stay hidden.',
  },
  {
    id: 'feedback',
    title: 'Collect feedback',
    body: 'Your launch page includes a discussion and a link to your product. Threads is the maker forum. Visit other products and leave specific feedback to earn Feedback Points, which can add a boost to your own listing in Top.',
  },
];

export const launchStepLinks = [
  ['/login?mode=signup&next=%2Flaunch', 'Create an account'],
  ['/launch', 'New Launch'],
  ['/pricing', 'Pricing'],
  ['/badges', 'Badge styles'],
  ['/dashboard', 'Dashboard'],
  ['/points', 'Feedback Points'],
  ['/threads', 'Threads'],
  ['/terms', 'Listing rules'],
];

// Shared by the public launch guide and the machine-readable site guide.
export const launchAssistantSteps = [
  'Read the public launch guide and pricing. Help the maker prepare a product name, exact public launch URL, category, a description of 20 to 600 characters, and a square logo they have permission to use.',
  'With the maker’s permission, help fill the form on the official Digivated New Launch page. The maker signs in on Digivated directly. Never ask for their password, verification codes, or payment details in chat.',
  'Hand control back before publishing or checkout. The maker reviews the details, picks the plan and launch date where applicable, confirms they can share the product and logo, and submits or pays themselves.',
];


export const launchAssistantBadgeSteps = [
  'Free launches require a badge. Copy the exact code for your project from New Launch when it appears, or from Your Projects after saving. The public badge gallery shows styles, not your project code. Paid launches do not require a badge.',
  'If the maker authorizes edits to their own site, draft the smallest HTML change. Put the code in a visible spot such as the footer on the exact URL they submitted. Use the original snippet in the HTML served by the site, not a hidden widget or a badge injected only after JavaScript runs.',
  'Have the maker review the change before deploying their site. After it is live, the maker uses Verify badge & submit if the listing is still a draft, or Check my website if they already saved it. If verification fails, check the live URL and page source for the original code. Do not mark the launch verified until Digivated confirms it.',
];

export const launchAssistantPrompt = 'Read https://digivated.com/how-to-launch#ai-assisted-launch. Help me draft a Digivated listing from my public product URL. Ask for anything missing and show me the draft. If I choose Free, ask me for my exact project badge code and show the smallest change to put it in the visible HTML of the page I submitted. Let me review before any edit or deploy. Leave sign-in, checkout, and final submission to me.';
