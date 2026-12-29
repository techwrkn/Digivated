// Launch guide data shared by the guide pages, their FAQ schema and tests.
// Prices and free waits for other platforms were checked in December 2026.
// Recheck them before changing the checked date on the comparison page.
export const guideChecked = 'December 2026';

export const launchPlatforms = [
  { name: 'Digivated', url: 'https://digivated.com/submit', source: 'https://digivated.com/pricing', free: 'Up to ten free launches per day, one per maker per day, 30 days live, no badge', paid: '$1 Instant Launch for each of the first three projects', best: 'Indie apps, AI tools and side projects that want a public leaderboard', catch: 'Each additional active or queued project costs $5 with Instant Launch included' },
  { name: 'Product Hunt', url: 'https://www.producthunt.com', free: 'Free launch day', paid: 'No paid launch needed for the main board', best: 'Biggest launch day and press attention', catch: 'Competitive day, needs preparation' },
  { name: 'Peerlist Launchpad', url: 'https://peerlist.io/launchpad', free: 'Weekly launch with a verified profile', paid: 'No fee listed in comparisons checked', best: 'Developers, designers and SaaS makers', catch: 'Profile must be verified' },
  { name: 'Indie Hackers', url: 'https://www.indiehackers.com', free: 'Free product page and community posts', paid: 'No launch fee listed', best: 'Founder stories, feedback and building in public', catch: 'Community rewards useful posts, not pure promotion' },
  { name: 'Show HN', url: 'https://news.ycombinator.com/show', source: 'https://news.ycombinator.com/showhn.html', free: 'Share a working project', paid: 'No paid placement in Show HN', best: 'Developer tools and open source', catch: 'People should be able to try the project, avoid signup barriers' },
  { name: 'Uneed', url: 'https://www.uneed.best', source: 'https://www.uneed.best/pricing', free: 'Free waiting list', paid: '$19.99 Fast-track or $39.99 to choose a date', best: 'Daily launch board for software and AI tools', catch: 'Fast-track assigns a slot in about 14 days' },
  { name: 'Fazier', url: 'https://fazier.com', source: 'https://fazier.com/submit', free: 'Basic review and listing within 30 days', paid: 'Lite shown at $29 for immediate or scheduled publication', best: 'Software and AI tools', catch: 'Free requires a homepage or footer backlink. Homepage featuring is selective' },
  { name: 'Smol Launch', url: 'https://smollaunch.com', source: 'https://smollaunch.com/pricing', free: 'Shared weekly queue', paid: '$19 Premium to choose an open week', best: 'Small and solo products', catch: 'Free requires a badge and votes for five other launches' },
  { name: 'TinyLaunch', url: 'https://www.tinylaunch.com', source: 'https://www.tinylaunch.com/pricing', free: 'Standard launch queue', paid: '$39 Premium to skip the queue', best: 'Small products that want a weekly board', catch: 'Standard backlink limited to top three' },
  { name: 'PeerPush', url: 'https://peerpush.net', source: 'https://peerpush.net/pricing', free: 'Free launch queue', paid: '$45 for immediate publication', best: 'Makers who can wait or earn points', catch: 'Free submissions stay hidden until their slot' },
  { name: 'Open-Launch', url: 'https://open-launch.com', source: 'https://open-launch.com/pricing', free: 'Free slots fully booked at this check', paid: '$12 Premium', best: 'Simple launch listing', catch: 'Check for reopened free slots before planning' },
  { name: 'DevHunt', url: 'https://devhunt.org', source: 'https://devhunt.org/faq', free: 'Permanent tool page with a nofollow link', paid: '$49 to select a launch week', best: 'Developer tools only', catch: 'A free listing does not include a launch week' },
  { name: 'BetaList', url: 'https://betalist.com', source: 'https://betalist.com/faq', free: 'No free submission', paid: 'Paid submission, see current plans', best: 'Prelaunch waitlists and early adopters', catch: 'Submission is subject to selection' },
  { name: 'SaaSHub', url: 'https://www.saashub.com', free: 'Free listing with manual review', paid: 'Featured options paid', best: 'SaaS that replaces a known tool', catch: 'Evergreen directory, not a launch day' },
  { name: 'AlternativeTo', url: 'https://alternativeto.net', free: 'Free listing with review queue', paid: 'Priority review from $5 in December 2026 comparisons', best: 'Apps people compare with known alternatives', catch: 'Slow review, best after launch' },
];

