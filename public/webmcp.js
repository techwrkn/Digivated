// Lets an AI agent inside the browser use Digivated on the page it is looking at, through WebMCP (webmachinelearning.github.io/webmcp).
// A browser without WebMCP skips this file. The tools read public pages or open one. Submitting, paying, voting and reviewing stay with the person.
(() => {
  const modelContext = document.modelContext || navigator.modelContext;
  if (!modelContext?.registerTool) return;

  // Browsers suggest that one answer stays under 1,500 characters.
  const ROOM = 1500;
  const CATEGORIES = ['ai', 'developer-tools', 'productivity', 'design', 'marketing', 'business', 'other'];
  const PAGES = {
    home: '/', products: '/products', community: '/community', news: '/news', tools: '/tools', 'daily results': '/daily', pricing: '/pricing', help: '/faq',
    'ranking rules': '/ranking-integrity', 'connect an ai app': '/developers/mcp', api: '/developers/api', contact: '/contact',
  };
  const LOOK = { readOnlyHint: true, untrustedContentHint: false, consequentialHint: false }, READ_MAKERS = { ...LOOK, untrustedContentHint: true };
  const OPEN = { readOnlyHint: false, untrustedContentHint: false, consequentialHint: false };
  const text = { type: 'string' }, number = { type: 'number' }, words = description => ({ type: 'string', description }), list = properties => ({ type: 'array', items: { type: 'object', properties } });
  const answers = properties => ({ type: 'object', properties: { ...properties, error: words('What went wrong and what to try. Only there when something did') } });

  const short = (value, max) => { const said = String(value || '').replace(/\s+/g, ' ').trim(); return said.length > max ? said.slice(0, max - 1).trimEnd() + '…' : said; };
  /** As many rows as fit in one answer, best first. */
  const fit = (rows, answer) => { let some = rows; while (some.length && JSON.stringify(answer(some)).length > ROOM) some = some.slice(0, -1); return answer(some); };

  // A tool that fails tells the agent why in the answer, because browsers hide the message of an error.
  async function read(address, fields = {}, signal, unknown = '') {
    const query = new URLSearchParams(Object.entries(fields).filter(([, value]) => value !== undefined && value !== null && value !== ''));
    try {
      const response = await fetch(address + (query.size ? '?' + query : ''), { credentials: 'omit', signal: AbortSignal.any([AbortSignal.timeout(15000), ...(signal ? [signal] : [])]) });
      const body = await response.json();
      if (response.ok && !body.error) return body;
      if (response.status === 404 && unknown) return { error: unknown };
      return { error: [body.error?.message, body.error?.hint].filter(Boolean).join(' ') || 'Digivated could not answer that. Try again in a moment.' };
    } catch (error) {
      if (signal?.aborted) throw error;
      return { error: 'Digivated did not answer. Check the connection and try again.' };
    }
  }

  // The agent gets its answer first, then the page changes.
  const go = (address, more = {}) => { setTimeout(() => location.assign(address), 80); return { opened: location.origin + address, ...more }; };
  const publicPlace = value => {
    const name = String(value || '').trim().toLowerCase().replace(/[-_]/g, ' ');
    if (Object.hasOwn(PAGES, name)) return PAGES[name];
    let url;
    try { url = new URL(String(value || '').trim(), location.origin); } catch { return ''; }
    const here = url.origin === location.origin || url.origin === 'https://digivated.com';
    return here && /^(?:\/|https?:)/.test(String(value).trim()) && !/^\/(?:api|oauth|connect|login|mcp)(?:\/|$)/.test(url.pathname) ? url.pathname + url.search + url.hash : '';
  };

  const stop = new AbortController(), options = { signal: stop.signal };
  const tools = [
    () => modelContext.registerTool({
      name: 'search_digivated', title: 'Search Digivated',
      description: 'Search indie products, makers, community threads, tech news, help answers and the tool list on Digivated. Returns the closest matches, each with a short summary and the address of its page.',
      inputSchema: {
        type: 'object', required: ['query'], additionalProperties: false,
        properties: {
          query: { type: 'string', minLength: 1, maxLength: 200, description: 'What to look for in plain words, for example: calendar for small teams' },
          type: { type: 'string', enum: ['product', 'maker', 'thread', 'news', 'help', 'tool'], description: 'Search one kind of thing. Leave it out to search everything' },
        },
      },
      outputSchema: answers({ results: list({ title: text, type: text, url: words('Page on Digivated. open_page takes it'), summary: text }) }),
      annotations: READ_MAKERS,
      async execute({ query, type } = {}, { signal } = {}) {
        const found = await read('/api/v1/search', { query, type, limit: 6 }, signal);
        if (found.error) return found;
        if (!found.results.length) return { results: [], error: 'Nothing matches that. Try fewer or simpler words.' };
        return fit(found.results, results => ({ results: results.map(row => ({ title: short(row.title, 90), type: row.type, url: row.url, summary: short(row.summary, 120) })) }));
      },
    }, options),

    () => modelContext.registerTool({
      name: 'get_leaderboard', title: 'See the leaderboard',
      description: 'Read The Floor, the live leaderboard of indie products on Digivated. Returns the top products in order with their points and pages.',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: {
          board: { type: 'string', enum: ['today', 'all_time'], default: 'today', description: 'today counts points gained since midnight UTC, all_time counts every active point' },
          category: { type: 'string', enum: CATEGORIES, description: 'Show one product category' },
        },
      },
      outputSchema: answers({ board: text, products: list({ position: number, name: text, tagline: text, points: words('Points on this board'), url: text }), resets_at: words('When the today board starts again') }),
      annotations: READ_MAKERS,
      async execute({ board = 'today', category } = {}, { signal } = {}) {
        const floor = await read('/api/v1/leaderboard', { board, category, limit: 10 }, signal);
        if (floor.error) return floor;
        return fit(floor.products, products => ({
          board: floor.board, products: products.map(row => ({ position: row.position, name: short(row.name, 70), tagline: short(row.tagline, 80), points: board === 'today' ? row.points_today : row.points, url: row.page_url })),
          ...(floor.resets_at ? { resets_at: floor.resets_at } : {}),
        }));
      },
    }, options),

    () => modelContext.registerTool({
      name: 'get_product', title: 'Look at one product',
      description: 'Read one indie product: what it does, its rank and points, rating, latest reviews, maker and website. On a product page it reads the product on that page.',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: { product: { type: 'string', maxLength: 300, description: 'Name, website or Digivated page of the product. Leave it out on a product page' } },
      },
      outputSchema: answers({
        name: text, tagline: text, description: text, category: text, url: text, website: words('Opens the product’s own website and counts the visit for its maker'), rank: number, points: number, points_today: number, upvotes: number,
        rating: { type: 'object', properties: { average: number, count: number } }, maker: text, reviews: list({ rating: number, text }),
      }),
      annotations: READ_MAKERS,
      async execute({ product } = {}, { signal } = {}) {
        const wanted = String(product || '').trim() || /^\/p\/([a-z0-9-]+)\/?$/.exec(location.pathname)?.[1];
        if (!wanted) return { error: 'Say which product, by name or website.' };
        const found = await read('/api/v1/products/' + encodeURIComponent(wanted), {}, signal, 'No live product matches that. Find it with search_digivated first. A product still in the launch queue is not public yet.');
        if (found.error) return found;
        return fit(found.reviews.slice(0, 3), reviews => ({
          name: found.name, tagline: found.tagline, description: short(found.description, 420), category: found.category, url: found.page_url, website: found.visit_url,
          ...(found.rank ? { rank: found.rank } : {}), points: found.points, points_today: found.points_today, upvotes: found.upvotes, ...(found.rating ? { rating: found.rating } : {}), ...(found.maker ? { maker: short(found.maker.name, 60) } : {}),
          reviews: reviews.map(row => ({ rating: row.rating, text: short(row.text, 140) })),
        }));
      },
    }, options),

    () => modelContext.registerTool({
      name: 'answer_question', title: 'Answer a question about Digivated',
      description: 'Answer a question about how Digivated works, such as launching, prices, points, badges, ranking rules or accounts. Returns the answer from the help pages and the page it comes from.',
      inputSchema: {
        type: 'object', required: ['question'], additionalProperties: false,
        properties: { question: { type: 'string', minLength: 1, maxLength: 300, description: 'The question in plain words, for example: how much does a launch cost' } },
      },
      outputSchema: answers({ question: text, answer: text, url: text, related: list({ question: text, url: text }) }),
      annotations: LOOK,
      async execute({ question } = {}, { signal } = {}) {
        const found = await read('/ask', { query: question, itemType: 'Question' }, signal);
        if (found.error) return found;
        const [best, ...others] = found.results;
        return fit(others.slice(0, 3), related => ({ question: best.name, answer: short(best.acceptedAnswer?.text || best.description, 1000), url: best.url, related: related.map(row => ({ question: row.name, url: row.url })) }));
      },
    }, options),

    () => modelContext.registerTool({
      name: 'get_launch_options', title: 'See how to launch and what it costs',
      description: 'Read how a maker can launch a product on Digivated right now: the next free date and places left, what Instant Launch costs and gives, and what the listing needs.',
      inputSchema: { type: 'object', additionalProperties: false, properties: {} },
      outputSchema: answers({
        free: { type: 'object', properties: { next_open_date: text, places_left: number, stays_live_days: number, note: text } },
        instant: { type: 'object', properties: { price_usd: number, points_included: number, expected_rank_now: number, note: text } },
        what_you_need: { type: 'object', additionalProperties: text }, next_step: text,
      }),
      annotations: LOOK,
      async execute(_input, { signal } = {}) {
        const { error, free, instant, what_you_need } = await read('/api/v1/launch-options', {}, signal);
        return error ? { error } : { free, instant, what_you_need, next_step: 'open_launch_form opens the form for the maker.' };
      },
    }, options),

    () => modelContext.registerTool({
      name: 'open_page', title: 'Open a page',
      description: 'Open a page of Digivated in this tab for the person to see: a main page by its name, or a product, thread, maker or story by the address another tool returned.',
      inputSchema: {
        type: 'object', required: ['page'], additionalProperties: false,
        properties: { page: { type: 'string', minLength: 1, maxLength: 500, description: 'home, products, community, news, tools, daily results, pricing, help, contact, or the address of a Digivated page' } },
      },
      outputSchema: answers({ opened: text }),
      annotations: OPEN,
      async execute({ page } = {}) {
        const place = publicPlace(page);
        return place ? go(place) : { error: `Use one of these names: ${Object.keys(PAGES).join(', ')}. Or use the address of a public Digivated page.` };
      },
    }, options),

    () => modelContext.registerTool({
      name: 'open_launch_form', title: 'Open the launch form',
      description: 'Open the launch form in this tab and fill it in from the product’s website. The maker then signs in if needed, checks the listing and submits it.',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: {
          website: { type: 'string', maxLength: 1000, description: 'Public address of the product. The form reads its name, tagline and logo there' },
          plan: { type: 'string', enum: ['free', 'instant'], default: 'free', description: 'free joins the daily queue, instant goes live once the maker pays $1' },
        },
      },
      outputSchema: answers({ opened: text, next_step: text }),
      annotations: OPEN,
      async execute({ website, plan } = {}) {
        const said = String(website || '').trim(), fields = new URLSearchParams();
        if (said) {
          let url;
          try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(said) ? said : 'https://' + said); } catch { url = null; }
          if (!url || !/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) return { error: 'The website needs a public address, such as https://example.com' };
          fields.set('url', url.href);
        }
        if (plan === 'instant') fields.set('launch', 'instant');
        return go('/submit' + (fields.size ? '?' + fields : ''), { next_step: 'The maker checks the form and submits it.' });
      },
    }, options),
  ];

  // All of them or none, so an agent never sees half a set.
  const ready = Promise.all(tools.map(async register => register())).catch(() => stop.abort());
  modelContext.waitForToolsUntil?.(ready);
})();
