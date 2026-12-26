import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { adminAnalytics } from '../server/admin-analytics.mjs';
import { makeAdminHandler } from '../server/admin-handler.mjs';
import { passwordHash } from '../server/admin-auth.mjs';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const env = { GA4_PROPERTY_ID: '123', GA4_CLIENT_EMAIL: 'viewer@example.test', GA4_PRIVATE_KEY: privateKey.export({type:'pkcs8',format:'pem'}) };
const report = rows => ({ rows });
const compared = (field, entries, metadata = {}) => ({ dimensionHeaders: [field, 'dateRange'].filter(Boolean).map(name => ({name})), metadata, rows: entries.map(([dimensions, ...values]) => ({dimensionValues: dimensions.map(value => ({value})), metricValues: values.map(value => ({value:String(value)}))})) });
const item = (label, values) => ({ dimensionValues: [{value:label}], metricValues: values.map(value => ({value:String(value)})) });
const multi = (labels, values) => ({ dimensionValues: labels.map(value => ({value})), metricValues: values.map(value => ({value:String(value)})) });

test('owner analytics returns only aggregated GA4 metrics and product events', async () => {
  let request;
  const fetcher = async (url, options) => {
    if (url.includes('oauth2')) return {ok:true,json:async()=>({access_token:'fixture'})};
    request = JSON.parse(options.body);
    return {ok:true,json:async()=>({reports:[
      compared(null, [[['current'],120,180,470],[['previous'],70,80,240]], {timeZone:'America/New_York'}),
      report([item('20261110',[15,23])]),
      compared('sessionSourceMedium', [[['google / organic','current'],52],[['google / organic','previous'],40],[['old.example / referral','previous'],11],[['new.example / referral','current'],7]]),
      compared('pagePath', [[['/discover','current'],88],[['/discover','previous'],50]]),
      report([item('project_open',[25]),item('membership_checkout',[4]),item('review_complete',[3])]),
      report([
        multi(['google / organic','signup_complete'],[4,0]),
        multi(['google / organic','launch_submit'],[2,0]),
        multi(['google / organic','checkout_started'],[1,0]),
        multi(['google / organic','purchase'],[1,5]),
        multi(['new.example / referral','signup_complete'],[1,0]),
      ]),
    ]})};
  };
  const data = await adminAnalytics({env,fetcher,now:new Date('2026-11-11T12:00:00Z')});
  assert.equal(data.status,'ready');
  assert.deepEqual(data.totals,{activeUsers:120,sessions:180,pageViews:470});
  assert.deepEqual(data.actions,[{name:'project_open',count:25},{name:'membership_checkout',count:4},{name:'review_complete',count:3}]);
  assert.deepEqual(data.previousTotals,{activeUsers:70,sessions:80,pageViews:240});
  assert.deepEqual(data.sources,[
    {label:'google / organic',sessions:52,previous:40,signups:4,launches:2,checkouts:1,purchases:1,revenue:5},
    {label:'new.example / referral',sessions:7,previous:0,signups:1,launches:0,checkouts:0,purchases:0,revenue:0},
    {label:'old.example / referral',sessions:0,previous:11,signups:0,launches:0,checkouts:0,purchases:0,revenue:0},
  ]);
  assert.equal(data.sourceQualityComplete,true);
  assert.deepEqual(data.dates,{start:'2026-10-14',end:'2026-11-10',previousStart:'2026-09-16',previousEnd:'2026-10-13'});
  assert.deepEqual(data.pages,[{path:'/discover',views:88,previous:50}]);
  assert.equal(request.requests[0].dateRanges[1].startDate,'56daysAgo');
  assert.equal(request.requests.length,6);
  assert.deepEqual(request.requests[4].dimensionFilter.filter.inListFilter.values.includes('review_complete'),true);
  assert.deepEqual(request.requests[5].dimensions.map(dimension=>dimension.name),['sessionSourceMedium','eventName']);
  assert.deepEqual(request.requests[5].metrics.map(metric=>metric.name),['eventCount','purchaseRevenue']);
  assert(!JSON.stringify(data).includes('viewer@example.test'));
});

test('missing or denied GA4 reporting never produces fabricated zero totals', async () => {
  assert.deepEqual(await adminAnalytics({env:{},fetcher:()=>{throw Error('Unexpected request');}}),{status:'unconfigured'});
  const data=await adminAnalytics({env,fetcher:async url=>url.includes('oauth2')?{ok:true,json:async()=>({access_token:'fixture'})}:{ok:false,status:403}});
  assert.deepEqual(data,{status:'unavailable'});
});

