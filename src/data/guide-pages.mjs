// Launch guide data shared by the guide pages, their FAQ schema and tests.
// Prices and free waits for other platforms were checked in December 2026.
// Recheck them before changing the checked date on the comparison page.
export const guideChecked = 'December 2026';

export const launchPlatforms = [
  { name: 'Digivated', url: 'https://digivated.com/submit', free: 'Free daily queue for up to 3 projects, up to 5 launches a day, live 30 days', paid: 'Instant Launch $1 once, 10 permanent points and a dofollow link', best: 'Indie apps, AI tools and side projects that want a public leaderboard', catch: 'Smaller audience than Product Hunt' },
  { name: 'Product Hunt', url: 'https://www.producthunt.com', free: 'Free launch day', paid: 'No paid launch needed for the main board', best: 'Biggest launch day and press attention', catch: 'Competitive day, needs preparation' },
  { name: 'Peerlist Launchpad', url: 'https://peerlist.io/launchpad', free: 'Weekly launch with a verified profile', paid: 'No fee listed in comparisons checked', best: 'Developers, designers and SaaS makers', catch: 'Profile must be verified' },
  { name: 'Indie Hackers', url: 'https://www.indiehackers.com', free: 'Free product page and community posts', paid: 'No launch fee listed', best: 'Founder stories, feedback and building in public', catch: 'Community rewards useful posts, not pure promotion' },
  { name: 'Show HN', url: 'https://news.ycombinator.com/show', free: 'Free post for technical products people can try', paid: 'None', best: 'Developer tools and open source', catch: 'Needs account history and a working demo' },
  { name: 'Uneed', url: 'https://www.uneed.best', free: 'Free queue', paid: 'From $19.99 in December 2026 comparisons', best: 'Daily launch board for software and AI tools', catch: 'Free date can be many months out and votes matter' },
  { name: 'Fazier', url: 'https://fazier.com', free: 'Free review with a link back', paid: 'From $29 in December 2026 comparisons', best: 'Software and AI tools', catch: 'Badge or link back expected for the free route' },
  { name: 'Smol Launch', url: 'https://smollaunch.com', free: 'Free weekly queue', paid: 'From $19 in December 2026 comparisons', best: 'Small and solo products', catch: 'Badge and long free wait' },
  { name: 'TinyLaunch', url: 'https://www.tinylaunch.com', free: 'Free queue', paid: 'Premium from $39 in December 2026 comparisons', best: 'Small products that want a weekly board', catch: 'Manual review and wait' },
  { name: 'PeerPush', url: 'https://peerpush.net', free: 'Free queue', paid: 'Launch now from $45 in December 2026 comparisons', best: 'Makers who can wait or earn points', catch: 'Free wait measured in months' },
  { name: 'Open-Launch', url: 'https://open-launch.com', free: 'Free queue', paid: 'From $12 in December 2026 comparisons', best: 'Simple launch listing', catch: 'Free queue can run into the next year' },
  { name: 'DevHunt', url: 'https://devhunt.org', free: 'Free listing for developer tools', paid: 'Launch week from $49 in December 2026 comparisons', best: 'Developer tools only', catch: 'Not for general consumer apps' },
  { name: 'BetaList', url: 'https://betalist.com', free: 'No free route in comparisons checked', paid: 'From $39 in December 2026 comparisons', best: 'Prelaunch waitlists and early adopters', catch: 'Paid and selective' },
  { name: 'SaaSHub', url: 'https://www.saashub.com', free: 'Free listing with manual review', paid: 'Featured options paid', best: 'SaaS that replaces a known tool', catch: 'Evergreen directory, not a launch day' },
  { name: 'AlternativeTo', url: 'https://alternativeto.net', free: 'Free listing with review queue', paid: 'Priority review from $5 in December 2026 comparisons', best: 'Apps people compare with known alternatives', catch: 'Slow review, best after launch' },
];

