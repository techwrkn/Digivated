// The questions on the connect page. The first three are answered live from the public API. The other two need an
// account, so they show an example, and the page says so.
const DAY = 86_400_000;
const day = ago => new Date(Date.now() - ago * DAY).toISOString().slice(0, 10);
const yours = { name: 'Your product', slug: '', page_url: 'https://digivated.com/categories', website_url: 'https://yourproduct.com', logo_url: null };
const VISITS = [4, 7, 5, 9, 6, 11, 8, 12, 10, 9, 14, 13, 11, 16, 18, 15, 12, 19, 22, 17, 21, 24, 20, 18, 26, 23, 29, 25, 31, 28];

export const questions = [
  { id: 'today', ask: 'Who is leading on Digivated today?', view: 'leaderboard', from: '/api/v1/leaderboard?limit=5' },
  { id: 'find', ask: 'Find me a good productivity tool.', view: 'products', from: '/api/v1/products?category=productivity&limit=4' },
  { id: 'climb', ask: 'What would it take to reach first place?', view: 'climb', from: '/api/v1/climb?target_rank=1' },
  { id: 'launch', ask: 'Launch my website on Digivated.', view: 'launch', example: () => ({
    status: 'preview', checkout: null, goes_live_on: null,
    product: { ...yours, tagline: 'One line that says what it does', category: 'productivity', description: 'Your AI app reads your website and writes this for you. Ask for changes until it sounds right.' },
  }) },
  { id: 'stats', ask: 'How is my product doing?', view: 'stats', example: () => ({
    product: yours, from: day(30), to: day(1), now: { rank: 12, points: 86 },
    visits: { total: VISITS.reduce((all, one) => all + one, 0), previous_total: 361, by_day: VISITS.map((visits, index) => ({ date: day(30 - index), visits })) },
    points: { gained: 41, previous_gained: 26, by_source: [{ source: 'upvotes', points: 18 }, { source: 'visitors', points: 13 }, { source: 'reviews written', points: 10 }] },
  }) },
];
