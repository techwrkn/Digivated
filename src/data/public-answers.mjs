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
    answer: `Digivated is a free launch platform for independent builders. Share your product, try new tools and trade feedback with other makers.`,
  },
  {
    id: 'free-place',
    question: 'Where can I launch a startup, side project, or AI tool for free?',
    answer: `Launch ${free.limit} project free on Digivated. Add your badge to the page you submit. Choose Instant to go live as soon as we verify it, any time of day.`,
  },
  {
    id: 'indie-platform',
    question: 'Is Digivated an indie maker launch platform or a Product Hunt alternative?',
    answer: `Yes. Digivated is an independent launch board for indie makers. Browse new products, upvote your favorites or launch one for free.`,
  },
  {
    id: 'ai-assisted-launch',
    question: 'Can ChatGPT, Claude, Gemini, or another AI help me launch on Digivated?',
    answer: `Yes. An assistant can draft your listing and help add the badge. You sign in, review the changes and submit or pay yourself.`,
  },
  {
    id: 'feedback',
    question: 'Where can I get feedback on my app?',
    answer: `Invite people to comment on your launch page, or ask a focused question in Threads. Try asking what felt confusing on a first visit.`,
  },
  {
    id: 'points',
    question: 'How do Feedback Points work?',
    answer: `Sign in, try another maker’s product for ${REVIEW_MIN_SECONDS} seconds or more and leave a specific comment. Earn points once per project, up to ${DAILY_POINT_CAP} per day. Every ${BOOST_POINTS_PER_VOTE} points in the past week adds 1 to your products’ Top directory score.`,
  },
  {
    id: 'badge',
    question: 'How does the Digivated badge work?',
    answer: `Your badge links to your listing and can show live upvotes. For Free, paste it into the visible HTML of the page you submit. All styles work. Starter and Pro skip this step.`,
  },
  {
    id: 'backlink',
    question: 'Does a Digivated launch link to my new product?',
    answer: `Yes. Your listing and the Visit button link to your site. We can’t guarantee traffic, search rankings or sales.`,
  },
  {
    id: 'price',
    question: 'How much does it cost to launch on Digivated?',
    answer: `Free covers ${free.limit} project with a verified badge. Starter costs $${starter.priceUSD} once for ${starter.limit} projects. Pro costs $${pro.priceUSD} once for unlimited projects. Both paid plans include an X post and skip the badge. Pro adds 1on1 Verified Direct Product Feedback for one project.`,
  },
  {
    id: 'when',
    question: 'When does a launch go live?',
    answer: `Instant works around the clock. Paid launches go live on submission. Free launches go live as soon as we verify your badge. Prefer a date? Scheduled launches go live at 9 AM Eastern that day, or on verification if your badge arrives later.`,
  },
];

export const launchSteps = [
  {
    id: 'account',
    title: 'Create a free account',
    body: `Sign up with Google or email. Your email stays private.`,
  },
  {
    id: 'submit',
    title: 'Submit the product',
    body: `Paste your link. Check the name and category, then describe who it helps in 20 to 600 characters. Add a square PNG, JPG or WebP logo up to 10 MB.`,
  },
  {
    id: 'plan',
    title: 'Choose Free, Starter, or Pro',
    body: `Free covers ${free.limit} project with a badge. Starter covers ${starter.limit} projects for $${starter.priceUSD} once. Pro is unlimited for $${pro.priceUSD} once. Neither paid plan needs a badge.`,
  },
  {
    id: 'badge',
    title: 'Add the badge if you are launching free',
    body: `Copy your badge from New Launch or your dashboard. Paste it into the visible HTML of the page you submitted, publish the page and check your badge.`,
  },
  {
    id: 'live',
    title: 'Schedule a date, or publish now',
    body: `Choose Instant to go live right away, any hour. Free launches need a verified badge first. Pick a date instead to launch at 9 AM Eastern.`,
  },
  {
    id: 'feedback',
    title: 'Collect feedback',
    body: `Share your launch page to get comments. Ask a question in Threads or earn Feedback Points by reviewing another maker’s work.`,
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
  'Check the guide and pricing. Gather the name, public URL, category, a 20 to 600 character description and a square logo the maker can use.',
  'With permission, fill in New Launch. The maker signs in on Digivated directly. Never ask for passwords, codes or payment details in chat.',
  'Hand control back before publishing or checkout. The maker reviews the listing, confirms rights, picks a plan and timing, then submits or pays.',
];


export const launchAssistantBadgeSteps = [
  'Copy the exact code from New Launch or Your Projects. Paid launches do not require a badge.',
  'With permission, draft a visible badge on the exact URL submitted. Keep the snippet in the HTML served by the site so it works without JavaScript.',
  'Get approval before deploying. The maker clicks Verify badge & submit or, for a saved project, Check my website. Wait until Digivated confirms verification.',
];

export const launchAssistantPrompt = 'Read https://digivated.com/how-to-launch#ai-assisted-launch. Help me draft a Digivated listing from my public product URL. Ask for anything missing and show me the draft. If I choose Free, ask me for my exact project badge code and show the smallest change to put it in the visible HTML of the page I submitted. Let me review before any edit or deploy. Leave sign-in, checkout, and final submission to me.';
