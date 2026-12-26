// What Pilot can look at and what it can suggest. Every tool here only reads, or prepares a card.
// Nothing in this file writes to a listing, a profile, a thread or the ledger: a card is a suggestion
// that the maker saves, copies or opens with their own click, through the same endpoints as always.
import { siteDetails, siteExtras, readProjectSite } from './project-site.mjs';
import { ownedSubmissions } from './project-account.mjs';
import { projectPublic } from './admin-store.mjs';
import { readStats } from './launch-score.mjs';
import { listThreads } from './threads.mjs';
import { UNLISTED_FROM_PEOPLE } from './creator-profile.mjs';
import { readiness } from '../src/lib/pilot-readiness.mjs';
import { isPublicProfile } from './profile-visibility.mjs';
import { CATEGORIES, rows, SLUG, urlField, V2Error } from './v2-store.mjs';
import { resourceGroups } from '../src/data/link-resources.mjs';
import { forums, forumBySlug, THREAD_TITLE_MAX } from '../src/data/forums.mjs';
import { profileLink } from '../src/lib/profile-networks.mjs';
import { matchTools } from '../src/lib/tool-match.mjs';

export const clip = (value, max) => {
  const text = String(value ?? '').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return (cut.slice(0, cut.lastIndexOf(' ')) || cut).replace(/[\s,.;:–—-]+$/, '') + '…';
};
const line = (value, max) => clip(String(value ?? '').replace(/\s+/g, ' '), max);
const words = html => String(html).replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

import { guidePages } from './pilot-guide.mjs';

export const PAGES = {
  ...guidePages,
  '/tools#audit': 'Audit your website', '/tools#rank': 'Calculate a rank', '/tools#post': 'Build a launch post',
  '/tools#tagline': 'Work on a tagline', '/community?view=makers': 'Meet makers', '/news': 'Read News',
  '/submit': 'Launch a product', '/submit?launch=instant': 'Start an Instant Launch', '/dashboard': 'Open your dashboard', '/dashboard?tab=analytics': 'Open your analytics',
  '/dashboard?tab=profile': 'Edit your profile', '/pricing': 'See pricing', '/community': 'Open Community', '/tools': 'Open Free Tools', '/daily': 'Open the Daily Archive', '/': 'See The Floor', '/how-to-launch': 'Read the launch guide',
};

