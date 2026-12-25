// Why one maker writes to another. A maker picks what they want on their profile (saved as openTo);
// Community sorts people by it, and the message sheet starts from it.
export const REASONS = [
  { id: 'feedback', label: 'Feedback', hint: 'Ideas and critique', icon: 'comment', wants: 'feedback', to: 'give feedback', about: 'some feedback' },
  { id: 'beta-testers', label: 'Beta testers', hint: 'Early product trials', icon: 'rocket', wants: 'early testers', to: 'test something early', about: 'testing it early' },
  { id: 'collaborators', label: 'Collaborators', hint: 'Build together', icon: 'people', wants: 'someone to build with', to: 'build with someone', about: 'building together' },
  { id: 'work', label: 'New work', hint: 'Jobs and freelance', icon: 'layers', wants: 'new work', to: 'hire a maker', about: 'a job' },
  { id: 'partners', label: 'Partnerships', hint: 'Integrations and resale', icon: 'link', wants: 'partners', to: 'set up a partnership', about: 'a partnership' },
  { id: 'promotion', label: 'Promotion swaps', hint: 'Share each other’s launch', icon: 'share', wants: 'promotion swaps', to: 'swap promotion', about: 'swapping promotion' },
  { id: 'offers', label: 'Offers', hint: 'Selling or licensing', icon: 'tag', wants: 'offers for their product', to: 'buy or license a product', about: 'an offer' },
];
export const REASON_IDS = REASONS.map(reason => reason.id);
export const reasonById = id => REASONS.find(reason => reason.id === id) || null;

/** "feedback, early testers and partners": the ids a maker picked, as words. */
export function wantsLine(ids) {
  const words = REASONS.filter(reason => ids?.includes(reason.id)).map(reason => reason.wants);
  return words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words.at(-1);
}

const line = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const BODY = {
  feedback: ({ their }) => `I spent some time with ${their} and have a few notes that might help. Would you like them here, or is there a better place?`,
  'beta-testers': ({ their }) => `I saw you are looking for early testers for ${their}. I would like to try it and send you honest notes. How do I get in?`,
  collaborators: ({ their }) => `I like what you are doing with ${their}, and I think we could build something together. Do you have 20 minutes this week to talk it through?`,
  work: () => 'I saw you are open to new work and have a project that may fit. Could you tell me when you are free and roughly what you charge?',
  partners: ({ their, mine }) => `I think ${their} and ${mine || 'what I make'} serve the same people. Would you be open to a small partnership we can both measure?`,
  promotion: ({ their, mine }) => `I would like to share ${their} with my audience. Would you do the same for ${mine || 'my product'}? I can go first.`,
  offers: ({ their }) => `I am interested in ${their}. Would you consider selling or licensing it, and what should I know before I make an offer?`,
};
/** A first message ready to edit. Used as it is when no AI key is set. */
export function introDraft({ reason, person = {}, me = {}, note = '' }) {
  const their = line(person.product, 70) || 'your work', mine = line(me.product, 70), name = line(person.name, 60), own = line(me.name, 60);
  const hello = `Hi${name ? ' ' + name.split(' ')[0] : ''},`;
  const intro = own && mine ? `I’m ${own}, I make ${mine}.` : own ? `I’m ${own}.` : mine ? `I make ${mine}.` : '';
  return [hello, [intro, (BODY[reason] || BODY.feedback)({ their, mine })].filter(Boolean).join(' '), line(note, 400), own ? 'Thanks,\n' + own : 'Thanks'].filter(Boolean).join('\n\n');
}
