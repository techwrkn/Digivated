// Every answer Digivated has published, and how a question finds the right one. The pages of the site show the same words.
import { basics } from '../../src/data/api-basics.mjs';
import { brandFaq } from '../../src/data/brand-assets.mjs';
import { connectQuestions, homeQuestions } from '../../src/data/developer-text.mjs';
import * as guides from '../../src/data/guide-pages.mjs';
import { faq, launchSteps, productAnswers } from '../../src/data/public-answers.mjs';

/** `about` goes before a question that says “it” on its own page, so it also makes sense in a list. A weight under 1 lets the FAQ go first. */
const from = (path, list, { before = '', about = '', weight = 1 } = {}) => list.map(item => ({ id: before + item.id, title: about + item.question, text: item.answer, path: `${path}#${item.id}`, weight }));
const GUIDES = [
  ['/how-the-floor-works', guides.floorFaq], ['/ranking-integrity', guides.integrityFaq], ['/is-digivated-legit', guides.legitFaq], ['/sponsor-digivated', guides.sponsorFaq],
  ['/launch-readiness-checklist', guides.readinessFaq], ['/product-hunt-alternatives', guides.alternativesFaq], ['/where-to-launch-an-indie-product', guides.whereToLaunchFaq],
  ['/launch-platforms-no-long-queue', guides.noQueueFaq], ['/where-to-launch-a-saas', guides.saasFaq], ['/where-to-launch-a-side-project', guides.sideProjectFaq],
  ['/how-to-launch-an-ai-tool', guides.aiToolFaq], ['/how-to-get-first-users', guides.firstUsersFaq], ['/get-feedback-before-product-hunt', guides.feedbackFaq],
  ['/digivated-vs-product-hunt', guides.versusFaq], ['/digivated-vs-uneed', guides.uneedFaq], ['/digivated-vs-fazier', guides.fazierFaq], ['/digivated-vs-peerlist', guides.peerlistFaq],
  ['/indie-launch-data', guides.dataFaq],
];
// The FAQ already answers these.
const REPEATED = new Set(['guide-legit-cost', 'guide-floor-what', 'guide-floor-badge', 'guide-where-free']);

/** The first ones are what people ask most. The rest come from the developer pages, the brand page and the guides. */
export const help = [
  ...from('/faq', faq),
  { id: 'launch-steps', title: 'How to launch on Digivated', path: '/how-to-launch', text: launchSteps.map((step, index) => `${index + 1}. ${step.title}: ${step.body}`).join('\n') },
  ...from('/categories', productAnswers, { before: 'products-' }),
  { id: 'privacy', title: 'Privacy, and what Digivated keeps about you', path: '/privacy', text: 'Your published listing shows your project’s details and keeps your email address private. Stripe handles payments and receives card details directly. Google Analytics runs only after you accept it in the cookie notice. You can delete your account yourself in your dashboard. The privacy page says exactly what is collected and why.' },
  { id: 'terms', title: 'The rules for listing and paying on Digivated', path: '/terms', text: 'Submit work you have permission to share, and keep your listing accurate. The same listing rules apply to free and paid launches, and a listing that breaks them can be removed. Makers run the products listed here, so check a product’s own terms before you use or buy it.' },
  ...from('/developers/mcp', connectQuestions, { before: 'ai-', about: 'Digivated in AI apps: ', weight: .8 }),
  ...from('/developers', homeQuestions, { before: 'api-', about: 'Digivated API: ', weight: .8 }),
  ...basics.map(part => ({ id: 'api-' + part.id, title: 'Digivated API: ' + part.title, path: '/developers/api#' + part.id, text: part.text.join('\n\n'), weight: .8 })),
  ...from('/brand', brandFaq, { before: 'brand-', weight: .8 }),
  ...GUIDES.flatMap(([path, list]) => from(path, list, { before: 'guide-', weight: .8 })).filter(item => !REPEATED.has(item.id)),
];
export const mainTopics = help.slice(0, faq.length + 1);

/* ---------- Matching a question to an answer ---------- */

const SKIP = new Set(('the a an and or for with without from that this these those what which where who how why does do did can could should would will are is be been was i we you he she they it its my your our their me us '
  + 'about any some there here of to in on at by as if so not no yes get got have has had need want please tell show find digivated much many best good like just also into than then work works working').split(' '));
