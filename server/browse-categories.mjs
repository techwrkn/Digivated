import { categoryKey, floorCategories } from './floor-categories.mjs';

// Public browsing collections. A product may appear in more than one collection
// without changing its saved category, listing URL or position on The Floor.
export const collections = {
  video: { label: 'Video', icon: 'video', products: ['tldw','kirkify','compressvid','launchry','narva','fizzyfx','makefacelessvideo','orbit360-video','imagera','api-stable', 'loretry', 'happywan-api', 'extractframes'] },
  audio: { label: 'Music & audio', icon: 'music', products: ['tldw','wavly-the-world-s-first-voice-note-manager','speechzap','dictation-daddy', 'lo-rain', 'livetranslate', 'happywan-api'] },
  sales: { label: 'Sales', icon: 'sales', products: ['meistercrm','firstsales','cazalead', 'nynch', 'toolspad', 'stop-shipping-start-selling', 'agrobank-trade', 'bavlio'] },
  writing: { label: 'Writing', icon: 'pen', products: ['writeninja','riff','speechzap'] },
  'social-media': { label: 'Social media', icon: 'social', products: ['superlurk','autopod','riff','kirkify', 'dmcrew', 'bavlio'] },
  'email-marketing': { label: 'Email marketing', icon: 'mail', products: ['firstsales','email-bounce-decoder','inboxsure'] },
  'browser-extensions': { label: 'Browser extensions', icon: 'browser', products: ['riff'] },
  'community': { label: 'Community', icon: 'people', products: ['ibuildinpublic','indiepvp','what-did-you-make'] },
  automation: { label: 'Automation', icon: 'workflow', products: ['autopod','loopcv','firstsales', 'dmcrew', 'jobbit', 'nynch', 'arogo', 'makefacelessvideo'] },
  boilerplates: { label: 'Boilerplates', icon: 'layers', products: ['kitrepo', 'shiprust'] },
  collaboration: { label: 'Collaboration', icon: 'people', products: ['shipplay', 'novastart-the-infinite-canvas-os', 'toolspad'] },
  '3d-cad': { label: '3D & CAD', icon: 'box', products: ['solidcraft-cad', 'fabrapid-3d', 'plumbdraft', 'fourworld-js', 'shapepeek'] },
  analytics: { label: 'Analytics', icon: 'chart', products: ['kinetixseo', 'netverus', 'noro', 'stocklife-portfolio', 'superlurk'] },
  'video-audio': { legacy: true, label: 'Video & audio', icon: 'video', products: [
    'tldw', 'wavly-the-world-s-first-voice-note-manager', 'kirkify', 'compressvid', 'launchry',
    'narva', 'fizzyfx', 'makefacelessvideo', 'loretry', 'orbit360-video', 'dictation-daddy',
  ] },
  'photo-image': { label: 'Photo & image', icon: 'image', products: ['lumadab', 'imagera', 'extractframes', 'zipora', 'fizzyfx', 'api-stable', 'orbit360-video', 'kirkify'] },
  utilities: { label: 'Utilities', icon: 'tools', products: ['maczentra', 'tamefile', 'officekit', 'zipora', 'hanintools', 'notchnook-pro', 'workroomcalc', 'reclaim', 'fabrapid-3d', 'ev-battery-for-home-calculator', 'email-bounce-decoder', 'compressvid', 'extractframes', 'skycotl-tools'] },
  directories: { label: 'Directories', icon: 'folder', products: [
    'indiepvp', 'what-did-you-make', 'ai-toolz', 'source-dir', 'startupsmap', 'tool-prism',
    'saas-dune', 'tool-networker', 'radarmakers', 'attoriva', 'privaspot', 'mymidlist-middle-east-business-directory', 'present-of-ai', 'solarxlist', 'barndopedia', 'buyorfry', 'sky-boardroom', 'hpt-firm-compare'] },
  games: { label: 'Games', icon: 'game', products: ['the-daily-kick-off', 'fourworld-js', 'duodoodle-retro-drawing'] },
  education: { label: 'Education', icon: 'book', products: ['solidcraft-cad', 'sheng', 'mathnava', 'yapkin', 'project-hl', 'dronacharya', 'loretry'] },
  finance: { label: 'Finance', icon: 'wallet', products: ['stocklife-portfolio', 'bbx-stocks-crypto', 'maher-ledger', 'hpt-trade-lab', 'hpt-firm-compare', 'pack-to-reality'] },
  'seo-marketing': { label: 'SEO & marketing', icon: 'chart', products: [
    'kinetixseo', 'superlurk', 'firstsales', 'dmcrew', 'bavlio', 'inboxsure', 'cazalead', 'stop-shipping-start-selling',
  ] },
  'ai-assistants': { label: 'AI assistants & agents', icon: 'sparkle', products: ['riff', 'replypick', 'arogo', 'super-agent', 'jung-gpt', 'heyopen', 'speechzap', 'marsdataai', 'novastart-the-infinite-canvas-os', 'jobbit'] },
  'developer-apis': { label: 'Developer APIs', icon: 'cpu', products: ['api-stable', 'omophub', 'ai-panel', 'happywan-api', 'apidly-cloud', 'ai-model-tester'] },
  'website-building': { label: 'Website builders', icon: 'globe', products: ['shippress', 'jobbit', 'buildmyshopai'] },
  'health-fitness': { label: 'Health & fitness', icon: 'pulse', products: ['fit-titans', 'singapore-swim-guild', 'aushealth', 'knotwise'] },
  'jobs-careers': { label: 'Jobs & careers', icon: 'briefcase', products: ['loopcv', 'dronacharya', 'present-of-ai'] },
  'e-commerce': { label: 'E-commerce', icon: 'box', products: ['autopod', 'nexus-by-interoperia', 'payment-control-woocommerce-stripe', 'buildmyshopai'] },
};

