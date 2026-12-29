// Ready-made instructions for AI agents, in the Agent Skills format. They are served by the MCP server and under /.well-known/agent-skills.
const skill = (name, title, description, body) => ({ name, title, description, text: `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${title}\n\n${body.trim()}\n` });

/** `sells` is off where nothing may be bought from a chat. See server/mcp/no-payments.mjs. */
const write = sells => [
  skill('launch-on-digivated', 'Launch a product on Digivated',
    `Draft and submit an indie product, app or AI tool to the Digivated leaderboard. Use when someone wants to launch, list or get their first visitors${sells ? ', for free or for $1' : ''}.`, `
You need ${sells ? 'the Digivated MCP server at https://digivated.com/mcp' : 'Digivated’s tools'}, signed in as the maker. Without ${sells ? 'it' : 'a sign-in'}, write the same draft and give them a launch link with each value URL-encoded. It opens the launch form filled in, and they check it and submit it:
\`https://digivated.com/submit?${sells ? '' : 'launch=free&'}url=…&name=…&tagline=…&category=…&description=…\`

1. Read the product’s page with \`read_website\`. Use only what it says. Do not invent features, numbers or customers.
2. Call \`get_launch_options\` for the next free date${sells ? ' and today’s Instant Launch price' : ''}.
3. Draft the listing:
   - Name: the product’s own name, up to 70 characters. It cannot change later.
   - Tagline: what it does and for whom, in one line of up to 130 characters. No slogans.
   - Category: ai, developer-tools, productivity, design, marketing, business or other.
   - Description: two to four short paragraphs. Say the problem, how it works, and what makes it different.
   - Logo: a square image from the site. Ask for one if the page has none.
4. Call \`launch_product\` with \`preview\` set to true, and show the maker ${sells ? 'the listing, the date and the price' : 'the listing and the date'}.
5. Submit only after a clear yes. ${sells ? 'The free plan joins the queue. The instant plan returns a payment link that the maker opens.' : 'It joins the daily queue.'}
6. Finish with two things that help most right away: the badge on their site, worth 30 points and a dofollow link, and their referral link, where each new visitor adds a point.

Never promise traffic, sales or a rank. Never ask for a password${sells ? ' or card number' : ''}.`),
  skill('grow-on-digivated', 'Climb the Digivated leaderboard',
    `Review a product’s results on Digivated and plan how to climb The Floor${sells ? ', free ways first' : ''}. Use for weekly reviews, rank questions, or when a launch has gone quiet.`, `
You need ${sells ? 'the Digivated MCP server at https://digivated.com/mcp' : 'Digivated’s tools'}, signed in as the maker.

1. \`list_my_products\` shows rank, points, clicks and one suggested next step for each product.
2. \`get_my_stats\` compares visits and points with the period before. Look at which source changed.
3. \`plan_climb\` says what a rank takes right now. Ranks move, so call it again before giving a number.
4. Suggest ${sells ? 'free ways first' : 'these'}, in this order when they are missing:
   - The badge on the product’s own site: 30 points and a dofollow link while it stays up.
   - The referral link in places the maker already posts: 1 point for each new visitor, for 30 days, up to 100 a day.
   - Verified reviews of other products: 2 points each for 30 days, up to 5 a day. The maker writes these on the site.
   - Replies in the community, where other makers meet the product.${sells ? '\n5. If they want to move faster, `create_checkout` prepares a payment link. Points cost $0.10 each, from 10 points. Say the price first.' : ''}

Read \`list_my_notifications\` for feedback that needs an answer. Draft replies with the maker, and post them with \`reply_to_thread\` only after they agree.`),
  skill('install-digivated-badge', 'Add the Digivated badge to a website',
    'Add a product’s Digivated badge to its website code and verify it for 30 leaderboard points and a dofollow link. Use in a coding project when someone mentions the Digivated badge, their rank badge, free points or a free dofollow link.', `
1. Get the code with \`get_badge\`${sells ? ' from the MCP server at https://digivated.com/mcp' : ''}. It gives HTML and JSX. Pick \`dark\` when the badge sits on a dark background.
   Without ${sells ? 'the server' : 'the tool'}, the HTML is \`<a href="https://digivated.com/p/SLUG"><img src="https://digivated.com/badge/SLUG.svg?style=rank" alt="Find us on Digivated" height="30"></a>\`.
2. Put it in a visible place that every visitor can reach. The footer works well.
3. Keep the link as it is: no nofollow, no redirect, no hidden styles.
4. It has to be in the page’s first HTML. In React, Vue or Svelte apps, render it on the server or put it in the HTML template, because a badge added later by JavaScript is not found.
5. If the site has a Content Security Policy, allow \`https://digivated.com\` in \`img-src\`.
6. Show the change, let the maker publish it, then call \`verify_badge\`. It adds 30 points and a dofollow link at once. Digivated checks the page daily, and both stay while the badge does.`),
];
export const skills = write(true), plainSkills = write(false);
