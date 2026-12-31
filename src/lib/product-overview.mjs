import { collections, primaryBrowseCategory } from '../../server/browse-categories.mjs';
import { priceLabel } from './listing-price.mjs';

// Short examples based on the public maker descriptions. Only show one while
// the listing still describes the relevant feature.
const examples = new Map([
  ['pack-to-reality', [/pack|counter/i, 'Trading card collectors curious about the cost of opening packs', 'Open a few virtual packs and compare the receipt with the price of buying the card you wanted']],
  ['autopod', [/test drive/i, 'Print-on-demand sellers', 'Enter a slogan in Test Drive and check how the design looks before listing it on Etsy or Shopify']],
  ['kinetixseo', [/re-scans/i, 'Site owners and marketers', 'Choose one landing page, apply the suggested fix and scan it again to check the change']],
  ['launchry', [/screenshots/i, 'Founders preparing a launch', 'Pick a video style and give your agent screenshots of one workflow, then adjust the timing in the editable project']],
  ['speechzap', [/meeting notes/i, 'People who take notes by voice', 'Record a meeting recap and turn it into a follow-up email or a task list']],
  ['riff', [/side panel/i, 'People writing replies in a browser', 'Draft a LinkedIn reply in the side panel, then review it before posting']],
  ['indiepvp', [/matchup/i, 'People exploring new startups', 'Try both products in a matchup, vote for the one you would use and follow its place on the leaderboard']],
]);

// Some makers' text arrives with HTML entities already encoded. Show the
// characters they meant instead of the codes.
export function cleanListingText(value) {
  const decode = code => code <= 0x10ffff ? String.fromCodePoint(code) : '';
  return String(value ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => decode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, number) => decode(Number(number)))
    .replace(/&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

// Use only public listing fields. Missing details are omitted.
export function overview(item) {
  const topics = Object.entries(collections).filter(([, group]) => !group.legacy && group.products.includes(item.slug))
    .map(([key, group]) => [group.label, '/categories/' + key]);
  const primary = primaryBrowseCategory(item);
  const primaryPath = '/categories/' + primary.key;
  const visibleTopics = [[primary.label, primaryPath], ...topics.filter(([, path]) => path !== primaryPath)];
  let domain = '';
  try { domain = new URL(item.url).hostname.replace(/^www\./, ''); } catch {}
  const date = Date.parse(item.launched_at || '');
  const example = examples.get(item.slug);
  const matched = example && example[0].test(item.description || '');
  return [
    ['For', matched ? example[1] : ''],
    ['Try this', matched ? example[2] : ''],
    ['Category', visibleTopics],
    ['Pricing', priceLabel(item)],
    ['Website', domain],
    ['Launched', Number.isFinite(date) ? new Date(date).toLocaleDateString('en-US', { dateStyle:'medium', timeZone:'UTC' }) : ''],
  ].filter(([, value]) => value.length);
}
