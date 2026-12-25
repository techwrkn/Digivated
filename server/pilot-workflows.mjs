import { linksIn, clip } from './agent-tools.mjs';
import { askClaude, runHelper } from './helper.mjs';
import { readiness } from '../src/lib/pilot-readiness.mjs';

function campaign(item) {
  const { name, tagline, website } = item;
  return [
    { label: 'X', text: clip(name + ' — ' + tagline, 220) + '\n' + website },
    { label: 'LinkedIn', text: `I’m working on ${name}.\n\n${item.description || tagline}\n\nWhat would you want to see in a demo? ${website}` },
    { label: 'Reddit', text: `Feedback wanted on ${name}\n\n${tagline}\n\nDoes the first screen make it clear who this helps? What would you change? ${website}` },
    { label: 'Outreach email', text: `Subject: Could you try ${name}?\n\nHi,\n\nI’m looking for feedback on ${name}. ${tagline}\n\nWould you try it and tell me where you got stuck? ${website}\n\nThanks!` },
  ];
}

function week(item) {
  return [
    'Check the listing and test ' + item.website + ' on mobile.',
    'Record a short demo that shows the result promised in your tagline.',
    'Share the demo on X with your Digivated referral link once live.',
    'Send the feedback email to a few people who have agreed to test.',
    'Share the build story on LinkedIn and answer questions.',
    'Ask for feedback in a relevant community that allows it.',
    'Compare visits and clicks in Analytics. Revise the headline using the feedback.',
  ].map((step, i) => (i + 1) + '. ' + step).join('\n');
}

async function bundle(ctx, use, url) {
  if (!url) return 'Send the product URL for your launch kit. I’ll prepare a listing, maker profile, campaign and seven-day plan.';
  const id = ++ctx.steps;
  ctx.emit({ type: 'step', id, text: 'Reading your site and preparing the launch kit' });
  let item, kit;
  try {
    item = await runHelper({ task: 'listing', url }, {
      readSite: ctx.readSite, readImage: ctx.readImage,
      async ask(_task, page) {
        kit = await askClaude('kit', page, ctx.env);
        return kit?.listing;
      },
    });
  } catch (error) {
    ctx.emit({ type: 'step', id, ok: false });
    return error.message;
  }
  ctx.emit({ type: 'step', id, ok: true });
  // Only the server's image reader can supply this preview. Keep history small.
  if (item.logo && item.logo.length <= 120000) ctx.launchLogo = item.logo;
  const result = await use('suggest_launch', { ...item, url });
  if (result.error) return result.error;
  const profile = await use('my_profile', {});
  await use('suggest_profile', {
    name: profile.name, url: profile.website || url, headline: profile.headline || kit?.profile?.headline || 'Building ' + item.name,
    building: item.name, bio: profile.bio || kit?.profile?.bio || 'I’m building ' + item.name + '. ' + item.tagline, skills: profile.skills?.length ? profile.skills : kit?.profile?.skills,
  });
  item.website = url;
  const drafts = campaign(item).map(draft => {
    const copy = draft.label === 'Outreach email' ? kit?.email : kit?.posts?.[draft.label];
    return copy && linksIn(copy).every(link => linksIn(url).includes(link)) ? { label: draft.label, text: copy } : draft;
  });
  await use('share_drafts', { drafts });
  const plan = kit?.days?.length === 7 ? kit.days.map((day, i) => (i + 1) + '. ' + clip(day, 200)).join('\n') : week(item);
  return '**Seven days for ' + item.name + '**\n\n' + plan + '\n\nReview your profile and launch below. The free review checks for a logo. Nothing has been published or sent.';
}