// Said in several words, meant as one.
const PHRASES = [
  [/\bmoney back\b/g, 'refund'], [/\bhow much\b/g, 'price'], [/\brate limit(?:s|ed|ing)?\b/g, 'limit'], [/\bhow long\b/g, 'duration'], [/\b(?:log|sign)(?:ging|ing|ged|ed)?[ -]?(?:in|into|on|up)\b/g, 'signin'],
  [/\bgo(?:es|ing)? live\b/g, 'launch'], [/\bthe floor\b/g, 'leaderboard'], [/\b(?:a|per|each|every) day\b/g, 'daily'], [/\bwho(?: is|’s|'s)? (?:made|makes|built|owns|runs|created|founded|behind)\b/g, 'founder'], [/\btak(?:e|es|en|ing) down\b/g, 'delete'],
];
// The first word of each line stands for the others.
const SAME = [
  'price pricing cost costing fee charge cheap expensive', 'payment pay paying stripe card invoice receipt billing', 'refund refunded chargeback', 'signin login signup password register registration auth oauth authentication authenticate authorization',
  'delete remove erase close', 'edit change update rename modify correct', 'backlink backlinks dofollow nofollow', 'rank position algorithm', 'rule terms policy allowed', 'cancel cancelled canceled cancellation stop unsubscribe', 'subscription renew renewal monthly', 'upvote vote voting votes',
  'sponsor sponsorship advertise advertising advert ads', 'contact support email reach', 'legit legitimate safe scam trust trustworthy real reliable', 'queue wait waiting', 'submit submission add upload', 'buy bought purchase',
  'duration expire expiry expiration stay last', 'paging pagination paginate', 'founder owner', 'review rating testimonial', 'agent assistant bot', 'compare comparison versus vs', 'data privacy personal', 'startup saas',
  'traffic visitor visit click', 'user customer audience', 'key token', 'test sandbox staging dummy',
].map(line => line.split(' '));

/** The part of a word that stays when it is counted or bent: launches, launched and launching are one word. */
const stem = word => {
  if (word.length < 4) return word;
  const one = word.replace(/ies$/, 'y').replace(/(?<=[^su])s$/, ''), root = one.length > 4 ? one.replace(/(?:ing|ed|er)$/, '') : one;
  return (root.length > 3 ? root : one).replace(/(?<=.{3})e$/, '');
};
const meaning = new Map(SAME.flatMap(group => group.map(word => [stem(word), group[0]])));
const rawWords = text => PHRASES.reduce((said, [phrase, word]) => said.replace(phrase, word), String(text || '').normalize('NFKD').toLowerCase()).match(/[\p{L}\p{N}]{2,}/gu) || [];
const wordsOf = text => [...new Set(rawWords(text).filter(word => !SKIP.has(word)).map(stem).map(word => meaning.get(word) || word))];

/** Finds the entries closest to a question, best first. Rare words count for more than common ones, and a title that asks the same thing wins.
 *  `also` holds words people ask with that an entry does not use itself.
 *  `fit` says how much of the question an entry covers, from 0 to 1. `first` answers a question that only has everyday words, such as “how does it work”. */
export function finder(entries, first = []) {
  const known = entries.map(item => ({ item, title: new Set(wordsOf(item.title)), also: new Set(wordsOf(item.also)), text: new Set(wordsOf(item.text)) })), seen = new Map();
  for (const { title, text } of known) for (const word of new Set([...title, ...text])) seen.set(word, (seen.get(word) || 0) + 1);
  const worth = word => Math.log(1 + known.length / (seen.get(word) || 1));
  return question => {
    const asked = wordsOf(question).slice(0, 10), whole = rawWords(question).join(' ');
    if (!asked.length) return whole ? known.filter(({ item }) => first.includes(item.id)).map(({ item }) => ({ item, fit: .5, score: 5 })) : [];
    const all = asked.reduce((sum, word) => sum + worth(word), 0);
    return known.map(({ item, title, also, text }) => {
      let found = 0, named = 0;
      for (const word of asked) {
        if (title.has(word)) { found += worth(word); named++; } else if (also.has(word)) found += worth(word); else if (text.has(word)) found += worth(word) * .5;
      }
      const fit = found / all, near = title.size ? named / title.size : 0;
      return { item, fit, score: 10 * asked.length * fit * (.6 + .4 * near) * (item.weight || 1) };
    }).filter(row => row.fit >= .2).sort((a, b) => b.score - a.score);
  };
}
export const findHelp = finder(help, ['what-is', 'launch-steps', 'how-ranked']);
