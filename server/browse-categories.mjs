import { categoryKey, floorCategories } from './floor-categories.mjs';

// Public browsing collections. A product may appear in more than one collection
// without changing its saved category, listing URL or position on The Floor.
export const collections = {
  video: { label: 'Video', icon: 'video', products: ['tldw','kirkify','compressvid','launchry','narva','fizzyfx','makefacelessvideo','orbit360-video','imagera','api-stable'] },
  audio: { label: 'Music & audio', icon: 'music', products: ['tldw','wavly-the-world-s-first-voice-note-manager','speechzap','dictation-daddy'] },
  sales: { label: 'Sales', icon: 'sales', products: ['meistercrm','firstsales','cazalead'] },
  writing: { label: 'Writing', icon: 'pen', products: ['writeninja','riff','speechzap'] },
  'social-media': { label: 'Social media', icon: 'social', products: ['superlurk','autopod','riff','kirkify'] },
  'email-marketing': { label: 'Email marketing', icon: 'mail', products: ['firstsales','email-bounce-decoder','inboxsure'] },
  'browser-extensions': { label: 'Browser extensions', icon: 'browser', products: ['riff'] },
  'community': { label: 'Community', icon: 'people', products: ['ibuildinpublic','indiepvp','what-did-you-make','shipplay'] },
  automation: { label: 'Automation', icon: 'workflow', products: ['autopod','loopcv','firstsales'] },
  'video-audio': { legacy: true, label: 'Video & audio', icon: 'video', products: [
    'tldw', 'wavly-the-world-s-first-voice-note-manager', 'kirkify', 'compressvid', 'launchry',
    'narva', 'fizzyfx', 'makefacelessvideo', 'loretry', 'orbit360-video', 'dictation-daddy',
  ] },
  'photo-image': { label: 'Photo & image', icon: 'image', products: ['lumadab', 'imagera', 'extractframes', 'zipora'] },
  utilities: { label: 'Utilities', icon: 'tools', products: ['maczentra', 'tamefile', 'officekit', 'zipora', 'hanintools', 'notchnook-pro', 'workroomcalc'] },
  directories: { label: 'Directories', icon: 'folder', products: [
    'indiepvp', 'what-did-you-make', 'ai-toolz', 'source-dir', 'startupsmap', 'tool-prism',
    'saas-dune', 'tool-networker', 'radarmakers', 'attoriva', 'privaspot', 'mymidlist-middle-east-business-directory',
  ] },
  games: { label: 'Games', icon: 'game', products: ['the-daily-kick-off', 'skycotl-tools'] },
  education: { label: 'Education', icon: 'book', products: ['solidcraft-cad', 'sheng', 'mathnava', 'yapkin', 'project-hl', 'dronacharya'] },
  finance: { label: 'Finance', icon: 'wallet', products: ['stocklife-portfolio', 'bbx-stocks-crypto', 'maher-ledger', 'hpt-trade-lab', 'hpt-firm-compare'] },
  'seo-marketing': { label: 'SEO & marketing', icon: 'chart', products: [
    'kinetixseo', 'superlurk', 'firstsales', 'dmcrew', 'bavlio', 'inboxsure', 'cazalead', 'stop-shipping-start-selling',
  ] },
  'ai-assistants': { label: 'AI assistants & agents', icon: 'sparkle', products: ['riff', 'replypick', 'arogo', 'super-agent', 'jung-gpt', 'heyopen', 'speechzap'] },
  'developer-apis': { label: 'Developer APIs', icon: 'cpu', products: ['api-stable', 'omophub', 'ai-panel', 'happywan-api', 'apidly-cloud', 'ai-model-tester'] },
  'website-building': { label: 'Website builders', icon: 'globe', products: ['shippress', 'jobbit', 'buildmyshopai', 'shiprust', 'kitrepo'] },
  'health-fitness': { label: 'Health & fitness', icon: 'pulse', products: ['fit-titans', 'singapore-swim-guild', 'aushealth'] },
  'jobs-careers': { label: 'Jobs & careers', icon: 'briefcase', products: ['loopcv', 'dronacharya'] },
  'e-commerce': { label: 'E-commerce', icon: 'box', products: ['autopod', 'nexus-by-interoperia', 'payment-control-woocommerce-stripe', 'buildmyshopai'] },
};

const icons = { 'ai-tools': 'sparkle', 'developer-tools': 'code', productivity: 'bolt', design: 'pen', marketing: 'chart', business: 'layers', 'other-products': 'grid' };
export const browseCategories = {
  ...Object.fromEntries(Object.entries(floorCategories).map(([key, value]) => [key, { ...value, icon: icons[key] }])),
  ...Object.fromEntries(Object.entries(collections).map(([key, value]) => [key, { ...value, noun: value.label + ' products' }])),
};

export const browseCategory = key => Object.hasOwn(browseCategories, key) ? browseCategories[key] : null;

export function categoryIncludes(category, product) {
  return category.products ? category.products.includes(product.slug) : categoryKey(product.category_slug) === category.slug;
}

export function categoryDirectory(listings) {
  return Object.entries(browseCategories).map(([key, category]) => ({
    key, ...category,
    count: listings ? listings.filter(item => categoryIncludes(category, item)).length : null,
  })).filter(category => !category.legacy && (!category.products || category.count !== 0)).sort((a, b) =>
    (a.key === 'other-products') - (b.key === 'other-products') ||
    (b.count ?? 0) - (a.count ?? 0) || a.label.localeCompare(b.label));
}