// These workflows also work when the conversational model is unavailable.
export async function workflow(ctx, turns, use, basic) {
  const ask = turns.at(-1).text;
  const prior = turns.slice(0, -1).findLast(t => t.role === 'user')?.text || '';
  const links = linksIn(ask);
  const kit = /launch kit|prepare everything for my (next )?launch|one.link onboarding/i;
  const bareLink = links.length === 1 && links[0] === (/^https?:/i.test(ask) ? ask : 'https://' + ask);
  const wantsKit = (bareLink && turns.length === 1 && !ctx.page.includes('profile') && !ctx.page.startsWith('/tools')) || kit.test(ask) || (links.length && kit.test(prior) && ask.split(/\s+/).length < 6);
  const optimize = /optimi[sz]e all my listings/i.test(ask);
  const daily = /what should i do today|daily (brief|plan)|launch readiness/i.test(ask);
  const discover = /find creators|discover (products|makers)|find collaborators/i.test(ask);
  const compare = /compare|competitor/i.test(ask) && ctx.page?.startsWith('/p/');
  const marketing = /marketing campaign|launch campaign/i.test(ask);
  if (!wantsKit && !optimize && !((daily || discover || compare || marketing) && basic)) return;
  if (!ctx.user && !discover) return 'Sign in to use your own products and profile. Then ask me again.';
  if (wantsKit) return bundle(ctx, use, links[0]);
  const { products = [], error } = ctx.user ? await use('my_products', {}) : {};
  const item = products.find(p => ask.toLowerCase().includes(p.name.toLowerCase())) ||
    products.find(p => p.slug === ctx.preference?.product) || products.find(p => p.status === 'active') || products[0];
  if (discover) {
    const query = ask.split(/\b(?:for|about|in|who)\b/i)[1]?.trim() || ctx.preference?.interests || item?.category || '';
    const people = await use('search_creators', { query });
    const found = query ? await use('search_products', { query }) : await use('floor_standings', { board: 'today' });
    const talk = await use('search_threads', { query });
    const picks = (found.products || []).filter(p => !products.some(mine => mine.slug === p.slug)).slice(0, 4);
    const links = [...picks.map(p => ({ name: p.name, href: '/p/' + p.slug, note: p.tagline })),
      ...(talk.threads || []).slice(0, 3).map(t => ({ name: t.title, href: t.link, note: t.topic }))];
    if (links.length) ctx.card({ kind: 'links', title: 'Products and discussions', links });
    return links.length || people.creators?.length ? 'Explore these public matches' + (query ? ' for ' + query : '') + '.' : 'No matches came back. Try one topic, like design.';
  }
  if (error) return error;
  if (compare && !item) {
    const other = await use('product_details', { slug: ctx.page.split('/')[2] });
    return other.error || other.name + ' — ' + other.tagline + '. Send your own product link to compare it with this listing.';
  }
  if (!item) {
    await use('offer_page', { page: '/submit' });
    return 'You have no active or queued listings. Send a product link with “Prepare my launch kit” to start.';
  }
  if (optimize) {
    const outcomes = [];
    for (const product of products) {
      if (ctx.now() > ctx.deadline - 12000 || ctx.signal.aborted) { outcomes.push('Time ran out. Ask about any remaining product by name.'); break; }
      try {
        const draft = await runHelper({ task: 'listing', url: product.website }, { readSite: ctx.readSite, env: ctx.env, readImage: async () => null });
        const result = await use('suggest_listing', { ...draft, product: product.slug });
        outcomes.push(product.name + ' — ' + (result.error || (result.shown_to_maker ? 'review the suggested changes' : 'no changes needed')));
      } catch { outcomes.push(product.name + ' — could not read the website'); }
    }
    return outcomes.join('\n\n');
  }
  if (marketing) {
    await use('share_drafts', { drafts: campaign(item) });
    return week(item);
  }
  if (compare) {
    const other = await use('product_details', { slug: ctx.page.split('/')[2] });
    if (other.error) return other.error;
    const line = p => p.name + ' — ' + p.tagline + ' (' + p.points_all_time + ' points, ' + p.upvotes + ' upvotes)';
    return [line(item), line(other), 'Point gap: ' + Math.abs(other.points_all_time - item.points_all_time) + '. Compare the audiences and make the outcome specific in your tagline.'].join('\n\n');
  }
  const report = readiness(item);
  const lines = [item.name + ' — ' + report.score + '% listing completeness. ' + report.missing.join('. '),
    item.clicks_to_site + ' website clicks and ' + item.upvotes + ' upvotes.'];
  const traffic = await use('my_traffic', {});
  const stats = traffic.launches?.find(row => row.name === item.name);
  if (stats) lines.push('Website visits this week: ' + stats.last_7_days.visits + ', compared with ' + stats.the_7_before.visits + ' the previous week.');
  const preferredRank = Number(/(?:top\s*|#)(\d{1,2})/i.exec(ctx.preference?.goal || '')?.[1]);
  if (item.status === 'active' && item.rank > 1) {
    const target = preferredRank > 0 && preferredRank < item.rank && preferredRank <= 50 ? preferredRank : Math.min(50, item.rank - 1);
    const goal = await use('plan_climb', { product: item.slug, target });
    if (goal.points_needed) lines.push('For #' + target + ', to pass ' + goal.now_held_by + ' you need ' + goal.points_needed + ' more points.');
  }
  lines.push(item.status === 'queued' ? 'Prepare your posts before launch.' : item.points_by_source.badge ? 'Share your referral link with a demo today.' : 'Verify the badge on your website for 30 conditional points.');
  await use('offer_page', { page: '/dashboard?tab=analytics' });
  return lines.join('\n\n');
}
