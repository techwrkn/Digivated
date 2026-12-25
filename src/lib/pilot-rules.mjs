import { faq } from '../data/public-answers.mjs';

const answers = new Map(faq.map(item => [item.id, item.answer]));
const rules = [
  ['badge', /\bbadges?\b/, 'pricing'],
  ['snipe', /\bsnip(e|ing|es)\b/, 'pricing'],
  ['backlink', /\b(backlinks?|dofollow|nofollow)\b/, 'pricing'],
  ['earn-points', /\b(earn|gain|get|collect|more)\b.*\bpoints\b|\b(upvotes?|referrals?|verified reviews?)\b|\b(climb|rank higher|move up|rise)\b.*\b(free|paying|spending|money|organic\w*)\b|\bfree\b.*\b(points|climb|rank)\b/, 'rank'],
  ['when', /\bqueue\b|\bwhen\b.*\b(go live|launch)\b/, 'listing'],
  ['price', /\b(launch price|pricing|wallet packs?|instant launch|always on today)\b|\b(cost|how much)\b.*\blaunch\b|\blaunch\b.*\bcost\b/, 'pricing'],
  ['how-ranked', /\b(tie breaker|ties|how.*rankings? work|how.*ranked|today vs all.time)\b/, 'rank'],
  ['free-place', /\b(launch|list|submit)\b.*\bfree\b|\bfree launch\b/, 'listing'],
  ['share-product', /\bwhat.*need.*(submit|list a product)\b/, 'listing'],
  ['what-is', /^what is digivated\??$/, 'listing'],
];

export function ruleAnswer(question) {
  const text = question.trim().toLowerCase();
  if (!text || /^(write|rewrite|draft|translate|review|critique|create|edit|summarize)\b/.test(text)) return null;
  const exact = faq.find(item => item.question.toLowerCase() === text);
  const rule = rules.find(([, pattern]) => pattern.test(text));
  const id = exact?.id || rule?.[0];
  if (!id || !answers.has(id)) return null;
  const answer = id === 'earn-points'
    ? 'Start with the badge. ' + answers.get('badge') + '\n\n' +
      answers.get(id).replace(/^Yes\. /, '').replace(/ A verified Digivated badge[^.]+\./, '')
    : answers.get(id);
  return { ai: false, source: 'Digivated rules', answer, action: rule?.[2] || 'pricing' };
}
