import { faq, launchAssistantBadgeSteps } from '../src/data/public-answers.mjs';

// Only published copy and vetted routes go into the assistant's reference material.
const answer = id => faq.find(item => item.id === id).answer;
const topics = [
  [/\b(refunds?|(cancel|stop)\w*\b.*\b(subscriptions?|plans?|sponsor\w*|slots?|always on today|renew\w*|paying))\b/i, '/faq#refunds', 'See how to cancel', answer('refunds')],
  [/\b(clicks?|referral visits?|visitor points?)\b/i, '/faq#clicks-and-points', 'Check visitor eligibility', answer('clicks-and-points')],
  [/\bbadges?\b/i, '/badges', 'Open site badges', answer('badge'), launchAssistantBadgeSteps.map((step, i) => (i + 1) + '. ' + step).join('\n')],
  [/\b(queue|wait time|when.*go live|launch date)\b/i, '/tools/launch-queue-tracker', 'Check the free queue', answer('when'), 'Choose your deadline in UTC in the queue tracker. Check availability again when you submit. An estimate does not reserve a place.'],
  [/\b(sponsor\w*|advertis\w*|ad slots?)\b/i, '/sponsor-digivated', 'See sponsorship options', 'A sponsor slot costs $3 a week. A dofollow link adds $2 a week. Booking buys placement. Only qualifying referred visitors add points.', answer('clicks-and-points')],
  [/\b(daily archive|yesterday|past rankings|previous winners)\b/i, '/daily', 'Browse daily results', 'The Daily Archive freezes each day’s rankings at midnight UTC. Pick a date to see that result. Today LIVE keeps moving until the next cutoff.'],
  [/\b(the floor|ranking rules|leaderboard|ties|all.time)\b/i, '/how-the-floor-works', 'Explore The Floor', answer('how-ranked'), answer('earn-points')],
  [/\b(wallet|top up|point packs?|snipe)\b/i, '/pricing', 'Compare wallet packs', 'The prepaid wallet offers 20 points for $2, 55 for $5 or 120 for $10. '+answer('snipe')],
  [/\b(pricing|instant launch|launch costs?|launch price)\b/i, '/pricing', 'Compare launch options', answer('price'), answer('when')],
  [/\b(backlinks?|dofollow|nofollow)\b/i, '/faq#backlink', 'Check link rules', answer('backlink')],
  [/\b(earn points|upvotes?|free points)\b/i, '/faq#earn-points', 'See ways to earn points', answer('earn-points')],
  [/\b(feedback|reviews?)\b/i, '/community', 'Open Community', answer('feedback')],
  [/\b(analytics|traffic report)\b/i, '/dashboard?tab=analytics', 'Open analytics', 'Sign in and open Analytics in your dashboard. Compare product page views with visits to your website before you judge a change to your listing.', answer('clicks-and-points')],
  [/\b(product directory|products page|all products|browse products|find products)\b/i, '/categories', 'Browse products', answer('directory')],
  [/\b(launch data|launch statistics|launch stats)\b/i, '/indie-launch-data', 'Explore launch data', 'Use the published launch data for dated observations. Check the sample size and date range before applying those numbers to your launch.'],
  [/\b(checklist|launch readiness)\b/i, '/launch-readiness-checklist', 'Review launch readiness', answer('share-product')],
  [/\b(pilot|what can you do)\b/i, '/faq#autofill', 'Autofill a listing', answer('autofill')],
  [/\b(report a|cheating|suspicious|ranking integrity)\b/i, '/ranking-integrity#report', 'Report a ranking issue', 'Include the product URL, when you noticed the issue and what changed. Leave passwords and payment details out of the report.'],
];
export const guidePages = Object.fromEntries(topics.map(([, href, label]) => [href, label]));

export function guideFor(turns, page) {
  const question = turns.at(-1).text.trim();
  const previous = turns.slice(0,-1).reverse().find(t => t.role === 'user' && topics.some(([pattern]) => pattern.test(t.text)));
  const follow = /^(how( do i do (that|it))?|walk me through( it)?|tell me more|what next|where|show me|more details)[?.! ]*$/i.test(question);
  const match = text => topics.find(([pattern]) => pattern.test(text));
  const topic = match(question) || (follow && previous && match(previous.text)) || topics.find(([, href]) => href === page);
  if (!topic) return null;
  const [, href, label, summary, steps] = topic;
  const detail = follow || /\b(install|embed|step by step|walk me through|verify)\b/i.test(question);
  return { href, label, text: detail && steps ? steps : summary,
    reference: [href, summary, steps].filter(Boolean).join('\n'),
    explain: follow || /^(explain this page|what can i do here)[?.! ]*$/i.test(question) ||
      (match(question) && /^(why|where|how|what|when|does|can i|do |is |explain|show me|walk me through|tell me)\b/i.test(question)
       && !/\b(my (stats|traffic|analytics|rank|balance)|draft|rewrite|compare|review my|plan my|top \d+)\b|#\d/i.test(question)) };
}

// The same read-only quote as the submission form. Never infer availability from chat history.
export async function queueSnapshot(ctx) {
  try {
    const { data, error } = await ctx.db().rpc('digivated_v2_launch_quote');
    const { date, capacity, booked } = data || {};
    if (!error && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= new Date(ctx.now()).toISOString().slice(0,10)
      && Number.isInteger(capacity) && Number.isInteger(booked) && booked >= 0 && capacity > booked) {
      return 'Next free launch: **' + date + ' UTC**. ' + (capacity - booked) + ' of ' + capacity + ' spots open. Your place is confirmed when you submit.';
    }
  } catch { /* The tracker can retry independently. */ }
  return 'I couldn’t verify the next open date. Check the queue tracker before you submit.';
}
