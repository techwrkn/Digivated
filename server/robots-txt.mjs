// One rule set for every crawler. A named bot does not inherit User-agent: *,
// so AI crawlers repeat the same private-route blocks instead of getting allow-all.
export const crawlerAgents = [
  '*',
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-User',
  'Claude-SearchBot',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Googlebot',
  'Bingbot',
  'Applebot',
  'Applebot-Extended',
];

export const robotDisallows = [
  '/admin',
  '/api/',
  '/dashboard',
  '/login',
  '/account',
  '/inbox',
  '/notifications',
  '/saved',
  '/emails',
  '/email-preferences',
  '/checkout',
  '/connect-x.html',
  '/research.html',
  '/community/',
  '/video-player',
  '/launch-template',
  '/carousels',
  '/rankings',
  '/threads/new',
];

// The public API and its sandbox are the parts of /api/ that are there to be read by programs. The longer rule wins.
export const robotAllows = ['/', '/api/v1/', '/api/sandbox/'];

export function renderRobotsTxt() {
  const rules = [...robotAllows.map(path => `Allow: ${path}`), ...robotDisallows.map(path => `Disallow: ${path}`)].join('\n');
  const groups = crawlerAgents.map(agent => `User-agent: ${agent}\n${rules}`).join('\n\n');
  return [
    '# Public pages are open to search engines and AI answer engines.',
    '# Copilot and Bing use Bingbot. Gemini and Google use Googlebot. Google-Extended covers Gemini apps that honor it.',
    '# Account, admin and checkout pages and the site’s own internal addresses stay disallowed. The public API at /api/v1 is open, and so is its sandbox at /api/sandbox/v1.',
    '# AI apps can also connect at https://digivated.com/mcp. How: https://digivated.com/developers/mcp',
    '',
    groups,
    '',
    'Sitemap: https://digivated.com/sitemap.xml',
    '# Structured data feeds, and everything an agent can connect to.',
    'Schemamap: https://digivated.com/schemamap.xml',
    'Agentmap: https://digivated.com/.well-known/ai-catalog.json',
    '',
  ].join('\n');
}
