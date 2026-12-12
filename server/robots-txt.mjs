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
];

export function renderRobotsTxt() {
  const rules = ['Allow: /', ...robotDisallows.map(path => `Disallow: ${path}`)].join('\n');
  const groups = crawlerAgents.map(agent => `User-agent: ${agent}\n${rules}`).join('\n\n');
  return [
    '# Public pages are open to search engines and AI answer engines.',
    '# Copilot and Bing use Bingbot. Gemini and Google use Googlebot. Google-Extended covers Gemini apps that honor it.',
    '# Account, admin, checkout, and API routes stay disallowed.',
    '',
    groups,
    '',
    'Sitemap: https://digivated.com/sitemap.xml',
    '',
  ].join('\n');
}