export const alternativesFaq = [
  { id: 'where-free', question: 'Where can I launch a startup, side project or AI tool for free?', answer: 'You can launch free on Digivated through the daily queue, on Product Hunt on launch day, on Peerlist Launchpad with a verified profile, and through Indie Hackers or Show HN if your product fits those communities. Uneed, Fazier, Smol Launch and TinyLaunch also have free routes, usually with a longer wait or a badge.' },
  { id: 'best-alternative', question: 'What is the best Product Hunt alternative for indie makers?', answer: 'Choose Digivated for a public points leaderboard with a free queue and a $1 same-day option. Choose Peerlist Launchpad for a weekly launch with a verified profile, or Show HN for a technical demo that visitors can try immediately.' },
  { id: 'queue-times', question: 'How long do free launch queues take?', answer: 'The release schedule and the wait are different. Digivated releases up to ten free launches daily, one per maker per day. On December 26, 2026, its next available date was January 2, 2027. Check the current slot before planning a launch.' },
  { id: 'seo', question: 'Do launch sites help SEO?', answer: 'A launch listing can send referral traffic and, on some platforms, a followed link. Digivated gives a dofollow link with Instant Launch, or free with a verified site badge. No launch site can guarantee search rankings, traffic or sales. The lasting value is feedback, early users, reviews and a public page that describes your product clearly.' },
  { id: 'same-day', question: 'Should I launch everywhere on the same day?', answer: 'Usually no. Stagger launches so you can answer comments, fix bugs and learn which message works. Join long free queues early, use fast boards for feedback, then bring the improved product to Product Hunt.' },
];

export const whereToLaunchFaq = [
  { id: 'first-place', question: 'Where should I launch my indie product first?', answer: 'Launch first where you can get specific feedback fast. For most indie apps and AI tools that means a launch board such as Digivated or Peerlist, plus one community where your users already talk. Save Product Hunt for the version that can handle a spike.' },
  { id: 'no-audience', question: 'Where can I launch if I have no audience?', answer: 'Start with one group whose members already do the task your product helps with. Share a working example where community rules allow it. For a public listing without a follower requirement, Digivated offers a free queue. Visibility and feedback vary.' },
  { id: 'ai-tool', question: 'Where should I launch an AI tool?', answer: 'Launch an AI tool where builders try new software, with a live demo and clear pricing. Digivated, Product Hunt, Uneed and Peerlist fit general AI tools. Show HN and DevHunt fit developer facing tools. Add SaaSHub and AlternativeTo after positioning is clear.' },
];

export const versusFaq = [
  { id: 'which-better', question: 'Is Digivated better than Product Hunt?', answer: 'Product Hunt has more reach on launch day. Digivated is faster to start, with a free daily queue and $1 Instant Launch, and its ranking is a transparent points leaderboard. Many makers use Digivated for early feedback and Product Hunt later for the bigger day.' },
  { id: 'both', question: 'Can I launch on Digivated and Product Hunt?', answer: 'Yes. They are separate platforms with separate audiences. A common path is to launch on Digivated first, fix what reviewers find confusing, then launch the improved product on Product Hunt.' },
  { id: 'cost-compare', question: 'How much does Digivated cost compared with Product Hunt?', answer: 'Both have a free route. On Digivated, a verified site badge gives a free listing a dofollow link. Digivated also offers Instant Launch for $1, which goes live today with 10 permanent points and a dofollow link. Extra Digivated points cost $0.10 each and are shown in the public score breakdown.' },
];

export const firstUsersFaq = [
  { id: 'first-10', question: 'How do I get my first 10 users?', answer: 'Start with people who already have the problem. Launch on a board such as Digivated, post a useful story in one community, ask five target users for a 15 minute trial, and fix the first thing that confuses them. Ten real conversations beat a big launch with no follow up.' },
  { id: 'no-ads', question: 'How can I get first users without ads?', answer: 'Use launch boards, communities, directories, search pages that answer a real question, partnerships with adjacent tools, and direct outreach to people who described the problem in public. Each channel is slow alone. Together they compound.' },
  { id: 'feedback', question: 'How do I ask for feedback that helps?', answer: 'Ask one specific question, such as what felt confusing in the first minute, and give people a live link they can try without signing up. Thank reviewers, fix the clearest issue, then tell them what changed.' },
];

