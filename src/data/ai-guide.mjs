// The pages AI apps read about Digivated, as Markdown. Every rule and price comes from the published answers, so there is one version of each.
import { faq, launchSteps, WALL } from './public-answers.mjs';

const usd = cents => '$' + (cents % 100 ? (cents / 100).toFixed(2) : cents / 100);
const entry = id => faq.find(item => item.id === id), said = id => entry(id).answer, asked = id => entry(id).question;

const STEPS = launchSteps.map((step, index) => `${index + 1}. ${step.title}. ${step.body}`).join('\n');
/** The guide in someone's words: `say` gives the answer for an id of the FAQ. */
export const guideFrom = (say, { steps = STEPS, earning = 'Earning points without paying' } = {}) => `# How Digivated works

${say('what-is')}

## Launching

${steps}

## Ranking

${say('how-ranked')}

## ${earning}

${say('earn-points').replace(/^Yes\. /, '')}

## The badge

${say('badge')}

## ${asked('backlink')}

${say('backlink')}

Submit a product: https://digivated.com/submit
See the leaderboard: https://digivated.com/
Browse every product: https://digivated.com/categories
`;
export const guideText = () => guideFrom(said);

/** Every price in one table. The numbers are the ones checkout uses. */
export const PRICES = [
  { name: 'Free launch', usd: 0, per: '', get: `A place in the daily queue, live for ${WALL.freeDays} days. Up to three active or queued projects per maker. A verified site badge adds 30 points and a dofollow link.` },
  { name: 'Instant Launch', usd: WALL.instantLaunchCents / 100, per: 'once', get: `Live as soon as the payment is confirmed, ${WALL.instantPoints} permanent points, a dofollow link and no end date.` },
  { name: 'Additional project', usd: 5, per: 'once', get: 'Each project after the first three, with Instant Launch included.' },
  { name: 'Points for a product', usd: WALL.pointCents / 100, per: 'each', get: 'Permanent points, from 10 at a time.' },
  ...WALL.packs.map(([cents, points]) => ({ name: `Wallet pack, ${points} points`, usd: cents / 100, per: 'once', get: 'Points to use later, whenever you choose.' })),
  { name: 'Always on Today', usd: WALL.alwaysOnCents / 100, per: 'a month', get: 'One point a day and a dofollow link while it runs. Cancel any time in the dashboard.' },
  { name: 'Sponsor spot', usd: WALL.sponsorCents / 100, per: 'a week', get: `A place beside the leaderboard. A dofollow link is ${usd(WALL.sponsorDofollowCents)} a week more. Cancel any time in the dashboard.` },
  { name: 'Streak freeze', usd: WALL.freezeCents / 100, per: 'once', get: 'Keeps a Discovery Streak safe for 7 missed days.' },
];
export const pricingText = () => `# Digivated pricing

${said('price')}

| What | Price in USD | What you get |
| --- | --- | --- |
${PRICES.map(item => `| ${item.name} | ${item.usd ? usd(Math.round(item.usd * 100)) + (item.per ? ' ' + item.per : '') : 'Free'} | ${item.get} |`).join('\n')}

Using Digivated’s MCP server and API is free.

Payments run on Stripe Checkout. An AI app can prepare a payment link, and only a person can pay it. Digivated does not promise traffic, search rankings or sales.

More detail: https://digivated.com/pricing
`;
