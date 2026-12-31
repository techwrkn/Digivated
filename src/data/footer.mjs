/** Footer destinations use their final URLs.
 * @type {Array<[string, Array<[string, string]>]>} */
export const footerSections = [
  ['Discover', [
    ['Product categories', '/categories'],
    ['Browse products', '/products'],
    ['Daily archive', '/daily'],
    ['Maker community', '/community'],
  ]],
  ['Launch a product', [
    ['Submit your product', '/submit'],
    ['Check the next free slot', '/tools/launch-queue-tracker'],
    ['Launch pricing', '/pricing'],
    ['Get a site badge', '/badges'],
  ]],
  ['Founder resources', [
    ['Where to list your startup', '/directories'],
    ['Compare launch platforms', '/product-hunt-alternatives'],
    ['Launch wait times and data', '/indie-launch-data'],
  ]],
  ['For developers and AI', [
    ['Developer hub', '/developers'],
    ['Connect your AI assistant', '/developers/mcp'],
    ['Site index for AI', '/llms.txt'],
  ]],
];

/** The company line at the bottom. Cookie settings is added by the footer itself. */
export const footerCompany = [
  ['About', '/about'], ['Contact', '/contact'], ['FAQ', '/faq'], ['Brand', '/brand'], ['Sponsor', '/sponsor-digivated'],
  ['Privacy', '/privacy'], ['Terms', '/terms'],
];
