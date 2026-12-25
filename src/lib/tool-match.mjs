// Finds tools in the site's own directory that fit a sentence such as "send a newsletter".
// The Tools page runs it as you type; the server uses it when no AI key is set.
const WORDS = {
  'design-inspiration': 'inspiration|inspire|moodboard|gallery|landing page|look|redesign',
  'ui-components': 'icons?|fonts?|typeface|components?|ui|ui kit|illustrations?|logo|mockups?|graphics?|design|colou?rs?|palette',
  'ai-chat': 'ask|chat|chatbot|answer|search engine|assistant',
  'ai-writing': 'write|writing|copy|copywriting|grammar|proofread|rewrite|essay',
  'ai-media': 'video|image|images|voice|voiceover|avatar|clips?|subtitles?|captions?|photo|photos|generate',
  'ai-agents': 'agents?|automate|automation|scrape|scraping|bot|workflow|workflows',
  'ai-models': 'model|models|llm|fine-?tune|gpu|inference|machine learning|vector',
  'open-source': 'open source|self-?host(ed)?|free alternative|alternative',
  'marketing-seo': 'marketing|seo|rank|google|ads?|advertise|email|emails|newsletter|leads?|users|customers|audience|social posts?|schedule|promote|growth|backlinks?|keywords?|traffic',
  'customer-support': 'support|crm|help ?desk|tickets?|sales|deals?|contacts?|live chat|customers',
  'analytics': 'analytics|monitor|monitoring|errors?|uptime|track|heatmaps?|visitors|crash|logs?|session recordings?',
  'dev-hosting': 'host|hosting|deploy|database|server|domain|auth|login|backend|storage|cdn|payments?|cloud',
  'dev-tools': 'code|coding|editor|framework|test|testing|debug|website|app|build|javascript|react|no-?code|git',
  'finance': 'stocks?|invest|investing|crypto|trading|budget|portfolio|bank',
  'newsletters': 'news|read|reading|articles?|rss',
  'learning': 'learn|learning|course|courses|study|tutorials?|language|research|papers?',
  'jobs': 'job|jobs|hire|hiring|freelance|freelancer|freelancers|career|remote|work',
  'security-privacy': 'security|password|passwords|vpn|privacy|secure|breach|hacked|2fa',
  'health-fitness': 'health|fitness|workout|sleep|meditate|diet|run|running|calories',
  'travel': 'travel|flights?|hotel|hotels|trip|book a|transport|visa',
  'music-podcasts': 'music|podcast|podcasts|audio|songs?|beats|record',
  'gaming': 'games?|gaming|esports|play|chess',
  'real-estate': 'house|home|apartment|rent|real estate|property|mortgage',
  'legal-hr': 'legal|contract|contracts|hr|payroll|incorporate|company|llc|invoice|invoices|invoicing|taxes|accounting|bills?|sign documents?',
  'writing': 'blog|blogging|publish|book|website|portfolio|write|personal site',
  'social': 'community|social|followers|events?|creators?|tips|donations|membership',
  'ecommerce': 'shop|store|sell|selling|e-?commerce|products?|buy|deals|merch',
  'data': 'spreadsheets?|data|dashboard|dashboards|charts?|sql|reports?',
  'indie-tools': 'launch|validate|notes?|tasks?|todo|calendar|meetings?|productivity|project management|sell my|side project|forms?|survey|waitlist|newsletter|payments?|users|organi[sz]e',
};
const RULES = Object.entries(WORDS).map(([slug, words]) => [slug, new RegExp(`\\b(?:${words})\\b`, 'gi')]);
const SKIP = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'want', 'need', 'find', 'make', 'some', 'tool', 'tools', 'app', 'apps', 'com', 'get', 'use', 'try', 'new', 'can', 'you', 'have', 'into']);

/** The best few links for a sentence, spread over the categories it touches. */
export function matchTools(sentence, groups, limit = 6) {
  const text = String(sentence || '').toLowerCase();
  const words = [...new Set(text.match(/[a-z0-9]{3,}/g) || [])].filter(word => !SKIP.has(word));
  if (!words.length) return [];
  const stems = words.map(word => word.length > 4 ? word.replace(/(ing|ers?|s)$/, '') : word).filter(stem => stem.length > 2);
  const hits = new Map(RULES.map(([slug, rule]) => [slug, new Set(text.match(rule) || []).size]));
  const lists = groups.map(group => {
    const hit = hits.get(group.slug) || 0;
    const links = group.links.map((link, order) => ({ link, order, score: hit * 2 + (stems.some(stem => link.label.includes(stem)) ? 3 : 0) }))
      .filter(item => item.score).sort((a, b) => b.score - a.score || a.order - b.order);
    return { group, links };
  }).filter(list => list.links.length).sort((a, b) => b.links[0].score - a.links[0].score);
  // The strongest category gives the most, so a clear ask gets a clear answer.
  const picks = [], seen = new Set();
  for (let row = 0; picks.length < limit && row < 40; row++) {
    for (const [at, { group, links }] of lists.slice(0, 3).entries()) {
      for (const item of links.slice(at ? row : row * 2, at ? row + 1 : row * 2 + 2)) {
        if (picks.length === limit || seen.has(item.link.label)) continue;
        seen.add(item.link.label);
        picks.push({ id: item.link.id, name: item.link.label, href: item.link.href, category: group.title, slug: group.slug });
      }
    }
  }
  return picks;
}
