import {period} from './desk-window.js';
import {buildCampaignUrl} from './campaign-link.js';
let signalId=0;
async function signals(days){
 const ticket=++signalId,host=$('signals');
 host.textContent='Reading launch activity…';
 try{
  const {items}=await request('?action=launch-signals');
  if(ticket!==signalId)return;
  const end=Date.now(),start=end-days*86400000;
  const within=d=>Date.parse(d)>=start&&Date.parse(d)<=end;
  const added=items.filter(x=>within(x.created_at)),live=items.filter(x=>within(x.launched_at)),waiting=items.filter(x=>x.status==='queued');
  host.replaceChildren();
  const text=document.createElement('p');text.textContent='Launch activity   /   Rolling '+days+' days through today';host.append(text);
  for(const [label,value] of [['Submissions',added.length],['Submitting makers',new Set(added.map(x=>x.user_id)).size],['Launched',live.length],['Queued now',waiting.length]]){
   const tile=document.createElement('div'),n=document.createElement('strong');n.textContent=format(value);tile.append(n,label);host.append(tile);
  }
  const insight=document.createElement('p');
  const picks=live.filter(x=>x.status==='active').sort((a,b)=>b.outbound_clicks-a.outbound_clicks);
  insight.textContent=picks[0]?.outbound_clicks>0?picks[0].name+' leads recent live launches with '+format(picks[0].outbound_clicks)+' outbound clicks since launch.':'Open the launch desk to review the current queue.';
  const link=document.createElement('a');link.href='/admin#wall';link.textContent='Launch desk ↗';insight.append('  ',link);host.append(insight);
 }catch{if(ticket===signalId)host.textContent='Launch data unavailable. Refresh to try again.';}
}
const $ = id => document.getElementById(id);
const format = value => new Intl.NumberFormat().format(value || 0);
const money = value => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(value || 0);
const qualityText = item => [
  item.engagedSessions == null ? '' : format(item.engagedSessions) + ' engaged',
  format(item.signups) + ' signups',
  format(item.launches) + ' launches',
  format(item.checkouts) + ' checkouts',
  format(item.purchases) + ' purchases',
  money(item.revenue) + ' revenue',
].filter(Boolean).join(' · ');
const labels = {
  project_open: 'Project opens', project_site_visit: 'Project website visits',
  project_feedback_open: 'Feedback opened', project_submit: 'Projects submitted',
  membership_checkout: 'Checkout clicks', membership_verified: 'Pro verified',
  news_category_select: 'News category choices', creator_post_publish: 'Creator posts',
  creator_reply_publish: 'Creator replies', launch_submit: 'Launches submitted',
  signup_complete: 'Signups completed', login_complete: 'Logins completed',
  checkout_started: 'Checkouts started', purchase: 'Purchases',
  news_story_open: 'News stories opened', news_story_share: 'News shares',
  news_stock_select: 'News stock selections', ai_referral: 'AI referrals',
  review_complete: 'Reviews completed', project_feedback_complete: 'Project feedback completed',
  badge_verified: 'Badges verified', badge_code_copied: 'Badge code copied',
  referral_visitor: 'Referral visitors counted', sponsor_click: 'Sponsor clicks',
  queue_joined: 'Free queue joined', launch_live: 'Launches live',
  launch_live_seen: 'Queued launches seen live', boost_used: 'Boosts used',
  discovery_streak_complete: 'Discovery streak days completed',
};
let csrf = '';
let report;
let reportDays = 28;
let detailRequest = 0;
let sourceLimit = 8;
let sourceButton;
let campaignRequest = 0;

const dateLabel = value => new Date(value + 'T12:00:00Z').toLocaleDateString(undefined, {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});
const signed = new Intl.NumberFormat(undefined, { signDisplay: 'always' });
const percent = new Intl.NumberFormat(undefined, { style: 'percent', signDisplay: 'always', maximumFractionDigits: 1 });

function changeLabel(value, previous) {
  const node = document.createElement('small');
  node.className = 'analytics-change';
  if (previous == null) {
    node.textContent = 'Comparison unavailable';
    return node;
  }
  const delta = value - previous;
  node.dataset.direction = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  node.textContent = delta === 0 ? 'No change' : previous === 0 ? `${signed.format(delta)} · New` :
    `${signed.format(delta)} (${percent.format(delta / previous)})`;
  node.title = `${format(previous)} in the previous period`;
  return node;
}


