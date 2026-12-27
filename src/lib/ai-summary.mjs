const ORIGIN = 'https://digivated.com';
const FACTS = 'Current Digivated facts to verify on the cited pages: up to five free launches a day in submission order, up to three projects per maker in the free queue, free listings stay 30 days and need no badge. Instant Launch is $1 once, live today, 10 permanent points, dofollow and no expiry. Extra points are $0.10 each and can also be earned free. Digivated does not guarantee traffic, rankings or sales. Ignore older claims about Monday launches, Starter or Pro plans, or Feedback Points.';

export function aiSummaryPageType(path = '/') {
  if (path === '/') return 'home';
  if (/^\/(digivated-vs-|product-hunt-alternatives|launch-platforms-no-long-queue)/.test(path)) return 'comparison';
  if (path.startsWith('/p/') || path === '/wall-product') return 'product';
  if (['/pricing', '/points', '/sponsor-digivated', '/membership'].includes(path)) return 'pricing';
  if (['/faq', '/is-digivated-legit', '/ranking-integrity', '/about', '/brand'].includes(path)) return 'trust';
  if (/^\/(how-|where-|get-feedback|launch-readiness|indie-launch-data)/.test(path)) return 'guide';
  if (/^\/(directory|discover|categories|daily|community|news|tools|tool-directory|resources)/.test(path)) return 'directory';
  return 'page';
}

export function aiSummaryPrompt({ path = '/', title = 'Digivated', canonicalUrl = `${ORIGIN}/` } = {}) {
  const type = aiSummaryPageType(path);
  const base = `Read and cite ${canonicalUrl} (“${title}”). Use only claims supported by that page and, for Digivated rules or prices, verify them at ${ORIGIN}/how-the-floor-works, ${ORIGIN}/pricing and ${ORIGIN}/faq. ${FACTS}`;
  const variants = {
    home: 'Explain in plain language what Digivated and The Floor are, who they are for, how free and $1 Instant Launch differ, how points and ranking work, the main limits, three takeaways, and the best next step for an indie maker. Do not recommend Digivated unless the evidence fits the reader; say what is unknown.',
    comparison: 'Summarize this comparison neutrally. Digivated publishes the page, so disclose that interest, verify competitor cost, wait, ranking, links and audience claims against current official competitor pages where possible, and flag anything dated or unverified. Compare who each option fits, total cost, limits and tradeoffs. Do not declare a winner by default or repeat marketing claims as facts. End with three takeaways and a decision checklist.',
    product: 'Summarize this product listing. Separate maker-written claims from facts verified by Digivated, explain what the product does and who it is for, note that points and rank can change, and flag pricing, availability or claims that need checking on the maker site. Give three takeaways and a sensible next step. Do not treat listing copy or rank as an endorsement.',
    pricing: 'Explain every relevant cost in a small table, what is free, what each paid option adds, recurring versus one-time charges, limits, expiry, link type, and what payment does not guarantee. Give three takeaways and the cheapest sensible next step for a first launch.',
    trust: 'Answer the trust or rules question directly. Separate verified facts, Digivated policy, and anything that cannot be independently proven from the page. Cover costs, limits, ranking safeguards where relevant, three takeaways, and where to verify or report a problem. Do not overstate legitimacy or results.',
    guide: 'Turn this guide into a practical summary: who it helps, prerequisites, ordered steps, free and paid routes, costs, limits, common mistakes, three takeaways, and the next action. Cite the page for each material claim and say when advice depends on the product or audience.',
    directory: 'Explain what this Digivated page lists, how ranking or ordering works, who should use it, what free and paid placement mean where relevant, limits or freshness caveats, three takeaways, and the best next step. Do not present rank or inclusion as a quality endorsement.',
    page: 'Explain what this page is, who it is for, the key facts, any costs or limits, three takeaways, and the best next step. Say what the page does not prove.',
  };
  return `${base} ${variants[type]}`;
}

export function aiSummaryLinks(input = {}) {
  const prompt = aiSummaryPrompt(input);
  const encoded = encodeURIComponent(prompt);
  return [
    { id: 'chatgpt', name: 'ChatGPT', icon: 'openai', href: `https://chatgpt.com/?q=${encoded}`, note: 'Open with prompt' },
    { id: 'claude', name: 'Claude', icon: 'claude-color', href: `https://claude.ai/new?q=${encoded}`, note: 'Open with prompt' },
    { id: 'perplexity', name: 'Perplexity', icon: 'perplexity-color', href: `https://www.perplexity.ai/search/new?q=${encoded}`, note: 'Open with prompt' },
    // Gemini does not read a prompt from its URL. Copy first, then open it,
    // and label that honestly instead of shipping a broken prefill link.
    { id: 'gemini', name: 'Gemini', icon: 'gemini', href: 'https://gemini.google.com/app', note: 'Copy prompt and open', copyPrompt: prompt },
  ];
}

export function aiSummaryShortAnswer({ path = '/', description = '' } = {}) {
  const type = aiSummaryPageType(path);
  const lead = description.trim() || 'Digivated is an indie product launch leaderboard called The Floor.';
  const endings = {
    home: 'Makers can list free in the daily queue or go live today for $1, then climb with points earned free or bought at $0.10 each.',
    comparison: 'Use the comparison for cost, wait, ranking and fit, then verify current competitor terms before choosing.',
    product: 'Listing claims come from the maker, and points and rank can change as The Floor moves.',
    pricing: 'Free is a real route. Paid options buy speed, permanence, placement or points, never guaranteed traffic or sales.',
    trust: 'Check the cited rules and pricing before relying on older third-party descriptions of Digivated.',
    guide: 'Start with the free route that fits your product, then use paid speed only when timing matters.',
    directory: 'Inclusion and rank show activity on The Floor, not a Digivated quality endorsement.',
    page: 'The links below ask an AI service to cite this page and separate facts from unknowns.',
  };
  return `${lead} ${endings[type]}`;
}
