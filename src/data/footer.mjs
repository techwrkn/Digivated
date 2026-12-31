/** Every address here is the final one: no redirects, no repeats.
 * @type {Array<[string, Array<[string, string]>]>} */
export const footerSections = [
  ['Discover', [
    ['Products', '/products'], ['Daily archive', '/daily'], ['Community', '/community'],
    ['News', '/news'], ['AI tools directory', '/tool-directory'], ['Launch statistics', '/launch-statistics'],
    ['Indie launch data', '/indie-launch-data'],
  ]],
  ['Categories', [
    ['AI tools', '/categories/ai-tools'], ['Developer tools', '/categories/developer-tools'],
    ['Productivity', '/categories/productivity'], ['Design', '/categories/design'],
    ['Marketing', '/categories/marketing'], ['Business', '/categories/business'],
  ]],
  ['For makers', [
    ['Submit a product', '/submit'], ['How to launch', '/how-to-launch'], ['How The Floor works', '/how-the-floor-works'],
    ['Pricing', '/pricing'], ['Free tools', '/tools'], ['Launch queue tracker', '/tools/launch-queue-tracker'],
    ['Site badges', '/badges'], ['Backlink checker', '/tools/backlink-checker'],
  ]],
  ['Directories', [
    ['All directories', '/directories'], ['Free listings', '/directories/free'],
    ['Dofollow listings', '/directories/dofollow'], ['DR leaderboard', '/directories/leaderboard'],
    ['Launch guides', '/directories/guides'], ['Track submissions', '/directories/tracker'],
    ['Add a directory', '/directories/submit'],
  ]],
  ['Compare', [
    ['Product Hunt alternatives', '/product-hunt-alternatives'], ['Digivated vs Product Hunt', '/digivated-vs-product-hunt'],
    ['Digivated vs Uneed', '/digivated-vs-uneed'], ['Digivated vs Fazier', '/digivated-vs-fazier'],
    ['Digivated vs Peerlist', '/digivated-vs-peerlist'], ['Short launch queues', '/launch-platforms-no-long-queue'],
    ['Launch cost calculator', '/tools/launch-cost'],
  ]],
  ['Developers & AI', [
    ['Developer hub', '/developers'], ['API reference', '/developers/api'], ['Connect via MCP', '/developers/mcp'],
    ['Directories.md', '/directories.md'], ['llms.txt', '/llms.txt'],
  ]],
];

/** The company line at the bottom. Cookie settings is added by the footer itself. */
export const footerCompany = [
  ['About', '/about'], ['Contact', '/contact'], ['FAQ', '/faq'], ['Brand', '/brand'], ['Sponsor', '/sponsor-digivated'],
  ['Privacy', '/privacy'], ['Terms', '/terms'],
];