test('analytics endpoint requires the owner session', async () => {
  const authEnv={DIGIVATED_ADMIN_PASSWORD_HASH:await passwordHash('Owner fixture password!'),DIGIVATED_ADMIN_SESSION_SECRET:'a'.repeat(64)};
  let status,body;
  await makeAdminHandler({env:authEnv,redis:async()=>null,adminAnalytics:()=>{throw Error('Must not run');}})(
    {method:'GET',url:'/api/admin?action=analytics',headers:{}},
    {setHeader(){},set statusCode(v){status=v},end(v){body=JSON.parse(v)}},
  );
  assert.equal(status,401);
  assert.deepEqual(Object.keys(body),['error']);
});


test('source details use the exact source and selected dates for landing pages and actions', async () => {
  let request;
  const fetcher = async (url, options) => {
    if (url.includes('oauth2')) return {ok:true,json:async()=>({access_token:'fixture'})};
    request = JSON.parse(options.body);
    return {ok:true,json:async()=>({reports:[
      report([item('/news',[16])]),
      report([item('project_open',[8,0]),item('signup_complete',[2,0]),item('purchase',[1,5])]),
    ]})};
  };
  const source = 'invstr.app / referral';
  const data = await adminAnalytics({env,fetcher,days:7,source});
  assert.deepEqual(data,{
    status:'ready',source,
    quality:{signups:2,launches:0,checkouts:0,purchases:1,revenue:5},
    landingPages:[{path:'/news',sessions:16}],
    actions:[
      {name:'project_open',count:8,revenue:0},
      {name:'signup_complete',count:2,revenue:0},
      {name:'purchase',count:1,revenue:5},
    ],
  });
  assert.deepEqual(request.requests[0].dateRanges,[{startDate:'7daysAgo',endDate:'yesterday'}]);
  const filter = request.requests[0].dimensionFilter;
  assert.equal(filter.filter.stringFilter.value,source);
  assert.equal(filter.filter.stringFilter.matchType,'EXACT');
  assert.deepEqual(request.requests[1].dimensionFilter.andGroup.expressions[0],filter);
});

test('thresholded comparisons do not turn a missing previous count into zero', async () => {
  const fetcher = async (url) => url.includes('oauth2')
    ? {ok:true,json:async()=>({access_token:'fixture'})}
    : {ok:true,json:async()=>({reports:[
      compared(null, [[['current'],10,20,30]], {subjectToThresholding:true}),
      report([]),
      compared('sessionSourceMedium', [[['bing / organic','current'],9]], {subjectToThresholding:true}),
      report([]), report([]), report([]),
    ]})};
  const data = await adminAnalytics({env,fetcher});
  assert.equal(data.previousTotals,null);
  assert.deepEqual(data.sources,[{label:'bing / organic',sessions:9,previous:null,signups:0,launches:0,checkouts:0,purchases:0,revenue:0}]);
});


test('campaign reporting joins sessions with signups launches checkouts purchases and revenue', async () => {
  const fetcher = async (url, options) => {
    if (url.includes('oauth2')) return {ok:true,json:async()=>({access_token:'fixture'})};
    const {requests} = JSON.parse(options.body);
    assert.equal(requests.length,2);
    assert.deepEqual(requests[0].dimensions.map(dimension=>dimension.name),['sessionManualCampaignName','sessionManualSource','sessionManualMedium','sessionManualAdContent']);
    assert.deepEqual(requests[0].metrics.map(metric=>metric.name),['sessions','engagedSessions']);
    assert.equal(requests[0].dateRanges[0].startDate,'7daysAgo');
    assert.deepEqual(requests[1].dimensions.map(dimension=>dimension.name),
      ['sessionManualCampaignName','sessionManualSource','sessionManualMedium','sessionManualAdContent','eventName']);
    assert.deepEqual(requests[1].metrics.map(metric=>metric.name),['eventCount','purchaseRevenue']);
    return {ok:true,json:async()=>({reports:[
      report([multi(['weekly_launches','x','social','monday_post'],[14,9])]),
      report([
        multi(['weekly_launches','x','social','monday_post','signup_complete'],[3,0]),
        multi(['weekly_launches','x','social','monday_post','launch_submit'],[2,0]),
        multi(['weekly_launches','x','social','monday_post','checkout_started'],[1,0]),
        multi(['weekly_launches','x','social','monday_post','purchase'],[1,5]),
      ]),
    ]})};
  };
  const data = await adminAnalytics({env,fetcher,days:7,campaigns:true});
  assert.deepEqual(data,{
    status:'ready',
    qualityComplete:true,
    campaigns:[{
      campaign:'weekly_launches',source:'x',medium:'social',placement:'monday_post',
      sessions:14,engagedSessions:9,signups:3,launches:2,checkouts:1,purchases:1,revenue:5,
    }],
  });
});
