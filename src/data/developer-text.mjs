// The words on the developer pages. Their Markdown versions and the documentation AI apps search use the same ones.
import { LIMITS, NO_PAYMENTS, SANDBOX, TEST_KEY } from '../../server/mcp/limits.mjs';
import { LOGIN_URL } from './ai-connect.mjs';

export const homeIntro = 'Read the live leaderboard, search indie products and news, and launch from your own code or AI agent. It’s free, and reading needs no key.';
export const waysIn = count => [
  ['/developers/mcp', 'MCP server', `For AI apps and agents. One address, ${count} tools and a sign-in that is already built.`],
  ['/developers/api', 'Web API', 'For your own code. Plain JSON over HTTPS, with an example for every address.'],
  ['/openapi.json', 'OpenAPI file', 'For your tools. Import it into Postman, or let it write a client in your language.'],
];
export const agentIntro = 'Give your agent Digivated’s tools with a few lines. It works like this with any model.';
export const agentKey = `Everything public works as it is. To act for your own account, make a free key and add the commented line. The key goes in your environment as \`DIGIVATED_KEY\`, not in your code. While you build, use \`${TEST_KEY}\` there and every answer is made up.`;
export const terms = [
  ['It’s free', 'The API and the MCP server cost nothing. You only pay for what you would pay for on the site, such as Instant Launch.'],
  ['Room to work', `${LIMITS.visitor} requests a minute without a key and ${LIMITS.maker} with one. Every answer says how many are left.`],
  ['No request can charge you', 'A launch or a points purchase gives you a payment link. Nothing is paid until a person opens it.'],
  ['A sandbox to build in', `[The sandbox](https://digivated.com/developers/api#sandbox) at \`${SANDBOX.api}\` needs no account. It checks like the real thing, answers with made-up data and saves nothing.`],
];
export const homeQuestions = [
  { id: 'what-can-i-build', question: 'What can I build with it?', answer: 'A bot that posts today’s leaders, a widget with your live rank, a script that launches your next product, or an agent that watches your results and tells you what to do next.' },
  { id: 'need-a-key', question: 'Do I need a key?', answer: 'Not to read what is public: products, the leaderboard, threads, news and daily results. You need a key or a sign-in to launch, edit your products, post, or read your own numbers.' },
  { id: 'test-mode', question: 'Can I test without an account?', answer: `Yes. Use ${SANDBOX.api} or ${SANDBOX.mcp} in place of the normal address, and you need no key. You act as a made-up maker with one live product. Every check and error is the real one, and nothing is saved, posted or charged.` },
  { id: 'mcp-or-api', question: 'Should I use MCP or the API?', answer: 'Use MCP when an AI model decides what to do. Use the API when your own code does. Both do the same things with the same permissions.' },
  { id: 'other-makers', question: 'Can my app act for other makers?', answer: 'Yes. Send them through Digivated’s sign-in, which is OAuth 2.1 with PKCE. Your app can register itself, and each maker chooses what it may do.' },
  { id: 'show-the-data', question: 'Can I show Digivated’s data on my site?', answer: 'Yes. Link each product to its Digivated page, and keep an answer for a minute instead of asking again on every visit.' },
];

export const connectIntro = 'Ask about the leaderboard, launch from a chat and see how your products are doing, in the AI app you already use. It’s free.';
export const control = [
  ['It never pays', 'A launch or a points purchase gives you a payment link. Nothing is charged until you open it and pay.'],
  ['It never votes', 'Upvotes and reviews come from people on Digivated. No app can add one for you.'],
  ['You choose what it can do', 'When you connect, you see what the app asks for and switch off what you don’t want.'],
  ['You can stop it any time', 'Disconnect an app in your dashboard and it loses access at once.'],
];
export const connectQuestions = [
  { id: 'free', question: 'Is it free?', answer: 'Yes. Digivated’s MCP server and API are free to use. You only pay for the things you would pay for on the site, such as Instant Launch.' },
  { id: 'account', question: 'Do I need an account?', answer: 'Not to look things up. Anyone can ask about the leaderboard, products, makers, threads and news. You sign in to launch, edit your products, post or see your own numbers. Some apps ask for the sign-in while they connect, because that is the only moment they offer it.' },
  { id: 'try-it', question: 'Can I try it first?', answer: `Yes. Looking things up works right away. To try launching, editing and reading your own numbers without an account, add ${SANDBOX.mcp} to your app instead, with no sign-in. You act as a made-up maker, and nothing is saved, posted or charged.` },
  { id: 'not-connected', question: 'My AI app can’t connect. Can it still help me launch?', answer: 'Yes. Any AI chat can write your listing and give you a launch link, which opens Digivated’s launch form with everything filled in. You check it and submit it. The launch guide has a prompt for this that you can copy.' },
  { id: 'what-is-mcp', question: 'What is MCP?', answer: 'MCP, the Model Context Protocol, is the standard way for AI apps to use other services. Digivated runs its own MCP server, so there is nothing to install or host.' },
  { id: 'sees', question: 'What can the app see?', answer: 'Everything that is public on Digivated and, once you sign in, your own products, points, visits and notifications. It never gets your email address, your password or your card details.' },
  { id: 'asks-first', question: 'Will it post or launch without asking me?', answer: 'Digivated tells the app to show you a draft and wait for your yes, and most apps also ask before they use a tool that changes something. When you connect, you can leave launching and posting switched off.' },
  { id: 'no-payments', question: 'Is there a version without payment links?', answer: `Yes. Connect ${NO_PAYMENTS} instead. It has the same tools with no prices and no payment links, for teams and app directories that don’t allow buying from a chat.` },
  { id: 'no-sign-in', question: 'It connected, but I can’t sign in. What now?', answer: `Remove Digivated from the app and add it again with ${LOGIN_URL}. That address asks for the sign-in straight away. If your app has no sign-in at all, make a personal key in your dashboard and send it as a Bearer token.` },
  { id: 'disconnect', question: 'How do I disconnect an app?', answer: 'Open your dashboard and choose Disconnect next to the app. It loses access to your account at once.' },
];
