import { discoverySources } from '../../../lib/discovery-sources.mjs';
// Numbers: what the site's own records show each day, then what visitors do according to Google Analytics.
import { act, api, ask, busy, data, day, el, empty, figure, head, money, num, panel, plural, say, waiting, watch, words } from '../core.js';
import { bars, columns } from '../charts.js';
import { copy } from '../product.js';
import { buildCampaignUrl, CAMPAIGN_MEDIUMS } from '../../campaign-link.js';

const labels = {
  project_open: 'Products opened', project_site_visit: 'Product websites visited', project_feedback_open: 'Feedback opened', project_submit: 'Projects submitted', membership_checkout: 'Checkout clicks', membership_verified: 'Pro verified',
  news_category_select: 'News topics chosen', creator_post_publish: 'Posts published', creator_reply_publish: 'Replies published', launch_submit: 'Launches submitted', signup_complete: 'Sign-ups finished', login_complete: 'Sign-ins finished',
  checkout_started: 'Checkouts started', purchase: 'Purchases', news_story_open: 'News stories opened', news_story_share: 'News stories shared', news_stock_select: 'Stocks chosen in News', ai_referral: 'Visits from AI assistants',
  review_complete: 'Reviews finished', project_feedback_complete: 'Feedback finished', badge_verified: 'Badges verified', badge_code_copied: 'Badge code copied', referral_visitor: 'Referred visitors counted', sponsor_click: 'Sponsor clicks',
  queue_joined: 'Joined the free queue', launch_live: 'Launches live', launch_live_seen: 'Queued launches seen live', boost_used: 'Boosts used', discovery_streak_complete: 'Discovery streak days',
};
const series = { clicks: ['Clicks to makers', value => plural(value, 'click')], joined: ['People joined', value => plural(value, 'person', 'people')], submitted: ['Products sent in', value => plural(value, 'product')], launched: ['Products launched', value => plural(value, 'launch', 'launches')], points: ['Points earned', value => plural(value, 'point')], cents: ['Money in', money] };
const spans = [['7', '7 days'], ['28', '28 days'], ['90', '90 days']];
const state = { series: 'clicks', span: '28' };
const change = (now, before) => before === null || before === undefined ? '' : now === before ? 'Same as before' : before === 0 ? 'New' : `${now > before ? 'Up' : 'Down'} ${Math.abs(Math.round((now - before) / before * 100))}% from ${num(before)}`;
const quality = item => [item.signups && plural(item.signups, 'sign-up'), item.launches && plural(item.launches, 'launch', 'launches'), item.purchases && `${plural(item.purchases, 'purchase')}, ${money(item.revenue * 100)}`].filter(Boolean).join(', ');

export async function campaignLink() {
  const answer = await ask({ title: 'Make a tracked link', text: 'Visits through it show up under Campaigns. Don’t put names or emails in it.', yes: 'Make the link', fields: [
    { label: 'Goes to', name: 'destination', options: [['/', 'Home'], ['/categories', 'Products'], ['/launch', 'Launch a product'], ['/news', 'News'], ['/about', 'About']] }, { label: 'Where you’ll share it', name: 'source', placeholder: 'x', maxlength: 80, required: true },
    { label: 'Kind of place', name: 'medium', options: CAMPAIGN_MEDIUMS.map(value => [value, value.replace(/^./, letter => letter.toUpperCase())]) }, { label: 'Campaign', name: 'campaign', placeholder: 'january_launches', maxlength: 80, required: true }, { label: 'Which post or spot, if there are several', name: 'content', maxlength: 80 }] });
  if (!answer) return;
  const url = buildCampaignUrl(answer);
  if (!url) { say('Use letters, numbers, dots, dashes or underscores in each part.', { bad: true }); return; }
  await copy(url);
}

