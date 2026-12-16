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
    id: 'share-product',
    question: 'Can I submit a product I didn’t make?',
    answer: `Yes. When you submit, choose “Someone else made it.” The launch shows “Submitted by” your name, and no maker is credited. Free shares get a quick review before they go live. If it’s your product, use the “Is this yours?” link on its page to claim it.`,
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
    answer: `The Listed on Digivated badge links to your project. Choose a plain text link or a black or white badge with an upvote counter. Paste the link into the visible HTML of the page you submit, then publish. Paid plans skip this step.`,
  },
  {
    id: 'backlink',
    question: 'Do I get a dofollow backlink from Digivated?',
    answer: `Yes. Every live launch page links to your site with a normal dofollow link, on every plan. Visit buttons on the board and in the directory link there too. We can’t guarantee traffic, search rankings or sales.`,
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
    body: `Copy your badge from the submit page or My launches. Paste it into the visible HTML of the page you submitted, publish the page and check your badge.`,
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
  ['/launch', 'Submit launch'],
  ['/pricing', 'Pricing'],
  ['/badges', 'Badge styles'],
  ['/dashboard', 'Dashboard'],
  ['/points', 'Feedback Points'],
  ['/threads', 'Threads'],
  ['/terms', 'Listing rules'],
];

// Shared by the public launch guide and the machine-readable site guide.
export const launchAssistantSteps = [
  'Share your public URL. Ask for a product name, category and a description of 20 to 600 characters.',
  'Sign in directly on Digivated. Keep passwords and payment details out of chat.',
  'Add a square logo. Review your draft, plan and launch time before you publish or pay.',
];


export const launchAssistantBadgeSteps = [
  'Choose Copy AI prompt on the submit page or in My launches. It includes your badge code.',
  'Paste it into your site builder with the exact URL you submitted. Check for a visible footer link in the page HTML.',
  'Publish the page. Use Verify badge & submit or Check my website and wait for confirmation.',
];

export const launchAssistantPrompt = 'Read https://digivated.com/how-to-launch#ai-assisted-launch. Draft a Digivated listing from my public URL. Ask about missing details and show me the draft. Leave sign-in, edits, checkout and submission to me.';
export const badgeAssistantPrompt = 'Add this exact link to the visible footer of the page I submitted to Digivated. Keep the href, data-digivated-project attribute, and badge text or image intact. Include it in the original HTML so it works without JavaScript. Show me the change before publishing.';
