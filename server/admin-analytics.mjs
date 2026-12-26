import { analyticsToken } from './visitors.mjs';

const productEvents = [
  'project_open', 'project_site_visit', 'project_feedback_open', 'project_submit',
  'membership_checkout', 'membership_verified', 'news_category_select',
  'creator_post_publish', 'creator_reply_publish', 'launch_submit', 'signup_complete',
  'login_complete', 'checkout_started', 'purchase', 'news_story_open',
  'news_story_share', 'news_stock_select', 'ai_referral',
  'review_complete', 'project_feedback_complete', 'badge_verified', 'badge_code_copied',
  'referral_visitor', 'sponsor_click', 'queue_joined', 'launch_live', 'launch_live_seen',
  'boost_used', 'discovery_streak_complete',
];
// Source quality is session attributed in GA. Event counts and purchase
// revenue are read in separate reports with the same session dimensions and
// joined by those dimensions, so sessions are never multiplied by events.
const qualityEvents = ['signup_complete', 'launch_submit', 'checkout_started', 'purchase'];
const qualityFilter = { filter: { fieldName: 'eventName', inListFilter: { values: qualityEvents } } };
const emptyQuality = () => ({ signups: 0, launches: 0, checkouts: 0, purchases: 0, revenue: 0 });
export const analyticsPeriods = [7, 14, 21, 28, 30, 90];
const metric = name => ({ name });
const dimension = name => ({ name });
const count = value => {
  const n = Number(value ?? 0);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
};
const money = value => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
};
const reportComplete = report => !report?.metadata?.subjectToThresholding &&
  !report?.metadata?.dataLossFromOtherRow &&
  Number(report?.rowCount ?? (report?.rows || []).length) <= (report?.rows || []).length;
function addQuality(target, eventName, eventCount, revenue) {
  if (eventName === 'signup_complete') target.signups += count(eventCount);
  if (eventName === 'launch_submit') target.launches += count(eventCount);
  if (eventName === 'checkout_started') target.checkouts += count(eventCount);
  if (eventName === 'purchase') {
    target.purchases += count(eventCount);
    target.revenue = Math.round((target.revenue + money(revenue)) * 100) / 100;
  }
}
const rows = (report, limit = 500) => (report?.rows || []).slice(0, limit);
const ranked = name => [{ metric: { metricName: name }, desc: true }];
const eventFilter = { filter: { fieldName: 'eventName', inListFilter: { values: productEvents } } };
const totalsFrom = row => {
  const values = row?.metricValues || [];
  return { activeUsers: count(values[0]?.value), sessions: count(values[1]?.value), pageViews: count(values[2]?.value) };
};

function comparisonRows(report, labelDimension, metricKey) {
  const headers = report.dimensionHeaders || [];
  const rangeIndex = headers.findIndex(header => header.name === 'dateRange');
  const labelIndex = headers.findIndex(header => header.name === labelDimension);
  if (rangeIndex < 0 || labelIndex < 0) return [];
  const entries = rows(report);
  const complete = !report.metadata?.subjectToThresholding && !report.metadata?.dataLossFromOtherRow &&
    Number(report.rowCount ?? entries.length) <= entries.length;
  const items = new Map();
  for (const row of entries) {
    const label = row.dimensionValues?.[labelIndex]?.value;
    const range = row.dimensionValues?.[rangeIndex]?.value;
    if (!label || !['current', 'previous'].includes(range)) continue;
    const value = items.get(label) || { label, [metricKey]: 0, previous: complete ? 0 : null };
    value[range === 'current' ? metricKey : 'previous'] = count(row.metricValues?.[0]?.value);
    if (range === 'current') value.currentReported = true;
    items.set(label, value);
  }
  return [...items.values()].filter(item => complete || item.currentReported)
    .map(({ currentReported, ...item }) => item)
    .sort((a, b) => b[metricKey] - a[metricKey] || (b.previous || 0) - (a.previous || 0));
}