async function request(path = '') {
  const response = await fetch('/api/admin' + path, { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(20000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Analytics could not be loaded.');
  return data;
}
function row(label, value, previous, onSelect, share, detail = '') {
  const item = document.createElement('div'); item.className = 'analytics-row';
  const name = document.createElement(onSelect ? 'button' : 'span');
  name.textContent = label;
  if (onSelect) {
    name.type = 'button';
    name.className = 'analytics-source-link';
    name.addEventListener('click', () => onSelect(name));
  }
  const number = document.createElement('strong'); number.textContent = format(value);
  const values = document.createElement('div');
  values.className = 'analytics-row-values';
  values.append(number);
  if (previous !== undefined) values.append(changeLabel(value, previous));
  item.append(name, values);
  if (detail) {
    const quality = document.createElement('small');
    quality.className = 'analytics-quality';
    quality.textContent = detail;
    item.append(quality);
  }
  if (Number.isFinite(share)) {
    const bar = document.createElement('div');
    bar.className = 'analytics-source-share';
    bar.style.setProperty('--share', Math.max(0, Math.min(100, share)) + '%');
    bar.setAttribute('aria-label', `${share.toFixed(1)}% of sessions`);
    bar.title = bar.getAttribute('aria-label');
    item.append(bar);
  }
  return item;
}
function list(id, items, key, value, empty) {
  const container = $(id); container.replaceChildren();
  if (!items.length) { const note = document.createElement('p'); note.className = 'analytics-empty'; note.textContent = empty; container.append(note); return; }
  for (const item of items) container.append(row(item[key], item[value], item.previous));
}
function renderSources() {
  const items = [...(report?.sources || [])];
  if ($('analytics-source-order').value === 'change') {
    const movement = item => item.previous == null ? -1 : Math.abs(item.sessions - item.previous);
    items.sort((a, b) => movement(b) - movement(a));
  }
  const container = $('analytics-sources');
  if (!items.length) list('analytics-sources', [], '', '', 'No traffic-source data in this period.');
  else container.replaceChildren(...items.slice(0, sourceLimit).map(item => row(
    item.label, item.sessions, item.previous, button => openSource(item.label, button),
    report.totals.sessions ? 100 * item.sessions / report.totals.sessions : 0,
    qualityText(item),
  )));
  $('analytics-more-sources').hidden = sourceLimit >= items.length;
}

function closeSource(restoreFocus = false) {
  detailRequest++;
  $('analytics-source-detail').hidden = true;
  if (restoreFocus) sourceButton?.focus();
}

async function openSource(source, button) {
  const current = ++detailRequest;
  sourceButton = button;
  $('analytics-source-detail').hidden = false;
  $('analytics-source-title').textContent = source;
  $('analytics-source-title').focus();
  $('analytics-source-status').textContent = 'Loading source details…';
  $('analytics-landing-pages').replaceChildren();
  $('analytics-source-events').replaceChildren();
  try {
    const data = await request('?action=analytics&' + new URLSearchParams({ days: reportDays, source }));
    if (current !== detailRequest) return;
    if (data.status !== 'ready') throw new Error('Source details are temporarily unavailable.');
    list('analytics-landing-pages', data.landingPages, 'path', 'sessions', 'No landing pages recorded for this source.');
    list('analytics-source-events', data.actions.map(item => ({
      ...item,
      label: (labels[item.name] || item.name) + (item.name === 'purchase' && item.revenue ? ' · ' + money(item.revenue) : ''),
    })), 'label', 'count', 'No tracked actions recorded for this source.');
    $('analytics-source-status').textContent = data.quality ? qualityText(data.quality) : '';
  } catch (error) {
    if (current === detailRequest) $('analytics-source-status').textContent = error.message;
  }
}

function render(data) {
  const actions = data.actions || [];
  const metrics = $('analytics-metrics'); metrics.replaceChildren();
  for (const [name, value, previous] of [
    ['Active users', data.totals.activeUsers, data.previousTotals?.activeUsers ?? null], ['Sessions', data.totals.sessions, data.previousTotals?.sessions ?? null],
    ['Page views', data.totals.pageViews, data.previousTotals?.pageViews ?? null], ['Tracked actions', actions.reduce((sum, item) => sum + item.count, 0)],
  ]) {
    const card = document.createElement('div'); card.className = 'analytics-metric';
    const label = document.createElement('span'); label.textContent = name;
    const number = document.createElement('strong'); number.textContent = format(value);
    card.append(label, number);
    if (previous !== undefined) card.append(changeLabel(value, previous));
    metrics.append(card);
  }
  const trend = $('analytics-trend'); trend.replaceChildren();
  const days = data.trend || [], max = Math.max(1, ...days.map(day => day.users));
  $('day-detail').textContent=days.length?'':'No daily activity returned.';
  for (const day of days) {
    const item = document.createElement('li');
    const date = `${day.date.slice(0, 4)}-${day.date.slice(4, 6)}-${day.date.slice(6)}`;
    item.title = `${date}: ${format(day.users)} active users`;
    item.setAttribute('aria-label', item.title);
    const bar = document.createElement('span'); bar.style.height = `${Math.max(day.users ? 5 : 1, day.users / max * 100)}%`;
    item.append(bar); trend.append(item);
    item.tabIndex=0;item.setAttribute('role','button');
    const select=()=>{
      for(const child of trend.children)child.setAttribute('aria-pressed',String(child===item));
      $('day-detail').textContent=date+'   /   '+format(day.users)+' active users   /   '+format(day.sessions)+' sessions';
    };
    item.onclick=select;item.onfocus=select;item.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select();}};
    if(day===days.at(-1))select();
  }
  list('analytics-events', actions.map(item => ({...item, label: labels[item.name] || item.name})), 'label', 'count', 'No product actions recorded in this period.');
  renderSources();
  list('analytics-pages', data.pages || [], 'path', 'views', 'No page-view data yet.');
  const dates = data.dates;
  $('analytics-period').textContent = dates
    ? `${dateLabel(dates.start)} to ${dateLabel(dates.end)} vs. ${dateLabel(dates.previousStart)} to ${dateLabel(dates.previousEnd)} · GA4`
    : `${data.period} vs. preceding period · GA4`;
}
async function load() {
  const button = $('analytics-refresh');
  if (button.disabled) return;
  const days = $('analytics-days');
  button.disabled = days.disabled = true;
  void signals(Number(days.value));
  closeSource();
  $('analytics-metrics').hidden = true;
  $('analytics-reports').hidden = true;
  $('analytics-status').textContent = 'Loading Google Analytics…';
  try {
    const data = await request('?action=analytics&days=' + days.value);
    if (data.status !== 'ready') {
      $('analytics-status').textContent = data.status === 'unconfigured'
        ? 'GA4 reporting credentials are not configured for this deployment.'
        : 'Google Analytics is temporarily unavailable. Try refreshing shortly.';
      return;
    }
    report = data;
    reportDays = Number(days.value);
    sourceLimit = 8;
    render(data);
    $('analytics-metrics').hidden = false;
    $('analytics-reports').hidden = false;
    $('analytics-status').textContent = '';
  } catch (error) { $('analytics-status').textContent = error.name === 'TimeoutError' ? 'Google Analytics timed out. Try again.' : error.message; }
  finally { button.disabled = days.disabled = false; }
}

$('analytics-campaign-builder').addEventListener('submit', event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const url = buildCampaignUrl({
    destination: String(form.get('destination') || '/'),
    source: String(form.get('source') || ''),
    medium: String(form.get('medium') || ''),
    campaign: String(form.get('campaign') || ''),
    content: String(form.get('content') || ''),
  });
  const output = $('analytics-campaign-url');
  if (!url) {
    output.value = '';
    $('analytics-campaign-output').hidden = true;
    $('analytics-campaign-status').textContent = 'Use plain lowercase labels with letters, numbers, underscores, dots or hyphens. No names or email addresses.';
    return;
  }
  $('analytics-campaign-status').textContent = '';
  output.value = url;
  $('analytics-campaign-output').hidden = false;
  output.focus();
  output.select();
});
$('analytics-load-campaigns').addEventListener('click', async () => {
  const button = $('analytics-load-campaigns');
  const current = ++campaignRequest;
  const status = $('analytics-campaign-status');
  button.disabled = true;
  status.textContent = 'Loading campaign quality…';
  $('analytics-campaign-rows').replaceChildren();
  try {
    const data = await request('?action=analytics&view=campaigns&days=' + $('analytics-days').value);
    if (current !== campaignRequest) return;
    if (data.status !== 'ready') throw new Error('Campaign reporting is temporarily unavailable.');
    const campaigns = data.campaigns;
    const container = $('analytics-campaign-rows');
    if (!campaigns.length) list('analytics-campaign-rows', [], '', '', 'No tagged campaign sessions in this period.');
    else container.replaceChildren(...campaigns.map(item => row(
      [item.campaign, item.source + ' / ' + item.medium, item.placement]
        .filter(value => value && value !== '(not set)').join(' · '),
      item.sessions, undefined, null, undefined, qualityText(item),
    )));
    status.textContent = 'Session attributed quality in the selected date range' +
      (data.qualityComplete === false ? '. GA thresholding or row limits may hide some actions.' : '');
  } catch (error) {
    if (current === campaignRequest) status.textContent = error.message;
  } finally { if (current === campaignRequest) button.disabled = false; }
});

$('analytics-refresh').addEventListener('click', load);
$('analytics-days').addEventListener('change', () => {
  campaignRequest++;
  $('analytics-campaign-status').textContent = '';
  $('analytics-campaign-rows').replaceChildren();
  $('analytics-load-campaigns').disabled = false;
  load();
});
$('analytics-close-source').addEventListener('click', () => closeSource(true));
$('analytics-source-order').addEventListener('change', () => { closeSource(); sourceLimit = 8; renderSources(); });
$('analytics-more-sources').addEventListener('click', () => { closeSource(); sourceLimit += 12; renderSources(); });
$('owner-logout').addEventListener('click', async () => {
  try {
    await fetch('/api/admin', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Admin-CSRF': csrf }, body: JSON.stringify({action: 'logout'}) });
  } finally { location.href = '/admin'; }
});
(async () => {
  try {
    const session = await request();
    csrf = session.csrf;
    if (!csrf) throw new Error('Sign in to your owner dashboard first.');
    $('analytics-signin').hidden = true;
    $('analytics-page').hidden = false;
    $('owner-logout').hidden = false;
    $('analytics-days').value=String(period());await load();
  } catch (error) { $('analytics-signin-status').textContent = error.message || 'Sign in to your owner dashboard first.'; }
})();