export const aiToolFaq = [
  { id: 'ai-launch-where', question: 'Where can I launch an AI tool for free?', answer: 'Digivated accepts AI tools through its free daily queue. Peerlist Launchpad offers a weekly route for verified profiles. Show HN fits technical demos that people can try without signing up. Include a sample input, the output and any usage limits.' },
  { id: 'ai-demo', question: 'What does an AI tool launch page need?', answer: 'A live demo, one clear use case, example output, honest pricing, model or data notes where they affect trust, and a fast first result. Show the output before asking for a signup.' },
  { id: 'ai-pricing', question: 'Should an AI tool launch free or paid?', answer: 'Offer a free way to see the value, then charge for volume, speed, seats or saved work. State limits plainly so launch traffic does not turn into surprise bills for you or your users.' },
];

export const floorFaq = [
  { id: 'floor-what', question: 'How does Digivated The Floor work?', answer: 'The Floor is Digivated’s public leaderboard for indie products. Products rank by points. Today LIVE ranks points gained today, All-time ranks total points, and ties go to the earlier listing. Points are earned free or bought at $0.10 each, and the score breakdown is public.' },
  { id: 'floor-free', question: 'How does the free Digivated queue work?', answer: 'Up to three projects per maker can join the free daily queue. Up to ten free launches go live a day in submission order just after midnight UTC, one per maker per day, and a free listing stays on The Floor for 30 days. No badge is required to list free.' },
  { id: 'floor-instant', question: 'What does Instant Launch do on The Floor?', answer: 'Instant Launch costs $1 once for the first three projects. It skips the free queue, goes live today, adds 10 permanent points, includes a dofollow link, and has no 30 day expiry.' },
  { id: 'floor-badge', question: 'How many points is the Digivated badge worth?', answer: 'A verified Digivated site badge is worth 30 points and a dofollow link while it stays live on your site. Both are removed after seven failed daily checks in a row. The badge is optional and is not required for a free listing.' },
  { id: 'floor-archive', question: 'What is the Digivated Daily Archive?', answer: 'Each day Today LIVE board is frozen at midnight UTC in the Daily Archive. The archive keeps the final standings for that day, so a launch result stays public after the day ends.' },
];

export const noQueueFaq = [
  { id: 'same-day-dollar', question: 'Where can I launch a product today for $1?', answer: 'On Digivated, Instant Launch costs $1 once for each of your first three active or queued projects. It skips the queue, includes 10 permanent points and has no expiry. Each additional project costs $5 with Instant Launch included.' },
  { id: 'no-queue-best', question: 'Which launch platforms have no long free queue?', answer: 'Show HN accepts posts about technical products people can try. Indie Hackers lets founders share a useful story. Both can be same day, subject to community rules. Digivated shows the next free date before signup and releases up to ten launches daily, one per maker per day. Peerlist Launchpad runs weekly.' },
  { id: 'no-queue-fastest', question: 'What is the fastest free way to launch an indie product?', answer: 'For a working technical demo, consider Show HN. For a founder story, consider Indie Hackers. For a scheduled listing, compare the next available date with your deadline. A daily board can already be full for several days.' },
  { id: 'no-queue-badge', question: 'Do fast free launch platforms require a badge?', answer: 'Not all of them. Digivated does not require a badge for a free listing, though a verified badge earns 30 points and a dofollow link. Some other boards expect a badge or link back for the free route, so read the fine print before you submit.' },
];

export const dataFaq = [
  { id: 'data-duration', question: 'How long did free launches take on Digivated in December 2026?', answer: 'Among 31 unpaid listings launched December 20–26, the median time from creation to launch was 45.4 hours. Ten went live within 24 hours. The sample excludes listings still waiting. Creation can precede queue entry, so use the current free date to plan a launch.' },
  { id: 'data-directory-counts', question: 'How many products and makers were on Digivated on December 26 2026?', answer: 'The public Digivated directory listed 68 active product pages and 79 maker pages on December 26, 2026. The count is a link count from the public directory, not a private database total.' },
  { id: 'data-category', question: 'What was the largest Digivated product category?', answer: 'AI tools were the largest named category with 18 of 68 products, about 26.5 percent of the directory sample. Other products held 21 listings.' },
  { id: 'data-limits', question: 'What Digivated numbers are not in this data page?', answer: 'Traffic, signups, revenue, outbound clicks, review counts, badge adoption, queue length and free versus paid split were not public in the pages checked, so they are not claimed here.' },
];