function periodDates(now, timeZone, days) {
  if (!timeZone) return null;
  try {
    const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now);
    const date = Object.fromEntries(parts.map(part => [part.type, Number(part.value)]));
    const before = n => new Date(Date.UTC(date.year, date.month - 1, date.day - n)).toISOString().slice(0, 10);
    return { start: before(days), end: before(1), previousStart: before(days * 2), previousEnd: before(days + 1) };
  } catch { return null; }
}

const actionsFrom = report => rows(report, 40).map(row => ({
  name: String(row.dimensionValues?.[0]?.value || ''),
  count: count(row.metricValues?.[0]?.value),
  ...(row.metricValues?.[1] ? { revenue: money(row.metricValues[1].value) } : {}),
})).filter(row => productEvents.includes(row.name));

// Aggregated GA4 reporting for the authenticated owner dashboard only.
export async function adminAnalytics({ env = process.env, fetcher = fetch, now = new Date(), days = 28, source = '', campaigns = false } = {}) {
  const token = await analyticsToken({ env, fetcher, now });
  if (!token) return { status: 'unconfigured' };

  const dateRanges = [{ startDate: days + 'daysAgo', endDate: 'yesterday' }];
  const compared = [
    { ...dateRanges[0], name: 'current' },
    { startDate: days * 2 + 'daysAgo', endDate: days + 1 + 'daysAgo', name: 'previous' },
  ];
  const actions = { dateRanges, dimensions: [dimension('eventName')], metrics: [metric('eventCount')], dimensionFilter: eventFilter, limit: '40' };
  const sourceFilter = { filter: { fieldName: 'sessionSourceMedium', stringFilter: { matchType: 'EXACT', value: source, caseSensitive: true } } };
  const campaignDimensions = ['sessionManualCampaignName', 'sessionManualSource', 'sessionManualMedium', 'sessionManualAdContent'].map(dimension);
  const campaignFilter = { notExpression: { filter: { fieldName: 'sessionManualCampaignName', inListFilter: { values: ['(not set)', '(direct)', ''] } } } };
  const requests = campaigns ? [
    {
      dateRanges, dimensions: campaignDimensions, metrics: ['sessions', 'engagedSessions'].map(metric),
      dimensionFilter: campaignFilter, orderBys: ranked('sessions'), limit: '25',
    },
    {
      dateRanges, dimensions: [...campaignDimensions, dimension('eventName')],
      metrics: ['eventCount', 'purchaseRevenue'].map(metric),
      dimensionFilter: { andGroup: { expressions: [campaignFilter, qualityFilter] } },
      orderBys: ranked('eventCount'), limit: '500',
    },
  ] : source ? [
    { dateRanges, dimensions: [dimension('landingPage')], metrics: [metric('sessions')], dimensionFilter: sourceFilter, orderBys: ranked('sessions'), limit: '10' },
    {
      ...actions, metrics: ['eventCount', 'purchaseRevenue'].map(metric),
      dimensionFilter: { andGroup: { expressions: [sourceFilter, eventFilter] } },
    },
  ] : [
    { dateRanges: compared, metrics: ['activeUsers', 'sessions', 'screenPageViews'].map(metric) },
    { dateRanges, dimensions: [dimension('date')], metrics: ['activeUsers', 'sessions'].map(metric), orderBys: [{ dimension: { dimensionName: 'date' } }], limit: String(days) },
    { dateRanges: compared, dimensions: [dimension('sessionSourceMedium')], metrics: [metric('sessions')], orderBys: ranked('sessions'), limit: '500' },
    { dateRanges: compared, dimensions: [dimension('pagePath')], metrics: [metric('screenPageViews')], orderBys: ranked('screenPageViews'), limit: '500' },
    actions,
    {
      dateRanges, dimensions: [dimension('sessionSourceMedium'), dimension('eventName')],
      metrics: ['eventCount', 'purchaseRevenue'].map(metric), dimensionFilter: qualityFilter,
      orderBys: ranked('eventCount'), limit: '1000',
    },
  ];
  const response = await fetcher(`https://analyticsdata.googleapis.com/v1beta/properties/${env.GA4_PROPERTY_ID}:batchRunReports`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) return { status: 'unavailable' };
  const data = await response.json();
  if (!Array.isArray(data.reports) || data.reports.length !== requests.length) return { status: 'unavailable' };
  if (campaigns) {
    const [sessionReport, qualityReport] = data.reports;
    const quality = new Map();
    for (const row of rows(qualityReport, 500)) {
      const key = [0, 1, 2, 3].map(index => String(row.dimensionValues?.[index]?.value || '')).join('\u0000');
      const item = quality.get(key) || emptyQuality();
      addQuality(item, row.dimensionValues?.[4]?.value, row.metricValues?.[0]?.value, row.metricValues?.[1]?.value);
      quality.set(key, item);
    }
    return {
      status: 'ready',
      qualityComplete: reportComplete(sessionReport) && reportComplete(qualityReport),
      campaigns: rows(sessionReport, 25).map(row => {
        const values = [0, 1, 2, 3].map(index => String(row.dimensionValues?.[index]?.value || ''));
        return {
          campaign: values[0].slice(0, 100),
          source: values[1].slice(0, 100),
          medium: values[2].slice(0, 100),
          placement: values[3].slice(0, 100),
          sessions: count(row.metricValues?.[0]?.value),
          engagedSessions: count(row.metricValues?.[1]?.value),
          ...(quality.get(values.join('\u0000')) || emptyQuality()),
        };
      }).filter(row => row.campaign && row.campaign !== '(not set)'),
    };
  }
  if (source) {
    const [landingPages, events] = data.reports;
    const sourceActions = actionsFrom(events);
    const quality = emptyQuality();
    for (const item of sourceActions) addQuality(quality, item.name, item.count, item.revenue);
    return { status: 'ready', source, quality, landingPages: rows(landingPages, 10).map(row => ({
      path: String(row.dimensionValues?.[0]?.value || '(not set)').slice(0, 180),
      sessions: count(row.metricValues?.[0]?.value),
    })), actions: sourceActions };
  }
  const [summary, trend, sources, pages, events, sourceQuality] = data.reports;
  const rangeIndex = summary.dimensionHeaders?.findIndex(header => header.name === 'dateRange') ?? -1;
  const totalRow = name => rows(summary, 2).find(row => row.dimensionValues?.[rangeIndex]?.value === name);
  const previous = totalRow('previous');
  return {
    status: 'ready',
    updatedAt: now.toISOString(),
    period: `Last ${days} complete days`,
    dates: periodDates(now, summary.metadata?.timeZone, days),
    totals: totalsFrom(totalRow('current')),
    previousTotals: previous || (rangeIndex >= 0 && !summary.metadata?.subjectToThresholding) ? totalsFrom(previous) : null,
    trend: rows(trend, days).map(row => ({ date: String(row.dimensionValues?.[0]?.value || ''), users: count(row.metricValues?.[0]?.value), sessions: count(row.metricValues?.[1]?.value) })).filter(row => /^\d{8}$/.test(row.date)),
    sources: (() => {
      const quality = new Map();
      for (const row of rows(sourceQuality, 1000)) {
        const label = String(row.dimensionValues?.[0]?.value || '');
        if (!label || label.length > 200) continue;
        const item = quality.get(label) || emptyQuality();
        addQuality(item, row.dimensionValues?.[1]?.value, row.metricValues?.[0]?.value, row.metricValues?.[1]?.value);
        quality.set(label, item);
      }
      return comparisonRows(sources, 'sessionSourceMedium', 'sessions')
        .filter(row => row.label.length <= 200)
        .map(row => ({ ...row, ...(quality.get(row.label) || emptyQuality()) }));
    })(),
    sourceQualityComplete: reportComplete(sourceQuality),
    pages: comparisonRows(pages, 'pagePath', 'views').filter(row => row.label.startsWith('/')).slice(0, 8).map(({label, ...row}) => ({...row, path:label.slice(0, 180)})),
    actions: actionsFrom(events),
  };
}
