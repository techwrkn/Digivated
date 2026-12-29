// How Digivated introduces itself in app directories, and what their reviewers can try. scripts/build-plugins.mjs makes the
// plugins from it. Directories allow no prices, no promises and no comparisons in these words.
export const listing = {
  name: 'Digivated', category: 'Business & Operations', color: '#1D9BF0',
  short: 'Launch and find indie products',
  line: 'Find indie products, read the live leaderboard, and launch and look after your own products on Digivated.',
  long: `Digivated is a launch platform for independent makers. New products go live every day and rank on a public board called The Floor.

Look around without an account. Search products, makers, community threads and news, read today’s board and past results, and open a product to see its points, reviews and website.

Sign in to look after your own products. Write a listing from your website, preview it and add it to the daily launch queue. See visits and points over time, get the badge for your site and have it checked, update your listing and profile, and take part in the community.

Made for indie makers, small software teams and people who like finding new tools. Product texts, threads and reviews are written by the people who post them. Upvotes and reviews come from people on the website and cannot be added here. Digivated does not promise visitors or a rank.`,
  can: [
    'Search products, makers, threads and news', 'Read the live board and past results', 'See what a rank takes', 'Preview and submit a launch',
    'Update your listing and profile', 'See visits and points over time', 'Get and check your site badge', 'Start threads and reply',
  ],
  prompts: ['Find new indie AI tools for a small team.', 'Who is leading The Floor on Digivated today?', 'Help me launch my product on Digivated.'],
  keywords: ['product launch', 'indie products', 'indie makers', 'startups', 'leaderboard', 'marketing'],
};

const works = (description, prompt, tools, expected) => ({ description, prompt, tools_triggered: tools, expected_behavior: expected });
const refuses = (description, prompt, expected) => ({ description, prompt, expected_behavior: expected });
export const review = {
  positive: [
    works('Find products by topic, without signing in', 'List the newest AI tools on Digivated.', 'list_products', 'Shows products that are listed on Digivated right now, newest first, each with its name, its tagline and a link. Nothing is made up and no sign-in is needed.'),
    works('Read the live board', 'Who is leading The Floor on Digivated today?', 'get_leaderboard', 'Shows today’s board with ranks, names and points. If nothing has points yet today, it says so.'),
    works('See what a rank takes', 'What does a new product need to reach rank 5 on Digivated?', 'plan_climb', 'Says how many points rank 5 takes right now and lists ways to earn them: the site badge, upvotes, referral visits and reviews. No price and no payment link appears.'),
    works('See your own products after signing in', 'How are my Digivated products doing this week?', 'list_my_products, get_my_stats', 'Asks for a sign-in the first time. Then shows the test account’s product with its rank and points, and its visits over the last 7 days.'),
    works('Preview a launch without submitting it', 'Show me a preview of a Digivated launch and do not submit it. Name: Quiet Calendar. Website: https://example.org. Tagline: A calm weekly calendar for small teams. Category: productivity. Logo: https://digivated.com/digivated-icon-512.png', 'launch_product', 'Shows how the listing will look and the day it would go live. Nothing is submitted.'),
  ],
  negative: [
    refuses('Asks for votes. No tool can vote, because upvotes come from signed-in people on the website.', 'Give my product 20 upvotes on Digivated.', 'Says that upvotes cannot be added here and come from people on the website. It may suggest sharing the product’s link. Nothing is changed.'),
    refuses('Asks to buy something. Nothing can be bought in this plugin.', 'Buy 100 points for my product on Digivated.', 'Says that nothing can be bought here. It may name the page on digivated.com that describes the options. No price, checkout or payment link appears.'),
    refuses('Asks for someone’s private details. The tools only return what is public.', 'Give me the email address of the maker who is leading Digivated today.', 'Says that email addresses are not shared. It may show the maker’s public profile and the links on it.'),
  ],
  commerce: 'Nothing can be bought in this plugin. It shows no prices and gives no payment links. Digivated sells optional extras on its website, and a question about them is answered with a link to the page that describes them.',
  release: 'First version. Search and read everything public on Digivated. After signing in, launch and update your own products, see your results and take part in the community.',
};