/** Hosts and pages the maker named, or that a Floor listing links to. Pilot never opens any other address. */
export const pageKey = value => { const url = new URL(value); return (url.hostname.replace(/^www\./, '') + url.pathname.replace(/\/$/, '')).toLowerCase() + url.search; };
const known = (ctx, value) => { try { ctx.pages.set(pageKey(value), new URL(value).href.replace(/^http:/, 'https:')); } catch { /* Not a link. */ } };
export function linksIn(text) {
  return (String(text).match(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>"')\]]*)?/gi) || []).map(link => link.replace(/[.,;:!?]+$/, ''))
    .filter(link => /^https?:/i.test(link) || !/\.(?:png|jpe?g|svg|js|css|md|txt|html?|pdf|json)$/i.test(link.split('/')[0]))
    .map(link => /^https?:/i.test(link) ? link : 'https://' + link).filter(link => { try { urlField(link); return true; } catch { return false; } });
}

const live = item => ({
  slug: item.slug, name: item.name, tagline: item.tagline, category: item.category_slug, website: item.url, rank: Number(item.rank) || null,
  points_all_time: Number(item.total_points) || 0, points_today: Number(item.today_points) || 0, listed: String(item.created_at || '').slice(0, 10),
});
async function board(ctx, mode = 'all', category = null) {
  const key = 'board:' + mode + ':' + (category || '');
  ctx.cache[key] ??= rows(ctx.db().rpc('digivated_v2_board', { mode, category, product_slug: null, page_offset: 0 }));
  const items = await ctx.cache[key];
  for (const item of items) known(ctx, item.url);
  return items;
}
async function product(ctx, slug) {
  if (!SLUG.test(slug || '') || slug.length > 80) throw new V2Error(400, 'That product was not found.');
  const [item] = await rows(ctx.db().rpc('digivated_v2_board', { mode: 'all', category: null, product_slug: slug, page_offset: 0 }));
  if (!item) throw new V2Error(404, 'That product is not live on The Floor.');
  known(ctx, item.url);
  return item;
}
export function mine(ctx) {
  if (!ctx.user) throw new V2Error(401, 'Sign in so I can see your products.');
  ctx.cache.mine ??= (async () => {
    const db = ctx.db();
    const [listings, wallet] = await Promise.all([
      rows(db.from('listings').select('id,slug,name,tagline,description,url,category_slug,logo_url,created_at,status,is_dofollow,queue_release_date').eq('user_id', ctx.user.id).in('status', ['queued', 'active']).order('created_at').limit(20)),
      rows(db.from('digivated_v2_users').select('wallet_points').eq('id', ctx.user.id).maybeSingle()),
    ]);
    const full = await Promise.all(listings.map(async item => item.status === 'active' ? { ...item, ...await product(ctx, item.slug).catch(() => ({})), description: item.description } : item));
    for (const item of full) known(ctx, item.url);
    return { wallet: Number(wallet?.wallet_points) || 0, listings: full };
  })();
  return ctx.cache.mine;
}

/** What it takes to stand at a rank. Ties go to the older listing, so an older one only has to draw level. */
export function climb(items, target, me = null, wallet = 0) {
  const others = items.filter(item => item.slug !== me?.slug);
  const rival = others[target - 1];
  if (!rival) return { target, open: true, points_needed: 0 };
  const points = Number(me?.total_points) || 0, theirs = Number(rival.total_points) || 0;
  const older = me?.created_at && Date.parse(me.created_at) < Date.parse(rival.created_at);
  const needed = Math.max(0, theirs - points + (older ? 0 : 1));
  const result = { target, now_held_by: rival.name, their_points: theirs, points_needed: needed };
  if (!needed) return { ...result, already_there: true };
  if (!me) {
    const extra = needed <= 10 ? 0 : Math.max(10, needed - 10);
    return { ...result, instant_launch_usd: 1, extra_points_to_buy: extra, total_usd: Number((1 + extra / 10).toFixed(2)) };
  }
  return { ...result, boost_usd: Number((Math.max(10, needed) / 10).toFixed(2)), ...(needed <= 10 ? { wallet_overtake_points: needed, wallet_has_enough: wallet >= needed } : {}),
    free_ways: { site_badge: Number(me.badge) ? 'already counted' : 30, referred_visitors_needed: needed, reviews_of_others_needed: Math.ceil(needed / 2) } };
}

/** The parts of a page that decide whether a visitor understands it. */
export function readPage(html, url) {
  const extra = siteExtras(html, url), details = siteDetails(html);
  const pick = pattern => words(pattern.exec(html)?.[1] || '');
  const links = [];
  for (const [, href, label] of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    try {
      const target = new URL(href, url);
      if (target.protocol === 'https:' && !target.search && target.hostname === new URL(url).hostname && links.length < 14 && !links.some(item => item.url === target.href)) links.push({ url: target.href, text: clip(words(label), 50) });
    } catch { /* Not a page. */ }
  }
  return {
    url, name: extra.name || details.name, title: clip(pick(/<title\b[^>]*>([\s\S]*?)<\/title>/i), 300), description: details.description,
    headings: [...html.matchAll(/<h([12])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].slice(0, 14).map(([, level, text]) => `H${level} ${clip(words(text), 140)}`),
    buttons: [...new Set([...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/gi)].map(match => clip(words(match[1]), 40)).filter(Boolean))].slice(0, 10),
    has_share_image: /<meta\b[^>]*property\s*=\s*["']og:image["']/i.test(html), has_phone_layout: /<meta\b[^>]*name\s*=\s*["']viewport["']/i.test(html),
    images_without_alt: (html.match(/<img\b(?![^>]*\balt\s*=)[^>]*>/gi) || []).length, links, text: clip(words(html), 7000),
  };
}

const object = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const text = description => ({ type: 'string', description });
const oneOf = (values, description) => ({ type: 'string', enum: values, description });
const own = async (ctx, slug) => {
  const { listings } = await mine(ctx);
  const item = listings.find(row => row.slug === slug) || listings.find(row => row.name.toLowerCase() === String(slug).toLowerCase());
  if (!item) throw new V2Error(404, 'That is not one of the maker’s own products. Their products: ' + (listings.map(row => row.slug).join(', ') || 'none yet'));
  return item;
};
const card = (ctx, value) => { ctx.card(value); return { shown_to_maker: true, note: 'The maker sees this as a card with its own button. Nothing is saved or posted until they press it.' }; };

export const TOOLS = [
  {
    name: 'my_products', step: () => 'Looking at your products',
    description: 'The signed-in maker’s own products on The Floor with rank, points by source, clicks, upvotes, tagline and description, plus their wallet points. Call this first whenever the question is about "my product", their rank, their launch or what to do next.',
    schema: object({}),
    async run(ctx) {
      const { wallet, listings } = await mine(ctx);
      return { wallet_points: wallet, products: listings.map(item => ({ ...live(item), readiness: readiness({ ...item, category: item.category_slug, has_logo: item.logo_url }), description: item.description || '', has_logo: Boolean(item.logo_url), status: item.status, goes_live: item.queue_release_date || null,
        points_by_source: { bought: Number(item.purchased) || 0, daily_plan: Number(item.subscription) || 0, earned: Number(item.earned) || 0, badge: Number(item.badge) || 0 }, clicks_to_site: Number(item.outbound_clicks) || 0, upvotes: Number(item.upvotes) || 0 })) };
    },
  },
  {
    name: 'floor_standings', step: ({ board: mode }) => mode === 'today' ? 'Checking today’s board' : 'Checking The Floor',
    description: 'The live leaderboard, best first. "today" ranks points gained today; "all" ranks all points. Use it to see who is ahead or what does well in a category.',
    schema: object({ board: oneOf(['all', 'today'], 'Which board.'), category: oneOf(['any', ...CATEGORIES], 'One category, or any.') }),
    async run(ctx, { board: mode, category }) {
      const items = await board(ctx, mode === 'today' ? 'today' : 'all', CATEGORIES.includes(category) ? category : null);
      return { products: items.slice(0, 20).map((item, index) => ({ position: index + 1, ...live(item) })) };
    },
  },
  {
    name: 'plan_climb', step: ({ target }) => `Working out what #${Number(target) || 1} takes`,
    description: 'Exact points and dollars needed to reach a rank on the all-time board, for one of the maker’s live products or for a new launch. Always use this for rank costs instead of doing the arithmetic yourself.',
    schema: object({ product: text('The slug of the maker’s live product, or "new" for a product that has not launched.'), target: { type: 'integer', description: 'The rank to reach, 1 to 50.' } }),
    async run(ctx, { product: slug, target }) {
      const goal = Math.min(50, Math.max(1, Math.trunc(Number(target)) || 1));
      const items = await board(ctx);
      if (!slug || slug === 'new') return climb(items, goal);
      const me = await own(ctx, slug);
      if (me.status !== 'active') return { not_live_yet: true, goes_live: me.queue_release_date, if_launched_now: climb(items, goal) };
      return { current_rank: Number(me.rank) || null, current_points: Number(me.total_points) || 0, ...climb(items, goal, me, (await mine(ctx)).wallet) };
    },
  },
  {
    name: 'product_details', step: ({ slug }) => `Opening ${line(slug, 40).replace(/-/g, ' ')}`,
    description: 'One live product by its slug, with its public reviews. Use it to study a competitor, or to read what people said about the maker’s own product.',
    schema: object({ slug: text('The product slug, as other tools return it.') }),
    async run(ctx, { slug }) {
      const item = await product(ctx, slug);
      const about = await rows(ctx.db().from('listings').select('description,url').eq('id', item.id).maybeSingle()).catch(() => null);
      known(ctx, about?.url);
      const reviews = await rows(ctx.db().from('feedback_reviews').select('rating,body,created_at').eq('target_listing_id', item.id).eq('is_verified', true).order('created_at', { ascending: false }).limit(12)).catch(() => []);
      return { ...live({ ...item, url: about?.url }), description: clip(about?.description, 1200), rating: item.rating_avg ?? null, upvotes: Number(item.upvotes) || 0, reviews: reviews.map(row => ({ rating: row.rating, text: clip(row.body, 700), date: String(row.created_at).slice(0, 10) })) };
    },
  },
  {
    name: 'search_products', step: ({ query }) => `Searching products for “${line(query, 40)}”`,
    description: 'Finds live products by words in their name, tagline or description.',
    schema: object({ query: text('One to five words.') }),
    async run(ctx, { query }) {
      ctx.cache.products ??= rows(ctx.db().from('listings').select('slug,name,tagline,description,url,category_slug,created_at').eq('status', 'active').order('created_at', { ascending: false }).limit(500));
      const want = String(query).toLowerCase().match(/[a-z0-9]{2,}/g)?.slice(0, 6) || [];
      const found = (await ctx.cache.products).map(item => ({ item, hits: want.filter(word => `${item.name} ${item.tagline} ${item.description} ${item.category_slug}`.toLowerCase().includes(word)).length }))
        .filter(row => row.hits).sort((a, b) => b.hits - a.hits).slice(0, 10);
      for (const { item } of found) known(ctx, item.url);
      return { products: found.map(({ item }) => ({ slug: item.slug, name: item.name, tagline: item.tagline, category: item.category_slug, website: item.url })) };
    },
  },
  {
    name: 'my_traffic', step: () => 'Reading your last 14 days',
    description: 'Daily page views, website visits, upvotes and comments for the last 14 days, for each of the maker’s directory launches.',
    schema: object({}),
    async run(ctx) {
      if (!ctx.user) throw new V2Error(401, 'Sign in so I can see your numbers.');
      const owned = (await ownedSubmissions(ctx.redis(), ctx.user, ctx.env.SUBMISSIONS_REDIS_REST_TOKEN || 'test-only')).slice(0, 4);
      const launches = await Promise.all(owned.map(async row => {
        const project = projectPublic(row);
        if (!project) return null;
        const days = await readStats(ctx.redis(), row.id, Date.now(), 14);
        const sum = list => list.reduce((all, day) => ({ views: all.views + day.views, visits: all.visits + day.visits, upvotes: all.upvotes + day.upvotes, comments: all.comments + day.comments }), { views: 0, visits: 0, upvotes: 0, comments: 0 });
        return { name: project.name, last_7_days: sum(days.slice(7)), the_7_before: sum(days.slice(0, 7)), by_day: days };
      }));
      return { launches: launches.filter(Boolean), note: 'Floor clicks and upvotes are in my_products.' };
    },
  },
  {
    name: 'my_profile', step: () => 'Reading your profile',
    description: 'The maker’s own public profile: name, headline, bio, what they are building, skills and which links are filled in.',
    schema: object({}),
    async run(ctx) {
      if (!ctx.user) throw new V2Error(401, 'Sign in so I can see your profile.');
      const profile = JSON.parse(await ctx.redis()(['GET', 'digivated:creator:profile:' + ctx.user.id]) || 'null');
      if (!isPublicProfile(profile)) return { exists: false };
      known(ctx, profile.website);
      return { exists: true, name: profile.name, handle: profile.handle || '', headline: profile.headline || '', bio: profile.bio || '', building: profile.building || '', skills: profile.skills || [], website: profile.website || '',
        has_photo: Boolean(profile.hasLogo), has_social: Boolean(profile.social || profile.socialLinks?.length), has_contact_email: Boolean(profile.email) };
    },
  },
  {
    name: 'read_website', step: ({ url }) => { try { return `Reading ${new URL(/^https?:/i.test(url) ? url : 'https://' + url).hostname.replace(/^www\./, '')}`; } catch { return 'Reading the page'; } },
    description: 'Reads one public web page: title, description, headings, buttons, links and text. It only opens addresses the maker gave, a Floor product’s own website, or a page linked from one already read. Read the page before writing or reviewing copy for it.',
    schema: object({ url: text('The full address.') }),
    async run(ctx, { url }) {
      if (!ctx.user) throw new V2Error(401, 'Sign in so I can read a website for you.');
      const wanted = urlField(/^https?:\/\//i.test(url || '') ? url : 'https://' + String(url || '').trim());
      const address = ctx.pages.get(pageKey(wanted));
      if (!address) throw new V2Error(403, 'That address was not given by the maker. Ask them for the link.');
      if (++ctx.reads > 6) throw new V2Error(429, 'Six pages is the limit for one question.');
      let site;
      try { site = await (ctx.readSite || readProjectSite)(address); }
      catch (error) { throw new V2Error(400, error.message || 'That page could not be read.'); }
      const page = readPage(site.html, site.url || address);
      for (const link of page.links) known(ctx, link.url);
      return page;
    },
  },
  {
    name: 'search_creators', step: () => 'Finding makers with related interests',
    description: 'Match public maker bios and headlines by topic, excluding the viewer. Shows links. Never assume availability or willingness to collaborate.',
    schema: object({ query: text('Specific topics or skills, or empty for recent makers.') }),
    async run(ctx, { query }) {
      const redis = ctx.redis();
      const ids = (await redis(['ZREVRANGE', 'digivated:creator:public', 0, 99]) || [])
        .filter(id => id !== ctx.user?.id && !UNLISTED_FROM_PEOPLE.has(id));
      const profiles = ids.length ? await redis(['MGET', ...ids.map(id => 'digivated:creator:profile:' + id)]) : [];
      const terms = line(query, 100).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
      const creators = profiles.flatMap((raw, i) => {
        let p;
        try { p = JSON.parse(raw); } catch { return []; }
        if (!isPublicProfile(p)) return [];
        const note = line([p.headline, p.bio].filter(Boolean).join(' '), 250);
        const score = terms.filter(t => (p.name + ' ' + note).toLowerCase().includes(t)).length;
        if (terms.length && !score) return [];
        const href = /^[\w-]{1,40}$/.test(p.handle || '') ? '/@' + p.handle : '/creator?id=' + encodeURIComponent(ids[i]);
        return [{ name: line(p.name, 60), note, href, score }];
      }).sort((a, b) => b.score - a.score).slice(0, 5);
      if (creators.length) card(ctx, { kind: 'links', title: 'Makers to meet', links: creators });
      return { creators };
    },
  },
  {
    name: 'search_threads', step: ({ query }) => query ? `Looking through Threads for “${line(query, 40)}”` : 'Looking through Threads',
    description: 'Finds maker discussions on Digivated. An empty query returns what people are talking about now.',
    schema: object({ query: text('One to four words, or empty.') }),
    async run(ctx, { query }) {
      const { threads } = await listThreads(ctx.redis(), { query: String(query || '').slice(0, 80) });
      return { threads: threads.slice(0, 8).map(item => ({ title: item.title, excerpt: item.excerpt, topic: item.forum, votes: item.votes, comments: item.comments, link: '/threads/' + item.slug })) };
    },
  },
  {
    name: 'find_tools', step: ({ need }) => `Finding tools for ${line(need, 40)}`,
    description: 'Finds free sites and tools in Digivated’s own directory for a job such as "submit to directories" or "make a demo video". The picks are shown to the maker as links.',
    schema: object({ need: text('The job, in a few words.') }),
    async run(ctx, { need }) {
      const picks = matchTools(line(need, 300), resourceGroups);
      if (picks.length) ctx.card({ kind: 'links', title: 'From the Digivated directory', links: picks.map(({ name, href, category }) => ({ name, href, note: category })) });
      return { shown_to_maker: picks.map(({ name, category }) => ({ name, category })) };
    },
  },
  {
    name: 'suggest_listing', step: ({ product: slug }) => `Writing the listing for ${line(slug, 40).replace(/-/g, ' ')}`,
    description: 'Prepares new wording for one of the maker’s own products. They see it next to the current wording and save it with one press. Pass the current text for anything you are not changing.',
    schema: object({ product: text('The slug of the maker’s own product.'), tagline: text('One plain line, at most 110 characters.'), description: text('Two or three short sentences, at most 500 characters.'), category: oneOf(CATEGORIES, 'The best fitting category.') }),
    async run(ctx, input) {
      const item = await own(ctx, input.product);
      const now = { tagline: item.tagline || '', description: item.description || '', category: item.category_slug || 'other' };
      const next = { tagline: line(input.tagline, 130) || now.tagline, description: clip(input.description, 1200) || now.description, category: CATEGORIES.includes(input.category) ? input.category : now.category };
      if (JSON.stringify(now) === JSON.stringify(next)) return { shown_to_maker: false, note: 'That is the same as the current wording.' };
      return card(ctx, { kind: 'listing', id: item.id, slug: item.slug, name: item.name, now, next });
    },
  },
  {
    name: 'suggest_launch', step: () => 'Filling in your launch form',
    description: 'Prepares the launch form for a product that is not on Digivated yet. Read its website first.',
    schema: object({ url: text('The product’s website.'), name: text('The product name, without a tagline.'), tagline: text('At most 110 characters.'), description: text('At most 500 characters.'), category: oneOf(CATEGORIES, 'The best fitting category.') }),
    async run(ctx, input) {
      const url = urlField(input.url);
      if (!ctx.pages.has(pageKey(url))) throw new V2Error(400, 'Ask for the product URL first.');
      if (!line(input.name, 70) || !line(input.tagline, 130)) throw new V2Error(400, 'Ask for the product name and tagline.');
      return card(ctx, { kind: 'launch', url, ...(ctx.launchLogo ? { logo: ctx.launchLogo } : {}), name: line(input.name, 70), tagline: line(input.tagline, 130), description: clip(input.description, 1200), category: CATEGORIES.includes(input.category) ? input.category : 'other' });
    },
  },
  {
    name: 'suggest_profile', step: () => 'Writing your profile',
    description: 'Prepares the maker’s public profile text. It opens in their profile form, where they check it and save. Never guess anything personal.',
    schema: object({ social: text('Maker-provided social profile URL or empty.'), github: text('Maker-provided GitHub profile URL or empty.'), linkedin: text('Maker-provided LinkedIn profile URL or empty.'), name: text('Confirmed maker name only, otherwise empty.'), url: text('Maker’s own confirmed website or empty.'), headline: text('What they do, at most 70 characters.'), bio: text('One or two sentences in the first person, at most 220 characters.'), building: text('What they are building now, at most 100 characters, or empty.'), skills: { type: 'array', items: { type: 'string' }, description: 'Up to five short skills, or empty.' } }),
    async run(ctx, input) {
      const url = input.url ? urlField(input.url) : '';
      if (url && !ctx.pages.has(pageKey(url))) throw new V2Error(400, 'Use a website the maker supplied or leave it empty.');
      const confirmed = key => {
        const link = input[key] && linksIn(input[key])[0];
        return link && ctx.supplied?.has(link) && link.length <= 300 ? link : '';
      };
      const github = confirmed('github'), linkedin = confirmed('linkedin');
      return card(ctx, { kind: 'profile', social: profileLink(confirmed('social')),
        github: /^https:\/\/(www\.)?github\.com\/[\w-]+\/?$/i.test(github) ? github : '',
        linkedin: /^https:\/\/(www\.)?linkedin\.com\/in\/[\w-]+\/?$/i.test(linkedin) ? linkedin : '',
        name: line(input.name, 60), url, headline: line(input.headline, 80), bio: line(input.bio, 240), building: line(input.building, 120), skills: (Array.isArray(input.skills) ? input.skills : []).map(skill => line(String(skill).replace(/,/g, ' '), 24)).filter(Boolean).slice(0, 5) });
    },
  },
  {
    name: 'suggest_thread', step: () => 'Drafting your thread',
    description: 'Prepares a post for Digivated Threads in the maker’s own voice. It opens in the composer, where they check it and post.',
    schema: object({ topic: oneOf(forums.map(forum => forum.slug), 'The topic.'), title: text('8 to 90 characters.'), body: text('Short paragraphs, at most 1200 characters, ending with one question that is easy to answer.') }),
    async run(ctx, input) {
      return card(ctx, { kind: 'thread', forum: forumBySlug[input.topic] ? input.topic : 'general', title: line(input.title, THREAD_TITLE_MAX), body: clip(input.body, 3900) });
    },
  },
  {
    name: 'share_drafts', step: ({ drafts }) => `Writing ${Array.isArray(drafts) && drafts.length === 1 ? 'your draft' : 'your drafts'}`,
    description: 'Shows finished text the maker can edit and copy: launch posts for X, LinkedIn or Reddit, emails, page titles, replies, headlines. Use one draft per piece. Keep X posts under 270 characters.',
    schema: object({ drafts: { type: 'array', items: object({ label: text('What it is, such as "X", "Reddit" or "Page title".'), text: text('The finished text.') }), description: 'One to six drafts.' } }),
    async run(ctx, { drafts }) {
      const clean = (Array.isArray(drafts) ? drafts : []).slice(0, 6).map(draft => ({ label: line(draft?.label, 40) || 'Draft', text: clip(draft?.text, 4000) })).filter(draft => draft.text);
      if (!clean.length) throw new V2Error(400, 'There was no text in those drafts.');
      return card(ctx, { kind: 'drafts', drafts: clean });
    },
  },
  {
    name: 'offer_page', step: () => 'Finding the right page', quiet: true,
    description: 'Shows a button to one page of Digivated when that is the natural next step.',
    schema: object({ page: oneOf(Object.keys(PAGES), 'The page.') }),
    async run(ctx, { page }) {
      if (!Object.hasOwn(PAGES, page)) throw new V2Error(400, 'Choose a page from the list.');
      return card(ctx, { kind: 'page', href: page, label: PAGES[page] });
    },
  },
];

export const toolByName = new Map(TOOLS.map(tool => [tool.name, tool]));