export const alternativesFaq = [
  { id: 'where-free', question: 'Where can I launch a startup, side project or AI tool for free?', answer: 'You can launch free on Digivated through the daily queue, on Product Hunt on launch day, on Peerlist Launchpad with a verified profile, and through Indie Hackers or Show HN if your product fits those communities. Uneed, Fazier, Smol Launch and TinyLaunch also have free routes, usually with a longer wait or a badge.' },
  { id: 'best-alternative', question: 'What is the best Product Hunt alternative for indie makers?', answer: 'For a fast free launch with a public leaderboard, Digivated is built for indie makers. For community feedback, Indie Hackers and Peerlist are strong. For developer tools, Show HN and DevHunt fit better. For the biggest single day, Product Hunt still leads.' },
  { id: 'queue-times', question: 'How long do free launch queues take?', answer: 'It changes every month. In December 2026 comparisons, some free queues were measured in months, while Peerlist ran weekly and Digivated released up to five free launches a day. Always check the date offered to your own account before planning around it.' },
  { id: 'seo', question: 'Do launch sites help SEO?', answer: 'A launch listing can send referral traffic and, on some platforms, a followed link. Digivated Instant Launch includes a dofollow link. No launch site can guarantee search rankings, traffic or sales. The lasting value is feedback, early users, reviews and a public page that describes your product clearly.' },
  { id: 'same-day', question: 'Should I launch everywhere on the same day?', answer: 'Usually no. Stagger launches so you can answer comments, fix bugs and learn which message works. Join long free queues early, use fast boards for feedback, then bring the improved product to Product Hunt.' },
];

export const whereToLaunchFaq = [
  { id: 'first-place', question: 'Where should I launch my indie product first?', answer: 'Launch first where you can get specific feedback fast. For most indie apps and AI tools that means a launch board such as Digivated or Peerlist, plus one community where your users already talk. Save Product Hunt for the version that can handle a spike.' },
  { id: 'no-audience', question: 'Where can I launch if I have no audience?', answer: 'Use boards with a built in audience and a free route. Digivated releases up to five free launches a day, Peerlist runs weekly launches, and Indie Hackers lets you post a product page and a build story. Join longer free queues early while you use faster boards.' },
  { id: 'ai-tool', question: 'Where should I launch an AI tool?', answer: 'Launch an AI tool where builders try new software, with a live demo and clear pricing. Digivated, Product Hunt, Uneed and Peerlist fit general AI tools. Show HN and DevHunt fit developer facing tools. Add SaaSHub and AlternativeTo after positioning is clear.' },
];

export const versusFaq = [
  { id: 'which-better', question: 'Is Digivated better than Product Hunt?', answer: 'Product Hunt has more reach on launch day. Digivated is faster to start, with a free daily queue and $1 Instant Launch, and its ranking is a transparent points leaderboard. Many makers use Digivated for early feedback and Product Hunt later for the bigger day.' },
  { id: 'both', question: 'Can I launch on Digivated and Product Hunt?', answer: 'Yes. They are separate platforms with separate audiences. A common path is to launch on Digivated first, fix what reviewers find confusing, then launch the improved product on Product Hunt.' },
  { id: 'cost-compare', question: 'How much does Digivated cost compared with Product Hunt?', answer: 'Both have a free route. Digivated also offers Instant Launch for $1, which goes live today with 10 permanent points and a dofollow link. Extra Digivated points cost $0.10 each and are shown in the public score breakdown.' },
];

export const firstUsersFaq = [
  { id: 'first-10', question: 'How do I get my first 10 users?', answer: 'Start with people who already have the problem. Launch on a board such as Digivated, post a useful story in one community, ask five target users for a 15 minute trial, and fix the first thing that confuses them. Ten real conversations beat a big launch with no follow up.' },
  { id: 'no-ads', question: 'How can I get first users without ads?', answer: 'Use launch boards, communities, directories, search pages that answer a real question, partnerships with adjacent tools, and direct outreach to people who described the problem in public. Each channel is slow alone. Together they compound.' },
  { id: 'feedback', question: 'How do I ask for feedback that helps?', answer: 'Ask one specific question, such as what felt confusing in the first minute, and give people a live link they can try without signing up. Thank reviewers, fix the clearest issue, then tell them what changed.' },
];

export const aiToolFaq = [
  { id: 'ai-launch-where', question: 'Where can I launch an AI tool for free?', answer: 'Digivated offers a free daily launch queue for AI tools, and Instant Launch for $1. Product Hunt, Peerlist and Uneed also list AI tools. Developer facing AI tools can also use Show HN and DevHunt if there is a working demo.' },
  { id: 'ai-demo', question: 'What does an AI tool launch page need?', answer: 'A live demo, one clear use case, example output, honest pricing, model or data notes where they affect trust, and a fast first result. Show the output before asking for a signup.' },
  { id: 'ai-pricing', question: 'Should an AI tool launch free or paid?', answer: 'Offer a free way to see the value, then charge for volume, speed, seats or saved work. State limits plainly so launch traffic does not turn into surprise bills for you or your users.' },
];