export function open(root, { params = {} } = {}) {
  if (Object.hasOwn(series, params.series)) state.series = params.series;
  const own = el('div'), web = el('div');
  let ticket = 0;
  const picks = words('Which number', Object.entries(series).map(([value, [label]]) => [value, label]), state.series, value => { state.series = value; picks.redraw(Object.entries(series).map(([key, [label]]) => [key, label]), value); picks.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true }); draw(); });
  const span = words('How far back', spans, state.span, value => { state.span = value; span.redraw(spans, value); read(); });
  root.append(head('Numbers', null, el('button', { type: 'button', class: 'loud', onclick: event => busy(event.currentTarget, campaignLink) }, 'Make a tracked link')),
    el('section', { class: 'panel' }, el('h2', null, 'Daily activity'), picks, own), el('div', { class: 'tools' }, el('h2', null, 'Visitors'), el('div', { class: 'tools-ends' }, span)), web);

  function draw() {
    const wait = waiting('pulse');
    const [label, tell] = series[state.series];
    own.replaceChildren(wait || columns(`${label} · ${plural(data.pulse.days.length, 'day')}`, data.pulse.days.map(item => ({ label: day(item.day), value: Number(item[state.series]), detail: tell(Number(item[state.series])) })), state.series === 'cents' ? money : num));
  }
  async function read() {
    const mine = ++ticket;
    web.replaceChildren(el('div', { class: 'loading' }, el('i'), el('i'), el('i')));
    let report, campaigns = null;
    try { [report, campaigns] = await Promise.all([api('action=analytics&days=' + state.span), api('action=analytics&view=campaigns&days=' + state.span).catch(() => null)]); }
    catch (error) { if (mine === ticket) web.replaceChildren(empty('Google Analytics didn’t answer', error.message), act('Try again', read)); return; }
    if (mine !== ticket) return;
    if (report.status !== 'ready') { web.replaceChildren(empty('Google Analytics isn’t connected', 'The figures above still come from your own records.')); return; }
    const { totals, previousTotals: before, trend } = report;
    const at = value => day(value.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'));
    const found = el('div');
    const source = async item => {
      found.replaceChildren(el('div', { class: 'loading' }, el('i'), el('i')));
      found.scrollIntoView({ block: 'nearest' });
      try {
        const detail = await api(`action=analytics&days=${state.span}&source=${encodeURIComponent(item.label)}`);
        if (mine !== ticket) return;
        found.replaceChildren(el('h3', null, `From ${item.label}`), el('div', { class: 'halves' }, el('div', null, el('h4', null, 'Pages they land on'), bars((detail.landingPages || []).map(page => ({ name: page.path, value: page.sessions })))), el('div', null, el('h4', null, 'What they do'), bars((detail.actions || []).map(action => ({ name: labels[action.name] || action.name, value: action.count }))))), act('Close', () => found.replaceChildren()));
      } catch (error) { found.replaceChildren(empty('This didn’t load', error.message)); }
    };
    const discovery = discoverySources(report.sources);
    const channels = (title, rows) => panel(title, rows.length
      ? bars(rows.slice(0, 5).map(item => ({ name: item.label, value: item.sessions, note: quality(item), run: () => source(item) })))
      : el('p', { class: 'quiet' }, 'No matching sources in this report.'));
    web.replaceChildren(
      el('div', { class: 'figures is-big' }, figure('People', num(totals.activeUsers), change(totals.activeUsers, before?.activeUsers)), figure('Visits', num(totals.sessions), change(totals.sessions, before?.sessions)), figure('Pages seen', num(totals.pageViews), change(totals.pageViews, before?.pageViews))),
      panel(null, columns('People each day', trend.map(item => ({ label: at(item.date), value: item.users, detail: `${plural(item.users, 'person', 'people')}, ${plural(item.sessions, 'visit')}` })))),
      el('details', null, el('summary', null, 'Search and AI referrals'),
        el('p', { class: 'quiet' }, 'Top sources by visits. Choose a source to see landing pages and actions. Mentions without a click are invisible here.'),
        el('div', { class: 'halves' }, channels('Organic search', discovery.search), channels('AI referrals', discovery.ai))),
      el('div', { class: 'halves' }, panel('Where they come from', bars(report.sources.map(item => ({ name: item.label, value: item.sessions, note: quality(item), run: () => source(item) })))), panel('What they do', bars(report.actions.map(item => ({ name: labels[item.name] || item.name, value: item.count, note: change(item.count, item.previous) }))))), found,
      el('div', { class: 'halves' }, panel('Most seen pages', bars(report.pages.map(item => ({ name: item.path, value: item.views, note: change(item.views, item.previous) })))),
        panel('Campaigns', campaigns?.status === 'ready' ? bars((campaigns.campaigns || []).map(item => ({ name: item.campaign, value: item.sessions, note: [[item.source, item.medium, item.placement].filter(value => value && value !== '(not set)').join(', '), quality(item)].filter(Boolean).join('. ') })), { empty: 'No visits through tracked links yet.' }) : el('p', { class: 'quiet' }, 'Campaigns didn’t load.'))),
      el('p', { class: 'quiet' }, 'Google Analytics only counts visitors who allow it, so treat these as a guide. Money and accounts above are exact.'));
  }
  draw(); read();
  const stop = watch(name => { if (name === 'pulse') draw(); });
  return () => { ticket++; stop(); };
}
