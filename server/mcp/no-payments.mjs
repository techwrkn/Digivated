// The same server with nothing to buy, at https://digivated.com/mcp/no-payments. Some app directories and teams allow no
// prices or payment links in a chat, so this edition leaves them out of the tools, the help, the guide and the skills.
// Everything else is the shared list in tools.mjs, so both servers always do the same work.
import { z } from 'zod';
import { plainSkills } from '../../src/data/agent-skills.mjs';
import { guideFrom } from '../../src/data/ai-guide.mjs';
import { finder, help as published, mainTopics } from './help.mjs';
import { OFFER, withoutOffers } from './offers.mjs';
import { toolByName as shared, TOOLS } from './tools.mjs';

const text = z.string(), whole = z.number().meta({ type: 'integer' });
const { plan_climb: climb, get_launch_options: options, list_my_products: mine, launch_product: launch, start_thread: start, reply_to_thread: reply } = Object.fromEntries(shared);
/** What is different here. A launch or a post cannot be taken back in the chat, which some directories want marked. */
const CHANGED = {
  create_checkout: null,
  plan_climb: {
    description: 'Points a product needs to reach a rank on the all-time board right now, and the ways to earn them. Leave product out to see what a new launch would need.',
    output: climb.output.omit({ cost_usd: true }).extend({ ways: z.array(z.object({ way: text, points: whole, note: text })) }),
  },
  get_launch_options: {
    title: 'See how to launch',
    description: 'The next open launch date, places left, what a listing needs, and how to write a launch link, which opens the launch form filled in without a sign-in here. Use it before launch_product or when someone asks about launching.',
    output: options.output.omit({ instant: true, pricing_url: true }).extend({ free: options.output.shape.free.omit({ price_usd: true }) }),
  },
  list_my_products: {
    description: 'The signed-in maker’s own products, live, queued or on hold, with rank, points, clicks, launch dates, badge and the best next step for each. Start here when someone says “my product”.',
    output: mine.output.extend({ products: z.array(mine.output.shape.products.element.extend({ status: z.enum(['live', 'in_queue', 'on_hold']) })) }),
  },
  launch_product: {
    description: 'Submit the maker’s product to Digivated’s daily launch queue. Call it with preview first, show the maker the listing and date, and submit once they agree. The name and website cannot change later. Calling it again for the same website never lists it twice.',
    input: launch.input.omit({ plan: true }), hints: { ...launch.hints, destructiveHint: true },
    output: launch.output.omit({ checkout: true }).extend({ status: z.enum(['preview', 'in_queue', 'live', 'on_hold']) }),
  },
  start_thread: { hints: { ...start.hints, destructiveHint: true } }, reply_to_thread: { hints: { ...reply.hints, destructiveHint: true } },
};
const tools = TOOLS.flatMap(tool => CHANGED[tool.name] === null ? [] : [{ ...tool, ...CHANGED[tool.name] }]);

const FREE = {
  id: 'is-it-free', title: 'Is Digivated free?', path: '/pricing',
  text: 'Launching in the daily queue, upvotes, reviews, the site badge, the community and this app are free. Makers can also choose paid options on the website, and some of them add points, so a rank says nothing about quality. None of them can be bought here. They are described at https://digivated.com/pricing, and questions about an earlier order are answered at https://digivated.com/contact.',
  also: 'price refund payment subscription cancel buy points instant launch always on today sponsor wallet',
};
/** Answers that make no sense once the sentences about paying are gone, in words of their own. */
const SAID = {
  'launch-steps': { text: `1. Create a free account: Sign up with your email or an account you already have. Your email stays private.
2. Submit your product: Add the name, website, a one-line tagline, a category and a logo file (PNG, JPG or WebP). The description is optional.
3. Join the queue: Up to ten launches go live each day, one per maker per day. A maker can have up to three active or queued projects in it.
4. Go live on The Floor: Launches go live in queue order just after midnight UTC and stay for 30 days.
5. Climb: Share your referral link, review other products, add your badge and keep your Discovery Streak.` },
  'earn-points': { title: 'How do I earn points?', text: 'Each upvote on your product adds 1 point for as long as it stays. Each eligible unique referral visitor adds 1 point for 30 days, up to 100 visitor points per listing per UTC day. A verified review of another product adds 2 points for 30 days, up to 5 reviews a day. A verified Digivated badge on your site adds 30 points while it stays up. The 30-day Discovery Streak adds a bonus when you finish it.' },
  'clicks-and-points': { text: 'A click records activity. A new eligible referral visitor earns one point for the listing. Repeat clicks from the same recognized visitor and visits identified as your own earn no extra points. Each listing can earn up to 100 visitor points per UTC day. Visitor points expire after 30 days.' },
  'products-upvotes-and-points': { text: 'An upvote comes from a signed-in visitor and adds 1 point for as long as it stays. Points also come from referral visits, reviewing other products, a verified site badge and options that makers can buy on the website. Points decide the rank on The Floor.' },
  'delete-account': { text: 'Open the settings in your dashboard and choose Delete my account. This removes your sign-in, profile, posts, comments, alerts and follows, takes your launches off the site and disconnects your AI apps. Records that tax law requires are kept. It can’t be undone.' },
  terms: { title: 'The rules for listing on Digivated', text: 'Submit work you have permission to share, and keep your listing accurate. A listing that breaks the rules can be removed. Makers run the products listed here, so check a product’s own terms before you use it.' },
  'guide-integrity-abuse': { text: 'Fake accounts, self-voting, votes that are not genuine and referral abuse can lead to removed points or listings. Removing an optional badge ends eligibility for the badge bonus after seven consecutive failed daily checks.' },
  'guide-ready-checklist': { text: 'Test signup, the core action, the mobile layout, the support email, analytics, the social preview and every link in the listing. Prepare a maker comment and time to answer replies.' },
  'guide-legit-real': { text: 'Digivated is a real indie product launch platform with public listings, a public points leaderboard called The Floor and a named founder. It does not guarantee traffic, search rankings or sales. Judge it by the public board and the terms.' },
};
/** Answers about paid options, comparisons with other sites that turn on price, and how to connect a different server. */
const LEFT_OUT = new Set(['snipe', 'guide-best-alternative', 'guide-which-better', 'guide-uneed-which', 'guide-fazier-which', 'guide-peerlist-which', 'guide-data-limits', 'ai-no-payments', 'ai-no-sign-in', 'ai-try-it']);
const all = published.flatMap(item => {
  if (item.id === 'price') return [FREE];
  if (SAID[item.id]) return [{ ...item, ...SAID[item.id] }];
  return LEFT_OUT.has(item.id) || OFFER.test(item.title) ? [] : [{ ...item, text: withoutOffers(item.text) }];
});
const main = new Set([...mainTopics.map(item => item.id), FREE.id]), say = id => all.find(item => item.id === id).text;

export const noPayments = {
  kind: 'no-payments', tools, toolByName: new Map(tools.map(tool => [tool.name, tool])), skills: plainSkills,
  help: { all, main: all.filter(item => main.has(item.id)), find: finder(all, ['what-is', 'launch-steps', 'how-ranked']) },
  guide: () => guideFrom(say, { steps: say('launch-steps'), earning: 'Earning points' }),
};