const icons = { 'ai-tools': 'sparkle', 'developer-tools': 'code', productivity: 'bolt', design: 'pen', marketing: 'chart', business: 'layers', 'other-products': 'grid' };
export const browseCategories = {
  ...Object.fromEntries(Object.entries(floorCategories).map(([key, value]) => [key, { ...value, icon: icons[key] }])),
  ...Object.fromEntries(Object.entries(collections).map(([key, value]) => [key, { ...value, noun: value.label + ' products' }])),
};

export const browseCategory = key => Object.hasOwn(browseCategories, key) ? browseCategories[key] : null;

export function categoryIncludes(category, product) {
  if (category.products) return category.products.includes(product.slug);
  return broadBrowseCategory(product) === category.slug;
}

export function categoryDirectory(listings) {
  return Object.entries(browseCategories).map(([key, category]) => ({
    key, ...category,
    count: listings ? listings.filter(item => categoryIncludes(category, item)).length : null,
  })).filter(category => !category.legacy && (!category.products || category.count !== 0)).sort((a, b) =>
    (a.key === 'other-products') - (b.key === 'other-products') ||
    (b.count ?? 0) - (a.count ?? 0) || a.label.localeCompare(b.label));
}

// Preferred discovery labels for listings with a clearer category than their submission label.
const preferredCategories = {
  'pack-to-reality': 'finance', autopod: 'e-commerce', maczentra: 'utilities',
  indiepvp: 'directories', slowth: 'productivity', tldw: 'video', shippress: 'website-building',
  superlurk: 'social-media', 'what-did-you-make': 'directories', tamefile: 'utilities',
  'solidcraft-cad': 'education', officekit: 'utilities', 'the-daily-kick-off': 'games',
  zipora: 'utilities', 'wavly-the-world-s-first-voice-note-manager': 'audio',
  sheng: 'education', kitrepo: 'boilerplates', 'ai-eve-a-com-ev': 'design',
  kinetixseo: 'seo-marketing', 'stop-shipping-start-selling': 'sales',
  writeninja: 'writing', 'email-bounce-decoder': 'utilities', meistercrm: 'sales',
  'stocklife-portfolio': 'finance', lumadab: 'photo-image', kirkify: 'video',
  riff: 'browser-extensions', firstsales: 'email-marketing', 'ai-toolz': 'directories',
  mathnava: 'education', noro: 'analytics', cazalead: 'sales', 'present-of-ai': 'directories',
  yapkin: 'education', livetranslate: 'audio', 'fabrapid-3d': '3d-cad',
  compressvid: 'video', launchry: 'video', speechzap: 'audio', 'jung-gpt': 'ai-assistants',
  'bbx-stocks-crypto': 'finance', ibuildinpublic: 'community', narva: 'video',
  shapepeek: '3d-cad', imagera: 'photo-image', 'source-dir': 'directories',
  startupsmap: 'directories', 'singapore-swim-guild': 'health-fitness',
  omophub: 'developer-apis', loopcv: 'jobs-careers', fizzyfx: 'video',
  'api-stable': 'developer-apis', shipplay: 'collaboration', dronacharya: 'jobs-careers',
  makefacelessvideo: 'video', nynch: 'sales', 'duodoodle-retro-drawing': 'games',
  buildmyshopai: 'website-building', 'ai-panel': 'developer-apis',
  inboxsure: 'email-marketing', extractframes: 'video', 'project-hl': 'education',
  'tool-prism': 'directories', 'saas-dune': 'directories', 'tool-networker': 'directories',
  'happywan-api': 'developer-apis', 'maher-ledger': 'finance', 'fit-titans': 'health-fitness',
  loretry: 'video', 'dictation-daddy': 'audio', attoriva: 'directories', jobbit: 'website-building',
  'ai-model-tester': 'developer-apis', solarxlist: 'directories', shiprust: 'boilerplates',
  aushealth: 'health-fitness', barndopedia: 'directories', 'skycotl-tools': 'utilities',
  radarmakers: 'directories', buyorfry: 'directories', 'nexus-by-interoperia': 'e-commerce',
  'sky-boardroom': 'directories', 'hpt-trade-lab': 'finance', dmcrew: 'social-media',
  plumbdraft: '3d-cad', 'orbit360-video': 'video', workroomcalc: 'utilities', hanintools: 'utilities',
  'payment-control-woocommerce-stripe': 'e-commerce', 'apidly-cloud': 'developer-apis',
  'hpt-firm-compare': 'finance', bavlio: 'sales', 'notchnook-pro': 'utilities', 'lo-rain': 'audio',
  heyopen: 'ai-assistants', 'ev-battery-for-home-calculator': 'utilities',
  'mymidlist-middle-east-business-directory': 'directories', privaspot: 'directories',
};

