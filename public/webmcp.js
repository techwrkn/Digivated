// Lets an AI agent inside the browser use Digivated on the page it is looking at, through WebMCP (webmachinelearning.github.io/webmcp).
// A browser without WebMCP skips this file. The tools read public pages, open one, or write in the launch form. Submitting, paying, voting and
// reviewing stay with the person.
(() => {
  const modelContext = document.modelContext || navigator.modelContext;
  if (!modelContext?.registerTool) return;

  // Browsers suggest that one answer stays under 1,500 characters.
  const ROOM = 1500;
  const CATEGORIES = ['ai', 'developer-tools', 'productivity', 'design', 'marketing', 'business', 'other'];
  const PAGES = {
    home: '/', products: '/products', 'launch form': '/submit', community: '/community', news: '/news', tools: '/tools', 'daily results': '/daily', pricing: '/pricing', help: '/faq',
    'ranking rules': '/ranking-integrity', 'connect an ai app': '/developers/mcp', api: '/developers/api', contact: '/contact',
  };
  const LOOK = { readOnlyHint: true, untrustedContentHint: false, consequentialHint: false };
  const CHANGE = { readOnlyHint: false, untrustedContentHint: false, consequentialHint: false };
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

  /* ---------- The launch form ---------- */

  // The same limits as the form's own fields. A link to the form has less room for the description.
  const listing = room => ({
    name: { type: 'string', maxLength: 70, description: 'The product’s own name' }, tagline: { type: 'string', maxLength: 130, description: 'What it does and for whom, in one line' },
    category: { type: 'string', enum: CATEGORIES, description: 'The category that fits best' },
    description: { type: 'string', maxLength: room, description: 'What it does, who it is for and what makes it different, in plain text' },
    plan: { type: 'string', enum: ['free', 'instant'], description: 'free joins the daily queue, instant goes live once the maker pays $1' },
  });
  const LISTING = { create: listing(1000), update: listing(4000) };
  /** The fields an agent sent, or what is wrong with them. Not every browser checks them against the schema. */
  function checked(input, fields) {
    const sent = {};
    for (const [name, { maxLength, enum: options }] of Object.entries(fields)) {
      const said = String(input?.[name] ?? '').trim();
      if (!said) continue;
      if (maxLength && said.length > maxLength) return { error: `The ${name} takes up to ${maxLength} characters. This one has ${said.length}.` };
      if (options && !options.includes(said)) return { error: `The ${name} is one of: ${options.join(', ')}.` };
      sent[name] = said;
    }
    return { sent };
  }
  const openForm = () => { const form = document.getElementById?.('submit-form'); return form && !form.hidden ? form : null; };
  /** What the open form holds, and what is still missing before the maker can submit it. */
  function draftIn({ elements }) {
    const NAMES = { url: 'website', logoFile: 'logo' }, missing = [...elements].filter(field => field.name && field.validity && !field.validity.valid).map(field => NAMES[field.name] || field.name);
    if (document.querySelector('[data-claim-profile]:not([hidden], .is-saved)')) missing.push('the maker’s own name, photo and handle');
    return {
      draft: { website: elements.url.value, name: elements.name.value, tagline: elements.tagline.value, category: elements.category.value, description: short(elements.description.value, 500), plan: elements.launch.value },
      missing, next_step: (missing.length ? 'Ask the maker for what is missing. ' : '') + 'The maker checks the listing and submits it.',
    };
  }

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
      // Makers wrote what this returns.
      annotations: { readOnlyHint: true, untrustedContentHint: true, consequentialHint: false },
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
      // Makers wrote what this returns.
      annotations: { readOnlyHint: true, untrustedContentHint: true, consequentialHint: false },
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
      // Makers wrote what this returns.
      annotations: { readOnlyHint: true, untrustedContentHint: true, consequentialHint: false },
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
        return error ? { error } : { free, instant, what_you_need, next_step: 'create_launch_draft opens the form for the maker, filled in.' };
      },
    }, options),

    () => modelContext.registerTool({
      name: 'open_page', title: 'Open a page',
      description: 'Open a page of Digivated in this tab for the person to see: a main page by its name, or a product, thread, maker or story by the address another tool returned.',
      inputSchema: {
        type: 'object', required: ['page'], additionalProperties: false,
        properties: { page: { type: 'string', minLength: 1, maxLength: 500, description: 'home, products, launch form, community, news, tools, daily results, pricing, help, contact, or the address of a Digivated page' } },
      },
      outputSchema: answers({ opened: text }),
      annotations: CHANGE,
      async execute({ page } = {}) {
        const place = publicPlace(page);
        return place ? go(place) : { error: `Use one of these names: ${Object.keys(PAGES).join(', ')}. Or use the address of a public Digivated page.` };
      },
    }, options),

    () => modelContext.registerTool({
      name: 'create_launch_draft', title: 'Start a launch draft',
      description: 'Start a listing for a product: opens the launch form in this tab with these fields filled in, and reads the logo and whatever you leave out from the website. Nothing is submitted. The maker signs in if needed, checks the draft and submits it.',
      inputSchema: {
        type: 'object', required: ['website'], additionalProperties: false,
        properties: { website: { type: 'string', maxLength: 1000, description: 'Public address of the product' }, ...LISTING.create },
      },
      outputSchema: answers({ opened: text, next_step: text }),
      annotations: CHANGE,
      async execute(input = {}) {
        const said = String(input.website || '').trim();
        let url;
        try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(said) ? said : 'https://' + said); } catch { url = null; }
        if (!url || !/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) return { error: 'The website needs a public address, such as https://example.com' };
        const { error, sent } = checked(input, LISTING.create);
        if (error) return { error };
        const { plan, ...fields } = sent;
        go('/submit?' + new URLSearchParams({ url: url.href, ...fields, ...(plan ? { launch: plan } : {}) }));
        return { opened: location.origin + '/submit', next_step: 'When the form has opened, update_launch_draft changes it and says what is missing. The maker checks it and submits it.' };
      },
    }, options),

    () => modelContext.registerTool({
      name: 'update_launch_draft', title: 'Change the launch draft',
      description: 'Change the listing in the launch form that is open in this tab. Only the fields you send change. Returns the whole draft and what is still missing. Nothing is submitted: the maker does that.',
      inputSchema: { type: 'object', additionalProperties: false, properties: LISTING.update },
      outputSchema: answers({ draft: { type: 'object', properties: { website: text, name: text, tagline: text, category: text, description: text, plan: text } }, missing: { type: 'array', items: text }, next_step: text }),
      annotations: CHANGE,
      async execute(input = {}) {
        const form = openForm();
        if (!form) return { error: 'No launch form is open. Start one with create_launch_draft. If it asks for a sign-in, the maker does that first.' };
        const { error, sent } = checked(input, LISTING.update);
        if (error) return { error };
        if (!Object.keys(sent).length) return { error: `Send at least one of: ${Object.keys(LISTING.update).join(', ')}.` };
        const { plan, ...fields } = sent, choice = plan && form.querySelector(`[name=launch][value=${plan}]`);
        if (choice?.disabled) return { error: 'All of this maker’s included projects are in use, so only the instant plan is open. It costs $5 once.' };
        // The page hears about each change as if the maker had typed it, so the preview and the kept draft follow.
        const heard = field => { for (const kind of ['input', 'change']) field.dispatchEvent(new Event(kind, { bubbles: true })); };
        for (const [name, value] of Object.entries(fields)) { form.elements[name].value = value; heard(form.elements[name]); }
        if (choice && !choice.checked) { choice.checked = true; heard(choice); }
        return draftIn(form);
      },
    }, options),
  ];

  // All of them or none, so an agent never sees half a set.
  const ready = Promise.all(tools.map(async register => register())).catch(() => stop.abort());
  modelContext.waitForToolsUntil?.(ready);
})();