export const floorFaq = [
  { id: 'floor-what', question: 'How does Digivated The Floor work?', answer: 'The Floor is Digivated public leaderboard for indie products. Products rank by points. Today LIVE ranks points gained today, All-time ranks total points, and ties go to the earlier listing. Points are earned free or bought at $0.10 each, and the score breakdown is public.' },
  { id: 'floor-free', question: 'How does the free Digivated queue work?', answer: 'Up to three projects per maker can join the free daily queue. Up to five free launches go live a day in submission order just after midnight UTC, and a free listing stays on The Floor for 30 days. No badge is required to list free.' },
  { id: 'floor-instant', question: 'What does Instant Launch do on The Floor?', answer: 'Instant Launch costs $1 once for the first three projects. It skips the free queue, goes live today, adds 10 permanent points, includes a dofollow link, and has no 30 day expiry.' },
  { id: 'floor-badge', question: 'How many points is the Digivated badge worth?', answer: 'A verified Digivated site badge is worth 30 points while it stays live on your site. The points are removed after seven failed daily checks in a row. The badge is optional and is not required for a free listing.' },
  { id: 'floor-archive', question: 'What is the Digivated Daily Archive?', answer: 'Each day Today LIVE board is frozen at midnight UTC in the Daily Archive. The archive keeps the final standings for that day, so a launch result stays public after the day ends.' },
];

export const noQueueFaq = [
  { id: 'no-queue-best', question: 'Which launch platforms have no long free queue?', answer: 'Digivated releases up to five free launches a day, Peerlist Launchpad runs weekly with a verified profile, and Show HN is a free post for technical products people can try. Indie Hackers is a free community route. Exact dates change, so check the date offered to your account.' },
  { id: 'no-queue-fastest', question: 'What is the fastest free way to launch an indie product?', answer: 'For a general indie app or AI tool, a capped daily board such as Digivated is usually faster than a months long free queue. For a technical demo, Show HN can be same day. For a founder story, Indie Hackers can be same day. Speed depends on fit and review.' },
  { id: 'no-queue-badge', question: 'Do fast free launch platforms require a badge?', answer: 'Not all of them. Digivated does not require a badge for a free listing, though a verified badge earns 30 points. Some other boards expect a badge or link back for the free route, so read the fine print before you submit.' },
];

export const dataFaq = [
  { id: 'data-counts', question: 'How many products and makers were on Digivated on December 26 2026?', answer: 'The public Digivated directory listed 68 active product pages and 79 maker pages on December 26, 2026. The count is a link count from the public directory, not a private database total.' },
  { id: 'data-category', question: 'What was the largest Digivated product category?', answer: 'AI tools were the largest named category with 18 of 68 products, about 26.5 percent of the directory sample. Other products held 21 listings.' },
  { id: 'data-limits', question: 'What Digivated numbers are not in this data page?', answer: 'Traffic, signups, revenue, outbound clicks, review counts, badge adoption, queue length and free versus paid split were not public in the pages checked, so they are not claimed here.' },
];

export const legitFaq = [
  { id: 'legit-real', question: 'Is Digivated legit?', answer: 'Digivated is a real indie product launch platform with public listings, a public points leaderboard called The Floor, published pricing and a named founder. It does not guarantee traffic, search rankings or sales. Judge it by the public board, the pricing page and the terms before you pay anything.' },
  { id: 'legit-cost', question: 'How much does Digivated cost?', answer: 'Listing free costs nothing for up to three projects per maker. Instant Launch costs $1 once for the first three projects. Extra points cost $0.10 each. Always on Today is $3 a month and sponsor slots are $3 a week, plus $2 a week for a dofollow link.' },
  { id: 'legit-payment', question: 'How does Digivated take payment?', answer: 'Stripe handles checkout and receipts. Prices are in US dollars. Purchases are final except where a refund is required by law, and the terms shown at checkout apply.' },
  { id: 'legit-guarantee', question: 'Does Digivated guarantee traffic or sales?', answer: 'No. Digivated does not guarantee traffic, engagement, search rankings or sales. A listing can earn referral visitors, feedback and reviews, and paid placement buys position on The Floor, not results.' },
  { id: 'legit-contact', question: 'Who runs Digivated and how do I contact them?', answer: 'Digivated was built by Langston McCovery and is independently run. Email techwrk@outlook.com or message @digivatedx on X for support, a mistake in a listing, or a billing question.' },
];