export const legitFaq = [
  { id: 'legit-real', question: 'Is Digivated legit?', answer: 'Digivated is a real indie product launch platform with public listings, a public points leaderboard called The Floor, published pricing and a named founder. It does not guarantee traffic, search rankings or sales. Judge it by the public board, the pricing page and the terms before you pay anything.' },
  { id: 'legit-cost', question: 'How much does Digivated cost?', answer: 'Listing free costs nothing for up to three projects per maker. Instant Launch costs $1 once for the first three projects. Extra points cost $0.10 each. Always on Today is $3 a month and sponsor slots are $3 a week, plus $2 a week for a dofollow link.' },
  { id: 'legit-payment-faq', question: 'How does Digivated take payment?', answer: 'Stripe handles checkout and receipts. Prices are in US dollars. Purchases are final except where a refund is required by law, and the terms shown at checkout apply.' },
  { id: 'legit-guarantee', question: 'Does Digivated guarantee traffic or sales?', answer: 'No. Digivated does not guarantee traffic, engagement, search rankings or sales. A listing can earn referral visitors, feedback and reviews, and buying points can change a position on The Floor.' },
  { id: 'legit-contact-faq', question: 'Who runs Digivated and how do I contact them?', answer: 'Digivated was built by Langston McCovery and is independently run. Email techwrk@outlook.com or message @techwrk on X for support, a mistake in a listing, or a billing question.' },
];

export const saasFaq=[
 {id:'saas-where',question:'Where should a solo founder launch SaaS?',answer:'For a SaaS product replacing an existing tool, start with a comparison directory such as AlternativeTo. For an early prototype, find people who already do the task and ask them to try it. Digivated offers a public listing while you collect feedback.'},
 {id:'saas-before-ph',question:'Should SaaS launch before Product Hunt?',answer:'Usually yes. A smaller launch shows whether pricing, onboarding and the first screen make sense before a larger launch day. Fix the clearest confusion, then bring the improved SaaS to Product Hunt.'},
 {id:'saas-assets',question:'What does a SaaS launch page need?',answer:'A working trial or demo, one buyer and outcome in the tagline, screenshots of the core workflow, plain pricing, limits, and support contact. Do not hide price behind a call if self serve buyers are the target.'}];
export const sideProjectFaq=[
 {id:'side-no-badge',question:'Where can I launch a product for free without a badge?',answer:'Digivated lets makers list up to three active or queued projects free without adding a badge or link to their site. Free listings last 30 days after launch. A verified badge is optional and adds 30 points and a dofollow link.'},
 {id:'side-best',question:'What is the best site to launch a side project?',answer:'For a weekend project with a working demo, try Show HN if it is technical or Digivated if you want a public listing with no required badge. Indie Hackers fits a write-up about how you built it.'},
 {id:'side-free',question:'Can I launch a side project free?',answer:'Yes. Up to three projects per maker can use the Digivated free daily queue, with up to ten free launches a day, one per maker per day, and a 30 day listing. Instant Launch is $1 if you want to go live today.'},
 {id:'side-unfinished',question:'Can I launch an unfinished side project?',answer:'Launch when a stranger can open it, understand the point and complete the core action without your help. A waitlist can work for a clear problem, but a working demo earns better feedback.'}];
export const feedbackFaq=[
 {id:'feedback-before',question:'How do I get feedback before Product Hunt?',answer:'Give a first-time user one task without instructions, watch where they pause, then ask what they expected next. You can collect public feedback on Digivated before Product Hunt. Test the revised flow with a different person.'},
 {id:'feedback-question',question:'What feedback question should I ask?',answer:'Ask what felt confusing in the first minute, or what stopped you finishing the main action. One answerable question gets more useful replies than asking for general thoughts.'},
 {id:'feedback-reviews',question:'Are Digivated reviews verified?',answer:'Verified reviews are tied to signed in makers reviewing another product. A verified review earns 2 points, up to five reviews a day. Reviews are feedback, not a guarantee of quality or sales.'}];
