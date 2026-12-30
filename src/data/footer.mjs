// Keep category filters on /directories and individual guides on /how-to-launch.
/** @type {Array<[string, Array<[string, string]>]>} */
export const footerSections = [
  ['Directories', [
    ['All directories', '/directories'],
    ['Free listings', '/directories/free'],
    ['Dofollow listings', '/directories/dofollow'],
    ['Add a directory', '/directories/submit'],
  ]],
  ['Rankings & links', [
    ['DR leaderboard', '/directories/leaderboard'],
    ['Backlink checker', '/tools/backlink-checker'],
    ['Launch statistics', '/launch-statistics'],
    ['Site badges', '/badges'],
  ]],
  ['Launch', [
    ['Submit a product', '/submit'],
    ['Submission tracker', '/directories/tracker'],
    ['Directory launch guides', '/directories/guides'],
    ['Pricing', '/pricing'],
  ]],
  ['For AI agents', [
    ['Connect via MCP', '/developers/mcp'],
    ['API reference', '/developers/api'],
    ['Directories.md', '/directories.md'],
    ['llms.txt', '/llms.txt'],
  ]],
];
