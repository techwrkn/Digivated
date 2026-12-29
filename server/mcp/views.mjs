// The cards an AI app can show with an answer (MCP Apps). Each is one small page with no outside code: it only draws what the tool returned.
import { readFileSync } from 'node:fs';

const file = name => readFileSync(new URL('./view/' + name, import.meta.url), 'utf8');
const NAMES = { products: 'Products on Digivated', product: 'A product on Digivated', leaderboard: 'The Digivated leaderboard', climb: 'What a rank takes', 'my-products': 'Your products', stats: 'How your product is doing', launch: 'Your launch', checkout: 'Your order' };

export const VIEW_TYPE = 'text/html;profile=mcp-app';
// Chats keep a card by its address. Raise the number when a change would not work with an older answer.
export const viewAddress = name => `ui://digivated/v1/${name}.html`;
/** Pictures come from the store the site keeps logos in. Nothing else is loaded, and nothing is sent anywhere. */
export const VIEW_CSP = { connectDomains: [], resourceDomains: ['https://cglkjclolglwizwepvmy.supabase.co', 'https://digivated.com'] };

let parts;
const page = (name, title) => {
  // draw.js and card.js are ordinary modules, so the site can draw the same cards. Here they become one script.
  parts ??= { css: file('card.css'), js: [file('draw.js'), file('card.js')].join('\n').replace(/^import .*\n/gm, '').replace(/^export /gm, '') };
  return `<!doctype html>
<html lang="en" data-view="${name}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${title}</title>
<style>${parts.css}</style>
</head>
<body>
<main id="app" aria-live="polite"><div class="wait" role="status" aria-label="Loading"><i></i><i></i><i></i><i></i></div></main>
<script>(() => {
${parts.js}})();</script>
</body>
</html>
`;
};
export const views = Object.fromEntries(Object.entries(NAMES).map(([name, title]) => [name, { title, html: () => page(name, title) }]));