export const integrityFaq=[
 {id:'integrity-buy',question:'Can points be bought on Digivated?',answer:'Yes. Extra points cost $0.10 each and bought points are shown in the public score breakdown. Buying points can move a listing, so Digivated states that plainly instead of calling every rank purely organic.'},
 {id:'integrity-own-vote',question:'Can I vote for my own product on Digivated?',answer:'No. An upvote is one per signed in account and product, never your own, with a daily cap. Taking an upvote back removes its point.'},
 {id:'integrity-sponsor',question:'Do sponsors change Digivated ranks?',answer:'Sponsor slots buy labeled placement. Sponsors are labeled and do not secretly change points or ranks. Eligible sponsor clicks can earn the standard referred visitor point, like other referral traffic.'},
 {id:'integrity-abuse',question:'What happens if someone games Digivated points?',answer:'Fake accounts, self-voting, purchased votes presented as organic and referral abuse can lead to removed points or listings. Removing an optional badge ends eligibility for the badge bonus after seven consecutive failed daily checks.'}];
export const sponsorFaq=[
 {id:'sponsor-fit',question:'Who should sponsor Digivated?',answer:'Sponsor Digivated if indie makers, AI tool builders or side project founders are your buyers and a labeled weekly placement fits your launch. It is a small maker audience, not mass reach.'},
 {id:'sponsor-vs-always',question:'Always on Today or sponsor slot, which fits?',answer:'Always on Today is $3 a month for your own listing, with a daily permanent point and dofollow link. A sponsor slot is $3 a week for labeled placement, plus $2 a week for a dofollow link. Choose Always on Today to keep a listing present, sponsor to promote a campaign.'},
 {id:'sponsor-cancel',question:'Can I cancel a Digivated sponsor slot?',answer:'Yes, at any time. A sponsor slot renews every week and Always on Today every month until you cancel in your dashboard settings. It stays on until the last day you’ve paid for, and you won’t be charged again.'},
 {id:'sponsor-guarantee',question:'Does sponsoring Digivated guarantee clicks or sales?',answer:'No. Digivated does not guarantee traffic, clicks, rankings or sales. Sponsorship buys labeled placement for the booked week.'}];
export const readinessFaq=[
 {id:'ready-when',question:'When is my product ready to launch?',answer:'It is ready when a stranger can open the live link, understand who it helps, finish the core action, see pricing or limits, and contact you if stuck. Perfect polish can wait. A broken first minute cannot.'},
 {id:'ready-assets',question:'What assets do I need to launch on Digivated?',answer:'A product name, short tagline, live URL, logo, category, clear description, screenshots if you have them, pricing notes and one feedback question. A logo upload is required to submit.'},
 {id:'ready-checklist',question:'What should I check the day before launch?',answer:'Test signup, core action, payment if paid, mobile layout, support email, analytics, social preview, and every link in the listing. Prepare a maker comment and time to answer replies.'}];
export const uneedFaq=[
 {id:'uneed-which',question:'Digivated or Uneed, which should I launch on?',answer:'Use Digivated for a free daily queue, $1 Instant Launch and a public points leaderboard. Use Uneed for its daily software and AI tool board if the free date fits, or pay to skip if timing matters. Many makers join both queues.'},
 {id:'uneed-cost',question:'How much do Digivated and Uneed cost?',answer:'Digivated free queue costs nothing and Instant Launch is $1. On December 26, 2026, Uneed listed $19.99 for an assigned slot in about 14 days and $39.99 to choose a date. Both platforms also have a free queue.'}];
export const fazierFaq=[
 {id:'fazier-which',question:'Digivated or Fazier, which should I launch on?',answer:'Use Digivated if you want no badge required for free listing, a daily queue and transparent points. Use Fazier if its software and AI audience fits and you accept the free route link back, or pay to skip the review wait.'},
 {id:'fazier-cost',question:'How much do Digivated and Fazier cost?',answer:'Digivated free queue costs nothing and Instant Launch is $1. On December 26, 2026, Fazier showed Lite at $29. Its free Basic option required a homepage or footer backlink.'}];
export const peerlistFaq=[
 {id:'peerlist-which',question:'Digivated or Peerlist, which should I launch on?',answer:'Use Peerlist for a weekly launch tied to a verified maker profile, especially for developer, design and SaaS products. Use Digivated for a daily free queue, $1 Instant Launch, verified reviews and a points leaderboard. They work well in sequence.'},
 {id:'peerlist-cost',question:'How much do Digivated and Peerlist cost?',answer:'Digivated free queue costs nothing and Instant Launch is $1. Peerlist Launchpad was listed with no launch fee in December 2026 comparisons checked, with a verified profile required. Recheck Peerlist before planning.'}];
