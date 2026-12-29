// What an AI app can be allowed to do with a maker's account. The sign-in page, the dashboard and the server all use these words.
export const SCOPES = {
  'account:read': { label: 'See your products and results', detail: 'Rank, points, visits, notifications and your public profile. Always included.', can: 'see your products and results' },
  'products:write': { label: 'Launch and edit your products', detail: 'Submit a product, change its text or logo, check the badge and prepare payment links. It can never pay for you.', plain: 'Submit a product, change its text or logo, and check the badge.', can: 'launch and edit them' },
  'community:write': { label: 'Post in the community as you', detail: 'Start threads, reply, and change the text on your profile.', can: 'post as you' },
};

const HOSTS = {
  'claude.ai': 'claude', 'claude.com': 'claude', 'chatgpt.com': 'chatgpt', 'openai.com': 'chatgpt', 'cursor.com': 'cursor', cursor: 'cursor',
  'vscode.dev': 'vscode', vscode: 'vscode', 'vscode-insiders': 'vscode', 'gemini.google.com': 'gemini', 'windsurf.com': 'windsurf', windsurf: 'windsurf',
};
/** The logo for the place an app's own details or its answer come from. A name alone proves nothing, so it never picks a logo. */
export const markFor = place => HOSTS[String(place || '').replace(/^www\./, '')] || '';