// Replace misleading broad buckets for audited listings. Makers' saved categories
// still drive their existing submissions and leaderboard settings.
const correctedBroadCategories = {
  'ai-eve-a-com-ev': 'design',
  'stocklife-portfolio': 'business',
  'ai-toolz': 'other',
  'tool-prism': 'other',
  'present-of-ai': 'other',
  shapepeek: 'design',
  slowth: 'productivity',
  'email-bounce-decoder': 'productivity',
  radarmakers: 'other',
  'saas-dune': 'other',
  'duodoodle-retro-drawing': 'design',
  'maher-ledger': 'business',
};

export function broadBrowseCategory(product) {
  const saved = categoryKey(product.category_slug);
  const corrected = Object.hasOwn(correctedBroadCategories, product.slug)
    ? correctedBroadCategories[product.slug] : saved;
  // A specific collection supersedes the generic catch-all.
  if (corrected === 'other' && Object.hasOwn(preferredCategories, product.slug)) return null;
  return corrected;
}

export function primaryBrowseCategory(product) {
  const preferred = Object.hasOwn(preferredCategories, product.slug) && preferredCategories[product.slug];
  if (preferred) return { key: preferred, ...browseCategories[preferred] };
  const stored = broadBrowseCategory(product) ?? 'other';
  const [key, category] = Object.entries(floorCategories).find(([, item]) => item.slug === stored);
  return { key, ...category };
}
