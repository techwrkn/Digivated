import { REPUTATION_AWARDS } from '../lib/reputation.mjs';
import { freeLaunchDateInput, freeLaunchDay, freeLaunchTime } from '../lib/launch-calendar.mjs';
import { projectCategories, resourceCategories, normalizeResourceCategory } from '../data/community.mjs';
const $ = id => document.getElementById(id);
const state = { csrf: '', kind: 'submission', panel:'wall', items: [], next: null, record: null, dirty: false, busy: false, request: 0, editorRequest: 0, overviewRequest:0 };
const searchableKinds = ['submission', 'archive', 'resource', 'product'];
const recordKind = kind => kind === 'archive' ? 'submission' : kind;
const isProject = () => recordKind(state.kind) === 'submission';
const isBadgeHold = record => record.status === 'pending' && Boolean(record.badgeHold);
const statusLabel = record => isBadgeHold(record) ? 'Badge hold' : record.status;
let searchTimer, wallRequest = 0;
function clearSearchTimer() { clearTimeout(searchTimer); }
const labels = { submission: 'Submissions', archive: 'Archives', resource: 'Articles', product: 'Products', comments: 'Comments', threads: 'Threads', accounts: 'Accounts' };
const stageLabels = {
  review: 'Needs a look',
  badge: 'Badge missing',
  scheduled: 'Date locked',
  payment: 'Instant, not paid',
  spotlight: 'Pro spotlight',
};
const badgeLabels = {
  verified: 'Badge verified',
  waiting: 'Awaiting badge',
  exception: 'Approved without badge',
  unrecorded: 'No badge on file',
};
function projectBadgeStatus(record) {
  const launch = record.launch;
  const recorded = value => typeof value === 'string' && value !== '';
  if (recorded(launch?.badgeVerifiedAt)) return 'verified';
  if (launch?.kind === 'free') {
    if (recorded(launch.ownerApprovedAt) || recorded(launch.planApprovedAt)) return 'exception';
    if (record.status === 'pending') return 'waiting';
  }
  return 'unrecorded';
}
function projectBadgeTag(record) {
  const status = projectBadgeStatus(record);
  const tag = element('span', badgeLabels[status], 'owner-badge-status');
  tag.dataset.badgeStatus = status;
  return tag;
}
const canCheckBadge = record => projectBadgeStatus(record) === 'waiting' &&
  record.consent === true && Boolean(record.accountId) && Number.isFinite(Date.parse(record.launch.scheduledAt));

function launchDetails(record) {
  if (isBadgeHold(record)) return 'This listing can return once its badge is verified.';
  if (record.promotion?.included === 'instant-launch') return record.promotion.verified ? 'Instant. Payment in.' : 'Instant. Waiting for payment.';
  if (record.promotion?.included === 'founding-membership') return 'Pro launch. Spotlight review.';
  if (record.launch?.kind !== 'free') return '';
  if (record.launch.instant) return record.status !== 'pending' ? 'Instant launch.' : record.launch.badgeVerifiedAt ? 'Badge verified. Publishing now.' : 'Instant launch after badge verification.';
  if (record.status !== 'pending') return 'Free launch. Live on its date.';
  const time = freeLaunchTime(record);
  const date = Number.isFinite(time) ? freeLaunchDay(time) + ' at 9:00 AM Eastern' : 'No launch date';
  return record.launch.planApprovedAt ? `Plan verified. Scheduled for ${date}.` : record.launch.ownerApprovedAt ? `Free. Owner approved. Locked for ${date}.` : record.launch.badgeVerifiedAt ? `Free. Badge verified. Locked for ${date}.` : `Badge verification pending. Target ${date}.`;
}
function updatedLabel(date = new Date()) {
  return 'Updated ' + date.toLocaleTimeString(undefined, {hour:'2-digit', minute:'2-digit', second:'2-digit'});
}
const statusOptions = { submission: ['pending','approved','featured','rejected','archived'], archive: [], resource: ['draft','published','archived'], product: ['draft','published','archived'], comments: ['pending','approved','rejected'], threads: ['published','removed'], accounts: ['verified','unverified','blocked'] };
const element = (tag, text, className) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; };
let noticeTimer;
function message(text, editor = false) {
  if(!editor){
    clearTimeout(noticeTimer);
    if(state.panel==='wall' && state.csrf && text)noticeTimer=setTimeout(()=>{if($('owner-status').textContent===text)$('owner-status').textContent='';},6000);
  } const node = $(editor ? 'owner-editor-status' : 'owner-status'); node.textContent = text; }
function signedOut() { resetQueueEditor(); clearSearchTimer(); wallRequest++; clearDesk(); $('owner-wall-list').replaceChildren(); $('owner-wall-metrics').hidden = true;  $('owner-wall-status').textContent = ''; state.followUpDirty = false; $('owner-follow-up-editor').replaceChildren(); state.request++;state.overviewRequest++; state.csrf = ''; state.items = []; state.record = null; state.dirty = false; $('owner-editor').close(); $('owner-fields').replaceChildren(); $('owner-private-details').replaceChildren(); $('owner-list').replaceChildren();document.querySelectorAll('[data-overview-number]').forEach(n=>n.textContent='0');$('owner-activity-chart').replaceChildren();$('owner-pipeline').replaceChildren(); $('owner-dashboard').hidden = true; $('owner-login').hidden = false; $('owner-logout').hidden = true; }
async function api(path = '', body) {
  let auth = {};
  if (body?.action === 'login') {
    const { accountSession } = await import('./account-session.js');
    const { session } = await accountSession({optional:true, fresh:true});
    if (session?.access_token) auth = {Authorization: 'Bearer ' + session.access_token};
  }
  const response = await fetch(`/api/admin${path}`, { method: body ? 'POST' : 'GET', cache: 'no-store', credentials: 'same-origin', headers: body ? { ...auth, 'Content-Type': 'application/json', 'X-Admin-CSRF': state.csrf } : {}, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { if (response.status === 401 && body?.action !== 'login') signedOut(); throw new Error(data.error || 'The request could not be completed. Try again.'); }
  return data;
}
function errorText(error) { return error.name === 'TimeoutError' ? 'The request timed out. Refresh to check whether your change was saved before trying again.' : error.message || 'Something went wrong. Please try again.'; }
function filters() {
  const maintenance = $('owner-maintenance');
  maintenance.open = false;
  maintenance.hidden = !['submission', 'comments'].includes(state.kind);
  $('owner-duplicates').hidden = state.kind !== 'submission';
  $('owner-stuck').hidden = state.kind !== 'submission';
  $('owner-follow-up-filter').hidden = state.kind !== 'submission';
  $('owner-follow-up').value = '';
  $('owner-stage-control').hidden = state.kind !== 'submission';
  $('owner-stage').value = '';
  $('owner-project-queues').hidden = state.kind !== 'submission';
  $('owner-badge-filter').hidden = !isProject();
  $('owner-badge').value = '';
  state.olderBadgeDrafts = false;
  const select = $('owner-filter'); select.replaceChildren(new Option('All statuses',''));
  if (state.kind === 'submission') select.add(new Option('Live (approved or featured)', 'live'));
  $('owner-status-filter').hidden = state.kind === 'archive';
  statusOptions[state.kind].filter(status => state.kind !== 'submission' || status !== 'archived').forEach(status => select.add(new Option(status[0].toUpperCase()+status.slice(1),status)));
  $('owner-guest-comments').hidden = state.kind !== 'comments';
  $('owner-create').hidden = isProject() || state.kind === 'comments' || state.kind === 'threads' || state.kind === 'accounts';
  $('owner-create').textContent = state.kind === 'resource' ? 'New article' : 'New product';
  $('owner-search-note').hidden = state.kind !== 'accounts';
  $('owner-search-label').textContent = state.kind === 'accounts' ? 'Search loaded accounts' : searchableKinds.includes(state.kind) ? 'Search all ' + labels[state.kind].toLowerCase() : 'Search loaded items';
  $('owner-search').placeholder = state.kind === 'accounts' ? 'Email or account ID' : 'Name, title, or creator';
  $('owner-content-title').textContent=labels[state.kind];
  $('owner-content-description').textContent={submission:'Review incoming projects and manage live listings.',archive:'Review archived listings and older projects paused for badge verification.',resource:'Write and manage articles. Drafts stay private until published.',product:'Manage product listings and drafts.',threads:'Remove, restore or pin forum threads. Comments inside threads are moderated under Comments.',comments:'Review comments and feedback with their publication permissions.',accounts:'Find accounts and manage sign-in access.'}[state.kind];
}
function panel(name){
 state.panel=name;
 for(const id of ['overview','wall','content','settings'])$('owner-'+id).hidden=id!==name;
 document.querySelectorAll('[data-owner-panel]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.ownerPanel===name)));
 document.querySelectorAll('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',String(name==='content'&&b.dataset.kind===state.kind)));
}
const wallStatuses = { active: 'Live', queued: 'Queued', paused: 'Paused', deleted: 'Removed' };
const wallDay = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
function wallDate(value) {
  return value && Number.isFinite(Date.parse(value)) ? wallDay.format(new Date(value)) : '';
}
let roster=[], lane='queued', dayFilter='', flagged=false;
const deskButton=(title,run,cls='')=>{
  const b=element('button',title,cls); b.type='button'; b.onclick=run; return b;
};
const makerName=r=>r.profile?.name||r.maker||r.email||'Maker '+r.user_id.slice(0,8);
const issues=r=>[!r.has_copy&&'No description',!r.logo_url&&'Missing logo',!r.verified&&'Email unconfirmed',r.status==='paused'&&r.extra_project&&!r.is_paid&&'Payment required',r.openCount>3&&!r.is_paid&&'Check project count'].filter(Boolean);
function renderDesk() {
  const queued=roster.filter(x=>x.status==='queued').sort((a,b)=>String(a.queue_release_date).localeCompare(String(b.queue_release_date)));
  const brief=$('flight-brief');
  const checks=queued.filter(x=>issues(x).length);
  const seen=new Set(), repeated=new Set();
  for(const item of queued){if(seen.has(item.user_id))repeated.add(item.user_id);seen.add(item.user_id);}
  brief.hidden=lane!=='queued';
  brief.replaceChildren(element('b','Queue brief'),element('span',checks.length+' to check. '+repeated.size+' makers have multiple launches queued.'),deskButton(checks.length?'Review next →':'Open first →',()=>{const r=checks[0]||queued[0];if(r)openQueueEditor(r,brief.querySelector('button'));}));
  if(!queued.length)brief.hidden=true;
  const days=$('flight-days');
  days.replaceChildren(); days.hidden=lane!=='queued';
  const dates=new Set(queued.map(x=>x.queue_release_date).filter(Boolean));
  let free='';
  for(let i=1;i<=Math.max(7,queued.length+1);i++){
    const date=new Date(Date.now()+i*86400000).toISOString().slice(0,10);
    if(!free&&queued.filter(x=>x.queue_release_date===date).length<5)free=date;
    if(i<=7||date===free) dates.add(date);
  }
  $('flight-info').textContent=queued.length+' queued across '+new Set(queued.map(x=>x.user_id)).size+' makers. Next opening '+wallDate(free)+' UTC.';
  for (const d of [...dates].sort()) {
    const n=queued.filter(x=>x.queue_release_date===d).length;
    const b=deskButton(new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'}),()=>{dayFilter=dayFilter===d?'':d;renderDesk();});
    b.setAttribute('aria-pressed',String(dayFilter===d));
    const meter=element('span');for(let i=0;i<5;i++)meter.append(element('i','',i<n?'taken':''));
    b.append(meter,element('small',n===5?'Full':n+' / 5 booked')); days.append(b);
  }
  document.querySelectorAll('[data-wall-filter]').forEach(b=>{
    const k=b.dataset.wallFilter;
    b.querySelector('strong').textContent=roster.filter(x=>!k||x.status===k).length;
    b.setAttribute('aria-pressed',String(lane===k));
  });
  $('review-only').setAttribute('aria-pressed',String(flagged));
  const q=$('owner-wall-search').value.trim().toLowerCase();
  const items=(lane==='queued'?queued:[...roster].reverse()).filter(r=>(!lane||r.status===lane)&&(!dayFilter||r.queue_release_date===dayFilter)&&(!flagged||issues(r).length)&&[r.name,r.email,r.url,r.tagline,r.slug,r.category_slug,r.user_id,r.profile?.handle,makerName(r)].join(' ').toLowerCase().includes(q));
  $('owner-wall-status').textContent=items.length?items.length+' results'+(dayFilter?' for '+wallDate(dayFilter)+' UTC':'')+(flagged?' with missing details, account or payment checks':''):'No matches. Reset filters or choose All.';
  $('owner-wall-list').replaceChildren(...items.map(r=>{
    const b=deskButton('',()=>openQueueEditor(r,b),'flight-row');
    const logo=element('span',r.name.slice(0,1),'flight-logo');
    if(/^https:\/\//i.test(r.logo_url)){
      const img=element('img');img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>img.remove();img.src=r.logo_url;logo.append(img);
    }
    const title=element('span');title.append(element('b',r.name),element('small',r.tagline||r.url));
    const maker=element('span');maker.append(element('b',makerName(r)),element('small',r.openCount+' active or queued'));
    const info=element('span');info.append(element('b',wallDate(r.queue_release_date)||wallStatuses[r.status]),element('small',issues(r)[0]||(r.is_paid?'Paid':r.total_points+' pts'),issues(r).length?'attention':''));
    b.append(logo,title,maker,info,element('span','›'));return b;
  }));
}
function clearDesk(){
  $('flight-brief').replaceChildren();$('flight-brief').hidden=true;roster=[];lane='queued';dayFilter='';flagged=false;$('owner-wall-filters').reset();
  $('flight-days').replaceChildren();$('flight-info').textContent='';
}
async function refreshWall(){
  const req=++wallRequest;
  $('owner-wall-status').textContent='Refreshing listings…';
  try {
    const data=await api('?action=desk');
    if(req!==wallRequest||!state.csrf)return;
    const counts=new Map();
    for(const x of data.items)if(['active','queued'].includes(x.status))counts.set(x.user_id,(counts.get(x.user_id)||0)+1);
    roster=data.items.map(x=>({...x,openCount:counts.get(x.user_id)||0}));
    $('owner-wall-metrics').hidden=false;renderDesk();
  }catch(e){if(req===wallRequest)$('owner-wall-status').textContent=errorText(e);}
}
$('owner-wall-filters').onsubmit=e=>{e.preventDefault();refreshWall();};
$('owner-wall-search').oninput=renderDesk;
$('review-only').onclick=()=>{flagged=!flagged;renderDesk();};
$('owner-wall-clear').onclick=()=>{dayFilter='';flagged=false;$('owner-wall-search').value='';renderDesk();};
document.querySelectorAll('[data-wall-filter]').forEach(b=>b.onclick=()=>{lane=b.dataset.wallFilter;dayFilter='';renderDesk();});
function populateDesk(edit,row,{record:r,history}) {
  const maker=$('flight-maker'),ai=$('flight-ai'),actions=$('flight-actions');
  const visit=element('a',r.url+' ↗');
  if(/^https?:\/\//i.test(r.url)){visit.href=r.url;visit.target='_blank';visit.rel='noopener noreferrer';$('owner-queue-url').replaceChildren(visit);}
  const detail=element('details');detail.append(element('summary','Account & listing data'));
  const facts=[['Maker ID',row.user_id],['Listing ID',r.id],['Profile',row.profile?.bio],['Website',row.profile?.website],['Joined',wallDate(row.joined)],['Last sign-in',wallDate(row.last_seen)],['Wallet',row.wallet+' pts'],['Submitted',new Date(r.created_at).toUTCString()],['Launched',wallDate(r.launched_at)],['Expiry',wallDate(r.free_expires_at)],['Link',r.is_dofollow?'Dofollow':'Nofollow'],['Badge',r.badge_active?'Verified':'Inactive'],['Points',r.total_points+' total / '+r.permanent_points+' permanent / '+r.today_points+' today'],['Traffic',r.outbound_clicks+' outbound clicks'],['Ratings',r.rating_count+' ratings / '+(r.rating_avg??'—')+' average']];
  for(const [k,v] of facts)if(v!=null&&v!==''){const line=element('div');line.append(element('strong',k),element('span',v));detail.append(line);}
  const related=element('details'),others=roster.filter(x=>x.user_id===row.user_id&&x.id!==r.id);
  related.append(element('summary','Other projects ('+others.length+')'));
  for(const x of others)related.append(deskButton(x.name+' / '+wallStatuses[x.status],()=>{closeQueueEditor();if(!queueDialog.open)openQueueEditor(x,edit.trigger);}));
  maker.replaceChildren(element('strong',makerName(row)+(row.profile?.handle?'  @'+row.profile.handle:'')),element('p',[(row.email||'No email'),row.verified?'Verified':'Unverified',row.founder?'Founding maker':'',r.is_paid?'Paid':r.extra_project?'Payment required':'Free',wallStatuses[r.status]].filter(Boolean).join('  /  ')),detail,related);
  const answer=element('p'),options=element('div');
  ai.replaceChildren(element('strong','Ask D'),element('small','Reviews saved copy only. No messages are sent.'),options,answer);
  for(const [task,label] of [['review','Check claims'],['rewrite','Rewrite tagline'],['reply','Draft a note']]){
    options.append(deskButton(label,async()=>{
      options.querySelectorAll('button').forEach(b=>b.disabled=true);
      answer.textContent='Reading the saved listing…';
      try{
        const data=await api('',{action:'desk-review',id:r.id,revision:edit.revision,task});
        if(edit!==queueEditor)return;
        answer.textContent=data.answer;
        if(task==='rewrite'&&data.answer.length<=130&&r.status!=='deleted')answer.append(deskButton('Use suggestion',()=>{
          if(edit.busy)return;
          queueForm.elements.tagline.value=data.answer;queueForm.dispatchEvent(new Event('input'));
        }));
      }catch(e){answer.textContent=errorText(e);}
      finally{options.querySelectorAll('button').forEach(b=>b.disabled=false);}
    }));
  }
  const date=element('input');date.type='date';date.min=new Date(Date.now()+86400000).toISOString().slice(0,10);date.value=r.queue_release_date||'';date.setAttribute('aria-label','New UTC launch date');
  actions.replaceChildren(element('h3','Manage listing'));
  function control(command,label){
    actions.append(deskButton(label,async()=>{
      if(edit.busy)return;
      if(Object.keys(queueChanges()).length){queueStatus.textContent='Save or discard your edits first.';queueStatus.scrollIntoView();return;}
      if(command==='schedule'&&(!date.value||!date.reportValidity()))return;
      const note=command==='remove'?' Hidden from the site. Payment records stay intact.':command==='schedule'?' New date '+date.value+' UTC.':command==='restore'?' Queued projects return to the next open spot.':'';
      if(!confirm(label+' — '+r.name+'?'+note))return;
      edit.busy=true;queueForm.inert=true;actions.inert=true;
      try{
        const result=await api('',{action:'desk-change',command,id:r.id,revision:edit.revision,date:date.value});
        if(edit!==queueEditor)return;
        resetQueueEditor();message(r.name+' — '+wallStatuses[result.status]+' '+wallDate(result.date));dayFilter='';await refreshWall();
      }catch(e){if(edit===queueEditor){queueStatus.textContent=errorText(e);queueStatus.scrollIntoView();}}
      finally{edit.busy=false;queueForm.inert=false;actions.inert=false;}
    },command==='remove'?'danger':''));
  }
  if(r.status==='queued'){actions.append(date);control('schedule','Move date');}
  if(['active','queued'].includes(r.status))control('pause','Pause');
  if((r.status==='deleted'&&history[0]?.command==='remove')||(r.status==='paused'&&history[0]?.command==='pause'))control('restore','Restore');
  if(r.status!=='deleted')control('remove','Remove listing');
  if(history.length)actions.append(element('h4','Recent moderation'));
  for(const h of history)actions.append(element('p',new Date(h.happened_at).toUTCString()+' / '+h.command+' from '+h.previous_status));
  for(const key of queueKeys)queueForm.elements[key].disabled=r.status==='deleted';
  queueForm.querySelector('.flight-save').hidden=r.status==='deleted';
}
const queueDialog = $('owner-queue-editor');
const queueForm = $('owner-queue-form');
const queueSave = queueForm.querySelector('[type=submit]');
const queueStatus = $('owner-queue-status');
const queueKeys = ['url','logo_url','name', 'tagline', 'category_slug', 'description'];
let queueEditor = null;
const readQueue = () => Object.fromEntries(queueKeys.map(key => [key, queueForm.elements[key].value.trim()]));
const queueChanges = () => Object.fromEntries(Object.entries(readQueue()).filter(([key,value]) => value !== queueEditor.initial[key]));

function resetQueueEditor() {
  queueEditor = null;
  queueForm.reset();
  for(const id of ['flight-maker','flight-ai','flight-actions'])$(id).replaceChildren();
  for(const key of queueKeys)queueForm.elements[key].value='';
  queueForm.hidden = true;
  queueStatus.textContent = '';
  $('owner-queue-url').textContent = '';
  $('owner-queue-date').textContent = '';
  $('owner-queue-title').textContent = 'Listing details';
  $('owner-queue-close').disabled = false;
  queueSave.disabled = true;
  if (queueDialog.open) queueDialog.close();
}

async function openQueueEditor(record, trigger) {
  if (queueDialog.open) return;
  const edit = { id: record.id, trigger };
  queueEditor = edit;
  queueStatus.textContent = 'Loading listing details…';
  queueForm.hidden = true;
  $('owner-queue-title').textContent = record.name;
  queueDialog.showModal();
  try {
    const data = await api('?action=wall-queue-detail&id=' + encodeURIComponent(record.id));
    if (queueEditor !== edit) return;
    for (const key of queueKeys) queueForm.elements[key].value = data.record[key] ?? '';
    edit.initial = readQueue();
    edit.revision = data.revision;
    $('owner-queue-title').textContent = data.record.name;
    $('owner-queue-date').textContent = wallDate(data.record.queue_release_date) ? wallDate(data.record.queue_release_date) + ' UTC' : 'Not scheduled';
    $('owner-queue-url').textContent = data.record.url;
    populateDesk(edit,record,data);
    queueForm.hidden = false;
    queueDialog.scrollTop=0;
    queueStatus.scrollIntoView({block:'nearest'});
    queueSave.disabled = true;
    queueStatus.textContent = '';
  } catch (error) {
    if (queueEditor === edit) queueStatus.textContent = errorText(error);
  }
}

function closeQueueEditor() {
  if (queueEditor?.busy) return;
  if (queueEditor?.initial && Object.keys(queueChanges()).length && !confirm('Discard your unsaved listing edits?')) return;
  const trigger = queueEditor?.trigger;
  resetQueueEditor();
  trigger?.focus();
}
$('owner-queue-close').addEventListener('click', closeQueueEditor);
queueDialog.addEventListener('cancel', event => { event.preventDefault(); closeQueueEditor(); });
queueForm.addEventListener('input', () => {
  if (queueEditor?.initial && !queueEditor.busy) queueSave.disabled = !Object.keys(queueChanges()).length;
});
queueForm.addEventListener('submit', async event => {
  event.preventDefault();
  const edit = queueEditor;
  if (!edit?.initial || edit.busy) return;
  const patch = queueChanges();
  if (!Object.keys(patch).length) return;
  edit.busy = true;
  for (const key of queueKeys) queueForm.elements[key].disabled = true;
  queueSave.disabled = true;
  $('owner-queue-close').disabled = true;
  queueStatus.textContent = 'Saving changes…';
  try {
    const data = await api('', { action: 'wall-queue-save', id: edit.id, revision: edit.revision, patch });
    if (queueEditor !== edit) return;
    resetQueueEditor();
    $('owner-wall-title').focus();
    message(data.record.name + ' saved. Launch date unchanged.');
    await refreshWall();
  } catch (error) {
    if (queueEditor !== edit) return;
    queueStatus.textContent = errorText(error);
  } finally {
    for (const key of queueKeys) queueForm.elements[key].disabled = false;
    if (queueEditor === edit) {
      edit.busy = false;
      $('owner-queue-close').disabled = false;
      queueSave.disabled = false;
    }
  }
});
function openWall() { panel('wall'); $('owner-wall-title').focus(); refreshWall(); }
$('owner-open-wall').addEventListener('click', openWall);
async function refreshOverview(){
 const request=++state.overviewRequest;const button=$('owner-overview-refresh');button.disabled=true;$('owner-overview-status').textContent='Loading workspace totals…';
 try{
  const data=await api('?action=overview');if(request!==state.overviewRequest||!state.csrf)return;
  const s=data.submissions,values={...s.stages,followUp:s.followUp||0,pending:s.statuses.pending||0,published:(s.statuses.approved||0)+(s.statuses.featured||0),featured:s.statuses.featured||0,newsReview:data.news.review,total:s.total,archives:s.archives,comments:data.comments.statuses.pending||0};
  document.querySelectorAll('[data-overview-number]').forEach(n=>n.textContent=Number(values[n.dataset.overviewNumber] ?? 0).toLocaleString());
  const activity=$('owner-activity-chart');activity.replaceChildren();const max=Math.max(1,...s.activity.map(day=>day.count));
  for(const day of s.activity){const li=element('li');const label=new Date(day.date+'T12:00:00Z').toLocaleDateString(undefined,{weekday:'short',timeZone:'UTC'});li.setAttribute('aria-label',`${day.date}: ${day.count} submissions`);const track=element('div',undefined,'owner-chart-track'),bar=element('span',undefined,'owner-chart-fill');bar.style.height=(day.count/max*100)+'%';track.append(bar);li.append(element('strong',String(day.count)),track,element('span',label));activity.append(li);}
  $('owner-activity-total').textContent=s.activity.reduce((sum,day)=>sum+day.count,0).toLocaleString();
  const pipeline=$('owner-pipeline');pipeline.replaceChildren();
  for(const status of statusOptions.submission.filter(status=>status!=='archived')){const count=s.statuses[status]||0;const item=element('div',undefined,'owner-pipeline-row');item.dataset.status=status;const label=element('span',status[0].toUpperCase()+status.slice(1));const progress=element('progress');progress.max=Math.max(1,s.total);progress.value=count;progress.setAttribute('aria-label',status+' submissions');item.append(label,progress,element('strong',count.toLocaleString()));pipeline.append(item);}
  $('owner-overview-updated').textContent=updatedLabel(new Date(data.generatedAt));$('owner-overview-status').textContent='';
  // "Needs you": only rows with something to do show; nav items carry the same counts.
  let open=0;document.querySelectorAll('[data-todo]').forEach(row=>{const count=Number(values[row.dataset.todo]||0);row.hidden=!count;if(count)open++;});
  document.querySelector('[data-allclear]').hidden=open>0;
  document.querySelectorAll('[data-nav-count]').forEach(badge=>{const count=Number(values[badge.dataset.navCount]||0);badge.textContent=count>99?'99+':String(count);badge.hidden=!count;});
 }catch(error){if(request===state.overviewRequest)$('owner-overview-status').textContent=errorText(error);}
 finally{if(request===state.overviewRequest)button.disabled=false;}
}
function selectKind(kind,status='',stage='',followUp=''){
 clearSearchTimer();state.kind=kind;state.items=[];state.next=null;$('owner-list-updated').textContent='';$('owner-search').value='';panel('content');filters();$('owner-filter').value=status;$('owner-stage').value=stage;$('owner-follow-up').value=followUp;renderList();return load();
}
function accountStatus(record) { return record.bannedUntil && new Date(record.bannedUntil) > new Date() ? 'blocked' : record.confirmedAt ? 'verified' : 'unverified'; }
const projectQueues = {
  all: ['', '', '', ''],
  review: ['pending', 'review', '', ''],
  waiting: ['', '', 'waiting', ''],
  verified: ['', '', 'verified', ''],
  'follow-up': ['', '', '', '1'],
  older: ['', '', 'waiting', ''],
};
const queueFields = ['owner-filter', 'owner-stage', 'owner-badge', 'owner-follow-up'];

function renderList() {
  for (const button of $('owner-project-queues').querySelectorAll('button')) {
    const values = projectQueues[button.dataset.projectQueue];
    button.setAttribute('aria-pressed', String(state.olderBadgeDrafts === (button.dataset.projectQueue === 'older') && queueFields.every((id, index) => $(id).value === values[index])));
  }
  const query = searchableKinds.includes(state.kind) ? '' : $('owner-search').value.trim().toLowerCase(); const status = $('owner-filter').value;
  const matchesStatus = r => !status || (status === 'live'
    ? ['approved', 'featured'].includes(r.status)
    : (state.kind === 'accounts' ? accountStatus(r) : r.status) === status);
  const items = state.items.filter(r => matchesStatus(r) && `${r.title || r.name || ''} ${r.creator || ''} ${r.body || ''} ${r.itemId || ''} ${r.email || ''} ${r.id || ''}`.toLowerCase().includes(query));
  if(state.kind==='submission')items.sort((a,b)=>(b.status==='pending')-(a.status==='pending'));
  const list = $('owner-list'); list.replaceChildren();
  for (const record of items) {
    const row = element('article', undefined, 'owner-row'); const copy = element('div');
    row.dataset.status = state.kind === 'accounts' ? accountStatus(record) : record.status || 'available';
    row.dataset.kind = state.kind;
    if(state.kind==='threads'){
      copy.append(element('span',record.status,'tag'));if(record.pinned)copy.append(element('span','Pinned','tag'));
      copy.append(element('h2',record.title),element('p',`${record.authorName} · ${record.forum} · ${record.createdAt?.slice(0,10)}`,'quiet'),element('p',record.body));
      const view=element('a','Open thread','button');view.href=`/threads/${record.slug}`;view.target='_blank';view.rel='noopener';
      const actions=element('div',undefined,'actions');actions.append(view);
      const choices=[[record.status==='removed'?{status:'published'}:{status:'removed'},record.status==='removed'?'Restore':'Remove'],[{pinned:!record.pinned},record.pinned?'Unpin':'Pin to top']];
      for(const [change,label] of choices){const button=element('button',label,'button');button.type='button';button.addEventListener('click',async()=>{if(label==='Remove'&&!confirm(`Remove “${record.title}” from Threads?`))return;button.disabled=true;try{await api('',{action:'moderate-thread',id:record.id,...change});message(`${label} done.`);await load();}catch(error){button.disabled=false;message(errorText(error));}});actions.append(button);}
      row.append(copy,actions);list.append(row);continue;
    }
    if(state.kind==='accounts'){
      const blocked=accountStatus(record)==='blocked';
      copy.append(element('span',accountStatus(record),'tag'),element('h2',record.email || 'No email address'),element('p',`Joined ${record.createdAt?.slice(0,10) || 'unknown'} · Last sign-in ${record.lastSignInAt?.slice(0,10) || 'never'}`,'quiet'),element('p',`ID: ${record.id}${record.providers.length ? ` · ${record.providers.join(', ')}` : ''}`,'quiet'));
      const button=element('button',blocked?'Restore sign-in':'Block sign-in','button');button.type='button';
      button.addEventListener('click',async()=>{
        if(!confirm(`${blocked?'Restore sign-in for':'Block future sign-ins for'} ${record.email || record.id}?`))return;
        button.disabled=true;message('Updating account…');
        try{const data=await api('',{action:'account-status',id:record.id,operation:blocked?'unblock':'block'});state.items=state.items.map(item=>item.id===record.id?data.user:item);renderList();message(blocked?'Sign-in restored.':'Future sign-ins blocked. Existing access tokens may remain valid until they expire.');}
        catch(error){button.disabled=false;message(errorText(error));}
      });
      row.append(copy,button);list.append(row);continue;
    }
    if(state.kind==='comments'){
      const packetFeedback=record.purpose==='packet-feedback';
      copy.append(element('span',record.status,'tag'),element('h2',packetFeedback?'Packet trial feedback':record.type==='project'?'Project comment':record.type==='thread'?'Thread comment':'Resource comment'),element('p',`${record.name} · ${record.itemId} · ${record.date?.slice(0,10)}`,'quiet'),element('p',record.body));
      if(packetFeedback)copy.append(element('p',record.quoteConsent?'Author permits a public quote. Approve only genuine feedback you have reviewed.':'Private feedback. No permission to publish.','quiet'));
      const actions=element('div',undefined,'actions');
      const choices=record.status==='pending'?[['approved',packetFeedback?'Approve public quote':'Approve'],['rejected','Reject']]:record.status==='approved'&&record.purpose==='project-feedback'?[['rejected','Hide feedback']]:[];
      for(const [value,label] of choices){if(value==='approved'&&packetFeedback&&!record.quoteConsent)continue;const button=element('button',label,'button');button.type='button';button.addEventListener('click',async()=>{button.disabled=true;try{await api('',{action:'moderate-comment',id:record.id,status:value});message(value==='approved'?'Comment published.':label==='Hide feedback'?'Feedback hidden.':'Comment rejected.');await load();}catch(error){button.disabled=false;message(errorText(error));}});actions.append(button);}
      if (state.reputation && record.visitReview && record.status === 'approved') copy.append(verificationForm(record));
      row.append(copy,actions);list.append(row);continue;
    }
    const mark=element('span',(record.name||record.title||'?').slice(0,2).toUpperCase(),'owner-row-mark');mark.setAttribute('aria-hidden','true');row.append(mark);
    const project = isProject();
    copy.className = 'owner-row-copy';
    copy.append(element('h2', record.title || record.name));
    const meta = [record.submitterRole === 'hunter' ? `Submitted by ${record.creator} (not the maker)` : record.creator, record.category, record.date?.slice(0, 10)];
    if (project) {
      try {
        const url = new URL(record.url);
        if (['https:', 'http:'].includes(url.protocol)) meta.push(url.hostname);
      } catch { /* Older records may lack a valid website. */ }
    }
    copy.append(element('p', meta.filter(Boolean).join(' · '), 'quiet'));
    const tags = element('div', undefined, 'owner-row-tags');
    tags.append(element('span', statusLabel(record), 'tag'));
    if (project) tags.append(projectBadgeTag(record));
    if (record.promotion?.requested && record.promotion.included !== 'instant-launch') {
      const member = record.promotion.included === 'founding-membership';
      const label = record.promotion.verified ? (member ? 'Pro feature reviewed' : 'Promo purchase verified') : (member ? 'Pro spotlight to review' : 'Promo verification needed');
      tags.append(element('span', label, 'tag'));
    }
    if (record.pick) tags.append(element('span', 'Digivated Pick', 'tag'));
    if (record.followUpOpen) tags.append(element('span', 'Needs follow-up', 'tag'));
    copy.append(tags);
    const launch = project ? launchDetails(record) : '';
    if (launch) copy.append(element('p', launch, 'owner-row-launch'));
    const review = project && record.status === 'pending' && !launch;
    const actions = element('div', undefined, 'actions');
    const edit = element('button', project ? (review ? 'Review & approve' : 'Open project') : 'Edit', review ? 'button primary' : 'button');
    edit.type = 'button';
    edit.addEventListener('click', () => openRecord(record.id));
    actions.append(edit);
    if (project && canCheckBadge(record)) {
      const badge = element('button', 'Check badge…', 'button');
      badge.type = 'button';
      badge.addEventListener('click', () => openRecord(record.id, 'owner-check-badge'));
      const reminder = element('button', '✉', 'button owner-nudge');
      reminder.type = 'button';
      reminder.title = 'Send badge reminder';
      reminder.setAttribute('aria-label', `Send badge reminder for ${record.name}`);
      reminder.addEventListener('click', async () => {
        if (!confirm(`Send ${record.name}’s maker an email with badge instructions?`)) return;
        reminder.disabled = true;
        message('Checking the website before sending…');
        try {
          await api('', { action: 'remind-project-badge', id: record.id });
          reminder.textContent = '✓';
          reminder.title = 'Reminder sent';
          reminder.setAttribute('aria-label', `Badge reminder sent for ${record.name}`);
          message('Badge reminder sent.');
        } catch (error) {
          reminder.disabled = false;
          message(errorText(error));
        }
      });
      actions.append(badge, reminder);
    }
    row.append(copy,actions); list.append(row);
  }
  const loadedLabel = state.kind === 'archive' ? 'archived projects' : state.kind === 'accounts' ? `account${state.items.length === 1 ? '' : 's'}` : labels[state.kind].toLowerCase();
  $('owner-count').textContent = state.kind==='accounts' ? `${Number.isSafeInteger(state.accountTotal) ? state.accountTotal.toLocaleString() + ' total accounts · ' : ''}${items.length} shown · ${state.items.length} loaded` : state.kind==='submission' ? `${state.items.filter(item=>item.status==='pending').length} pending · ${items.length} shown · ${state.items.length} submissions loaded` : `${items.length} shown · ${state.items.length} ${loadedLabel} loaded`;
  $('owner-empty').hidden = items.length > 0;
  $('owner-empty').querySelector('h2').textContent=state.kind==='accounts'?'No accounts found in this page.':state.kind==='archive'?'No archived projects found.':'No items found.';
  $('owner-empty').querySelector('p').textContent=state.kind==='accounts'?'Clear filters or load more accounts.':state.kind==='archive'?'Archived listings and badge holds appear here.':'New submissions and saved content will appear here.'; $('owner-more').hidden = state.next === null;
}
async function load(more = false, quiet = false) {
  clearSearchTimer();
  const request = ++state.request; const kind = state.kind;
  if (!quiet) message(kind==='accounts'?'Loading accounts…':'Loading your content…');
  $('owner-more').disabled = true;
  $('owner-refresh').disabled = true;
  try {
    const status=['submission','resource','product'].includes(kind)?$('owner-filter').value:'';
    const stage = kind === 'submission' ? $('owner-stage').value : '';
    const query = searchableKinds.includes(kind) ? $('owner-search').value.trim() : '';
    const followUp = kind === 'submission' && $('owner-follow-up').value === '1';
    const scope = kind === 'archive' ? '&scope=archives' :
      kind === 'submission' ? '&scope=active&badgeAge=' + (state.olderBadgeDrafts ? 'older' : 'current') : '';
    const badge = isProject() ? $('owner-badge').value : '';
    const extraFilters = (badge ? '&badge=' + encodeURIComponent(badge) : '') + scope + (query ? '&q=' + encodeURIComponent(query) : '') + (followUp ? '&followUp=1' : '');
    const data = await api(kind==='accounts'?`?action=accounts&page=${more ? state.next : 1}`:kind==='comments'?`?action=comments&offset=${more ? state.next : 0}`:kind==='threads'?`?action=threads&offset=${more ? state.next : 0}`:`?action=list&kind=${recordKind(kind)}&offset=${more ? state.next : 0}${status?'&status='+encodeURIComponent(status):''}${stage?'&stage='+encodeURIComponent(stage):''}${extraFilters}`);
    if (request !== state.request) return;
    state.items = more ? [...new Map([...state.items,...data.items].map(item=>[item.id,item])).values()] : data.items;
    state.next = data.next;
    state.reputation = kind === 'comments' && data.reputation === true;
    state.accountTotal = kind === 'accounts' ? data.total : null;
    if (!more) state.extraPage = false;
    else state.extraPage = true;
    renderList();
    $('owner-list-updated').textContent = updatedLabel();
    message('');
  } catch (error) {
    if (request === state.request) message(`Couldn’t refresh. ${errorText(error)}`);
  } finally {
    if (request === state.request) {
      $('owner-more').disabled = false;
      $('owner-refresh').disabled = false;
    }
  }
}
function verificationForm(record) {
  const details = element('details');
  const form = element('form');
  const category = element('select');
  const categoryLabel = element('label', 'Contribution type ');
  for (const [key, award] of Object.entries(REPUTATION_AWARDS)) {
    if (key === 'meaningful') continue;
    const option = element('option', `${award.label} (+${award.points} FP)`);
    option.value = key;
    category.append(option);
  }
  categoryLabel.append(category);
  const proofLabel = element('label', 'Private verification evidence ');
  const proof = element('textarea');
  proof.required = true;
  proof.minLength = 15;
  proof.maxLength = 500;
  proofLabel.append(proof);
  const helpfulLabel = element('label', 'Maker confirmed the design suggestion was helpful ');
  const helpful = element('input');
  helpful.type = 'checkbox';
  helpfulLabel.append(helpful);
  helpfulLabel.hidden = true;
  category.addEventListener('change', () => { helpfulLabel.hidden = category.value !== 'design'; });
  const submit = element('button', 'Verify and award points', 'button');
  form.append(categoryLabel, proofLabel, helpfulLabel, submit);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true;
    try {
      const result = await api('', { action: 'verify-contribution', commentId: record.id, reason: category.value,
        evidence: proof.value, helpfulDesign: helpful.checked });
      details.open = false;
      form.reset();
      helpfulLabel.hidden = true;
      message(`Verified contribution. Awarded ${result.awarded} FP.`);
    } catch (error) {
      message(errorText(error));
    } finally {
      submit.disabled = false;
    }
  });
  details.append(element('summary', 'Verify contribution'), form);
  return details;
}
function signedIn(csrf) { state.csrf = csrf; $('owner-password').value = ''; $('owner-login').hidden = true; $('owner-dashboard').hidden = false; $('owner-logout').hidden = false; message('');panel('wall');return refreshWall(); }
const form = $('owner-login-form'); form.querySelector('button').disabled = false;
form.addEventListener('submit', async event => {
  event.preventDefault(); const button = form.querySelector('button'); button.disabled = true; message('Signing in…');
  try { const data = await api('',{ action:'login',password:$('owner-password').value }); await signedIn(data.csrf); }
  catch (error) { message(errorText(error)); } finally { $('owner-password').value = ''; button.disabled = false; }
});
$('owner-logout').addEventListener('click', async () => {
  if (state.busy || ((state.dirty || state.followUpDirty) && !confirm('Discard unsaved changes and sign out?'))) return;
  try { await api('',{action:'logout'}); signedOut(); message('You have signed out.'); } catch (error) { message(errorText(error)); }
});
document.querySelectorAll('[data-kind]').forEach(button=>button.addEventListener('click',()=>selectKind(button.dataset.kind)));
document.querySelectorAll('[data-open-kind]').forEach(button => button.addEventListener('click', () => {
  selectKind(button.dataset.openKind, button.dataset.openStatus, button.dataset.openStage, button.dataset.openFollowUp);
  $('owner-content-title').focus();
}));
document.querySelectorAll('[data-owner-panel]').forEach(button=>button.addEventListener('click',()=>{if(button.dataset.ownerPanel==='wall')return openWall();panel(button.dataset.ownerPanel);if(state.panel==='overview')refreshOverview();}));
$('owner-overview-refresh').addEventListener('click',refreshOverview);
$('owner-quick-review').addEventListener('click', () => {
  selectKind('submission', 'pending', 'review');
  $('owner-content-title').focus();
});
// "/" jumps to the list search (opening Submissions from Home).
document.addEventListener('keydown',event=>{
 if(event.key!=='/'||event.metaKey||event.ctrlKey||event.altKey||!state.csrf||$('owner-editor').open)return;
 if(/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)||document.activeElement?.isContentEditable)return;
 event.preventDefault();
 if(state.panel!=='content')selectKind(state.kind||'submission');
 $('owner-search').focus();
});
function reloadProjectList() {
  state.items = [];
  state.next = null;
  renderList();
  return load();
}
for (const button of $('owner-project-queues').querySelectorAll('button')) {
  button.addEventListener('click', () => {
    state.olderBadgeDrafts = button.dataset.projectQueue === 'older';
    queueFields.forEach((id, index) => { $(id).value = projectQueues[button.dataset.projectQueue][index]; });
    reloadProjectList();
  });
}
$('owner-badge').addEventListener('change', () => {
  state.olderBadgeDrafts = false;
  reloadProjectList();
});
for (const [value, label] of Object.entries(stageLabels)) $('owner-stage').add(new Option(label, value));
$('owner-stage').addEventListener('change', () => {
  if ($('owner-stage').value) $('owner-filter').value = 'pending';
  state.items = [];
  state.next = null;
  renderList();
  load();
});
function refreshVisiblePanel() {
  if (!state.csrf || document.hidden || state.busy || $('owner-editor').open) return;
  if (state.panel === 'overview' && !$('owner-overview-refresh').disabled) refreshOverview();
  if (state.panel === 'content' && isProject() && !state.extraPage &&
      !$('owner-refresh').disabled && !$('owner-list').contains(document.activeElement) && !$('owner-search').value) load(false, true);
}
setInterval(refreshVisiblePanel, 60000);
document.addEventListener('visibilitychange', refreshVisiblePanel);
$('owner-search').addEventListener('input', () => {
  if (!searchableKinds.includes(state.kind)) return renderList();
  clearSearchTimer();
  state.request++;
  state.items = [];
  state.next = null;
  renderList();
  message('Searching…');
  searchTimer = setTimeout(() => load(), 250);
});
$('owner-follow-up').addEventListener('change', () => {
  state.items = [];
  state.next = null;
  renderList();
  load();
});
 $('owner-filter').addEventListener('change',()=>{if(['submission','resource','product'].includes(state.kind)){if($('owner-filter').value!=='pending')$('owner-stage').value='';state.items=[];state.next=null;renderList();load();}else renderList();}); $('owner-refresh').addEventListener('click',()=>load()); $('owner-more').addEventListener('click',()=>load(true));
function field(name,label,value,options={}) {
  const wrapper=element('label',label); let input;
  if(options.choices){input=element('select');options.choices.forEach(choice=>input.add(new Option(choice,choice)));}
  else input=element(options.rows?'textarea':'input');
  input.name=name; input.id=`edit-${name}`; if(input.tagName==='INPUT')input.type=options.type||'text';
  if(options.rows)input.rows=options.rows;if(options.max)input.maxLength=options.max;if(options.min)input.min=options.min;if(options.maxNumber)input.max=options.maxNumber;
  input.required=options.required!==false; input.value=value??''; input.readOnly=options.readonly||false;
  if(options.type==='checkbox'){wrapper.className='owner-inline-check';input.required=false;input.value='on';input.checked=value===true;}
  if(options.type==='file'){input.required=false;input.accept='image/png,image/jpeg,image/webp';}
  wrapper.append(input);if(options.help)wrapper.append(element('span',options.help,'field-help'));$('owner-fields').append(wrapper);return input;
}
function renderFollowUp(record) {
  const section = element('details', undefined, 'owner-editor-section owner-private');
  const title = element('summary', 'Private owner follow-up');
  const fields = element('div', undefined, 'owner-launch-fields');
  const flag = element('input');
  flag.type = 'checkbox';
  flag.checked = record.ownerFollowUp?.open === true;
  const flagLabel = element('label', undefined, 'owner-inline-check');
  flagLabel.append(flag, ' Needs follow-up');
  const noteLabel = element('label', 'Owner note');
  const note = element('textarea');
  note.rows = 3;
  note.maxLength = 1500;
  note.setAttribute('data-private', '');
  note.setAttribute('data-sentry-mask', '');
  note.value = record.ownerFollowUp?.note || '';
  noteLabel.append(note);
  const save = element('button', 'Save follow-up', 'button');
  save.type = 'button';
  save.disabled = true;
  fields.addEventListener('input', () => {
    state.followUpDirty = flag.checked !== (state.record.ownerFollowUp?.open === true) ||
      note.value.trim() !== (state.record.ownerFollowUp?.note || '');
    save.disabled = !state.followUpDirty || state.busy;
  });
  save.addEventListener('click', async () => {
    if (state.busy || !state.followUpDirty) return;
    state.busy = true;
    save.disabled = note.disabled = flag.disabled = true;
    try {
      const data = await api('', {
        action: 'save-follow-up', id: record.id, revision: state.record.revision,
        note: note.value, open: flag.checked,
      });
      if (!state.record) return;
      Object.assign(state.record, { revision: data.revision, ownerFollowUp: data.followUp });
      note.value = data.followUp.note;
      state.followUpDirty = false;
      message('Private follow-up saved.', true);
      await load();
    } catch (error) { message(errorText(error), true); }
    finally {
      state.busy = false;
      note.disabled = flag.disabled = false;
      save.disabled = !state.followUpDirty;
    }
  });
  fields.append(flagLabel, noteLabel, element('p', 'Visible only in this owner dashboard.', 'quiet'), save);
  section.append(title, fields);
  section.open = flag.checked;
  $('owner-follow-up-editor').append(section);
}
function renderEditor(record) {
  state.record=record; state.dirty=false; state.followUpDirty=false;
  $('owner-follow-up-editor').replaceChildren(); $('owner-editor-form').querySelector('.owner-review-summary')?.remove(); $('owner-fields').replaceChildren(); $('owner-private-details').replaceChildren(); $('owner-editor-actions').replaceChildren(); message('',true);
  $('owner-editor-title').textContent=isProject()?'Review project':record.revision?`Edit ${state.kind==='resource'?'article':'product'}`:`New ${state.kind==='resource'?'article':'product'}`;
  if(isProject()){
    const summary=element('section',undefined,'owner-review-summary');
    if(record.image){const preview=element('img',undefined,'owner-review-image');preview.src=record.image;preview.alt=`Submitted image for ${record.name}`;summary.append(preview);}
    const summaryCopy=element('div');summaryCopy.append(element('span',statusLabel(record),'tag'),projectBadgeTag(record),element('h3',record.name),element('p',record.description),element('p',`${record.submitterRole==='hunter'?`Submitted by ${record.creator} (not the maker)`:record.creator} · ${record.category}`,'quiet'));
    const launch = launchDetails(record);
    if (launch) summaryCopy.append(element('p', launch, 'quiet'));
    if (record.status === 'pending' && record.launch?.kind === 'free' && !record.launch.badgeVerifiedAt && !record.launch.ownerApprovedAt && !record.launch.planApprovedAt) {
      const check = element('button', 'Check saved website for badge', 'button');
      check.type = 'button';
      check.id = 'owner-check-badge';
      check.addEventListener('click', async () => {
        if (state.busy) return;
        if (state.dirty || state.followUpDirty) return message('Save your edits before checking the badge.', true);
        state.busy = true;
        check.disabled = true;
        message('Checking the project website…', true);
        try {
          const result = await api('', { action: 'check-project-badge', id: record.id });
          if (!result.verified) return message(result.message, true);
          const latest = await api(`?action=detail&kind=submission&id=${encodeURIComponent(record.id)}`);
          if (!state.csrf) return;
          if (state.dirty || state.followUpDirty) return message('Badge found. Reopen the project to load its new revision before saving.', true);
          renderEditor(latest.record);
          message(result.published ? 'Badge found. The launch is now public.' : 'Badge found. The launch date is confirmed.', true);
          await Promise.all([load(), refreshOverview()]);
        } catch (error) { message(errorText(error), true); }
        finally { state.busy = false; check.disabled = false; }
      });
      summaryCopy.append(check, element('p', 'A verified badge confirms the date. If the date has passed, the launch can go live immediately.', 'quiet'));
      if (!record.promotion && freeLaunchTime(record) > Date.now()) {
        const queue = element('button', 'Approve for scheduled launch', 'button');
        queue.type = 'submit';
        queue.value = 'queue-free';
        summaryCopy.append(queue, element('p', 'Locks the scheduled date with owner approval. The project stays private until launch.', 'quiet'));
      }
    }
    const projectLink=element('a','Open project ↗','button');projectLink.href=record.url;projectLink.target='_blank';projectLink.rel='noopener noreferrer';summaryCopy.append(projectLink);
    if(record.status==='pending'&&!record.promotion?.requested&&record.launch?.kind!=='free'){const approve=element('button','Approve & publish','button primary');approve.type='submit';approve.value='approved';summaryCopy.append(approve);summaryCopy.append(element('p','Publishes this project in Discover. Review its image, link, and description first.','quiet'));}
    else if(record.status==='pending'&&record.promotion?.requested&&!record.promotion.included)summaryCopy.append(element('p','Review the membership or purchase details below before approving.','quiet'));
    summary.append(summaryCopy);$('owner-editor-form').prepend(summary);
    const details=element('section',undefined,'owner-private');details.append(element('p','Private review details','eyebrow'));
    for(const [label,value] of [['Email',record.email],['Social handle',record.social],['Notes',record.notes],['Promo order reference',record.promotion?.receiptReference],['Project display permission',record.consent?'Confirmed':'Not confirmed'],['One-time follow-up email permission',record.emailOutreachConsent===true&&record.emailOutreachConsentedAt?`Confirmed ${record.emailOutreachConsentedAt}`:'Not given'],['Submitted',record.date]])if(value)details.append(element('p',`${label}: ${value}`));
    const link=element('a','Visit submitted project →');link.href=record.url;link.target='_blank';link.rel='noopener noreferrer';details.append(link);$('owner-private-details').append(details);
    renderFollowUp(record);
    field('name','Project name',record.name,{max:120});field('creator','Creator name',record.creator,{max:100});field('url','Project URL',record.url,{type:'url',max:500});field('description','Public description',record.description,{rows:4,max:600});field('category','Category',record.category,{choices:!record.category||projectCategories.includes(record.category)?projectCategories:[record.category,...projectCategories]});field('socialUrl','Creator profile URL',record.socialUrl,{type:'url',max:500,required:false,help:'Use the complete profile link after verifying the submitted handle.'});
    field('reviewFeedback','Private feedback for this creator',record.reviewFeedback||'',{rows:4,max:1500,required:false,help:'Shown only in the verified submitter account after you save. Do not include internal notes.'});
    if(record.promotion?.requested && !['instant-launch','founding-membership'].includes(record.promotion.included)){
      $('owner-fields').append(element('h2','Paid promotion review'));
      $('owner-fields').append(element('p','In Stripe, match this submission email and order reference to a completed Digivated promo purchase. Confirm it is not refunded or disputed and has not been used for another promotion. This checkbox records your manual verification; it does not contact Stripe.','quiet'));
      field('promotionVerified','I verified the Digivated promo purchase in Stripe',record.promotion.verified,{type:'checkbox'});
    }
    if(record.launch?.kind==='free'&&!record.launch.instant&&record.status==='pending'&&Number.isFinite(freeLaunchTime(record)))field('launchAt','Launch date (daily, 9:00 AM Eastern)',freeLaunchDateInput(freeLaunchTime(record)),{type:'date',help:'Pick a date. The launch queue publishes it on that morning once the badge is verified.'});
    field('pick','Digivated Pick',record.pick,{type:'checkbox'});
    $('owner-fields').append(element('h2','Launch page'));
    $('owner-fields').append(element('p',record.pagePublished?'Launch page is published. Saving page edits creates a private draft and unpublishes the current page.':'Launch page is private. Directory approval alone does not publish a page.','quiet'));
    field('pageBio','Creator bio (optional)',record.page?.bio||'',{rows:3,max:600,required:false,help:'Only use a bio supplied or approved by the creator.'});
    field('upload','Replace primary screenshot (optional)','',{type:'file',required:false,help:'JPG, PNG or WebP up to 500 KB. Published only after approval.'});
    field('pageAlt','Primary screenshot description',record.page?.alt||'',{max:240,required:false});
    field('pageCtaLabel','Page call to action',record.page?.ctaLabel||'Visit project',{choices:['Visit project','Try the app','Join the waitlist']});
    field('pageCtaUrl','Call to action destination',record.page?.ctaUrl||record.url,{type:'url',max:500});
    field('pageConsent','I verified permission to publish this launch page, including its creator bio, links and screenshots',record.page?.consent===true,{type:'checkbox'});
    for(let index=0;index<3;index++){
      field(`gallery${index}`,`Gallery screenshot ${index+1} (optional)`,'',{type:'file',required:false,help:'Resized to 1600 px and compressed before saving. JPG, PNG or WebP.'});
      field(`galleryAlt${index}`,`Gallery screenshot ${index+1} description`,record.page?.gallery?.[index]?.alt||'',{max:240,required:false});
    }
    field('clearGallery','Remove existing gallery',false,{type:'checkbox'});

  }else{
    field('id',state.kind==='resource'?'Article URL slug':'Product identifier',record.id,{max:100,readonly:!!record.revision,help:'Lowercase letters, numbers and hyphens. This stays fixed after the first save.'});
    field(state.kind==='resource'?'title':'name',state.kind==='resource'?'Article title':'Product name',record.title||record.name,{max:160});field('description','Short description',record.description,{rows:3,max:600});
    if(state.kind==='resource'){
      field('category','Topic',normalizeResourceCategory(record.category||'Technology & AI'),{choices:resourceCategories});field('publishedDate','Publication date',record.publishedDate||new Date().toISOString().slice(0,10),{type:'date'});field('readingTime','Reading time (minutes)',record.readingTime||3,{type:'number',min:1,maxNumber:180});field('content','Article content',record.content,{rows:14,max:50000,help:'Use blank lines between paragraphs. Start a line with ## for a section heading. HTML is displayed as text.'});field('related','Related article slugs',(record.related||[]).join(', '),{required:false,max:1200,help:'Optional, comma-separated slugs of published articles.'});
    }else{field('url','Existing product page URL',record.url,{type:'url',max:500,help:'Link to the product’s existing page. This does not create or change a checkout.'});field('label','Short product label',record.label,{required:false,max:160});}
    field('upload','Cover image (optional)','',{type:'file',required:false,help:'JPG, PNG, or WebP, up to 500 KB.'});
  }
  if(record.image){const image=element('img',undefined,'owner-editor-image');image.src=record.image;image.alt='Submitted image preview';$('owner-fields').append(image);field('removeImage','Remove image',false,{type:'checkbox'});}
  const badgeHold = isBadgeHold(record);
  const statuses = statusOptions[recordKind(state.kind)];
  field('status','Status',record.status,{choices:badgeHold ? ['pending'] : statuses});
  if(isProject()){
    const heading=[...$('owner-fields').querySelectorAll('h2')].find(h=>h.textContent==='Launch page');
    if(heading){const details=element('details',undefined,'owner-editor-section'),summary=element('summary','Launch page & screenshots'),fields=element('div',undefined,'owner-launch-fields');details.append(summary,fields);heading.before(details);let next=heading.nextSibling;heading.remove();const statusField=$('edit-status').closest('label');while(next&&next!==statusField){const current=next;next=current.nextSibling;fields.append(current);}}
  }
  const save=element('button','Save changes','button');save.type='submit';save.value='save';$('owner-editor-actions').append(save);
  if (badgeHold) {
    const restore = element('button', 'Restore original listing', 'button primary');
    restore.type = 'button';
    restore.addEventListener('click', async () => {
      if (state.busy) return;
      if (state.dirty || state.followUpDirty) return message('Save your edits before restoring the listing.', true);
      if (!confirm('Put this listing back on the public site with its original launch date?')) return;
      state.busy = true;
      restore.disabled = true;
      try {
        await api('', { action: 'restore-legacy-badge-hold', id: record.id, revision: record.revision || 0 });
        const { record: restored } = await api(`?action=detail&kind=submission&id=${encodeURIComponent(record.id)}`);
        renderEditor(restored);
        message('Restored to the public site.', true);
        await Promise.all([load(), refreshOverview()]);
      } catch (error) { message(errorText(error), true); }
      finally { state.busy = false; restore.disabled = false; }
    });
    $('owner-editor-actions').append(restore);
  } else if(isProject())for(const [status,label] of [['approved',record.launch?.kind==='free'&&record.status==='pending'?'Publish now':'Approve & publish'],['featured','Make Featured Build'],['rejected','Reject'],['archived','Archive']]){
    if (status === record.status && status === 'archived') continue;
    const button=element('button',status==='approved'&&record.status==='pending'&&!record.promotion?.requested&&record.launch?.kind!=='free'?'Approve with edits':status==='approved'&&record.status==='archived'?'Restore & publish':label,status==='approved'?'button primary':'button');button.type='submit';button.value=status;button.disabled=status==='featured'&&!['approved','featured'].includes(record.status);$('owner-editor-actions').append(button);
  }
  else {const button=element('button','Publish','button');button.type='submit';button.value='published';$('owner-editor-actions').append(button);}
  if(isProject()){
    for(const [value,label] of [['draft','Save launch draft'],['publish','Publish launch page'],['unpublish','Unpublish launch page']]){const button=element('button',label,'button');button.type='submit';button.value='page-'+value;$('owner-editor-actions').append(button);}
    if(record.page){const preview=element('a','Preview saved draft','button');preview.href=`/api/admin?action=preview&kind=submission&id=${record.id}`;preview.target='_blank';preview.rel='noopener';$('owner-editor-actions').append(preview);}
  }
  $('owner-editor-actions').append(element('p','Saving an approved or published item updates the public site. Drafts, pending, rejected, and archived items stay private.','quiet'));
}
async function openRecord(id, focusId){const kind=state.kind;const request=++state.editorRequest;message('Opening item…');try{const data=await api(`?action=detail&kind=${recordKind(kind)}&id=${encodeURIComponent(id)}`);if(kind!==state.kind||request!==state.editorRequest||!state.csrf)return;renderEditor(data.record);$('owner-editor').showModal();if(focusId)$(focusId)?.focus();message('');}catch(error){message(errorText(error));}}
$('owner-guest-comments').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  async function scan(apply) {
    let count = 0;
    let offset = 0;
    do {
      const data = await api('', { action: 'legacy-guest-comments', offset, apply });
      count += data.count;
      offset = data.next;
    } while (offset !== null);
    return count;
  }
  try {
    message('Checking for old guest project comments…');
    const count = await scan(false);
    if (!count) { message('No old guest project comments found.'); return; }
    if (!confirm(`Remove ${count} old guest project comment${count === 1 ? '' : 's'} from the site?`)) { message('Cleanup canceled.'); return; }
    message('Removing old guest project comments…');
    const removed = await scan(true);
    await load();
    await refreshOverview();
    message(`Removed ${removed} old guest project comment${removed === 1 ? '' : 's'}.`);
  } catch (error) {
    message(errorText(error));
  } finally {
    button.disabled = false;
  }
});
$('owner-create').addEventListener('click',()=>{renderEditor({id:'',revision:0,status:'draft'});$('owner-editor').showModal();});
$('owner-editor-form').addEventListener('input',()=>state.dirty=true);
$('owner-editor-form').addEventListener('invalid',event=>{const section=event.target.closest('details');if(section)section.open=true;},true);
function closeEditor(event){if(state.busy){event?.preventDefault();return;}if((state.dirty||state.followUpDirty)&&!confirm('Discard unsaved changes?')){event?.preventDefault();return;}$('owner-editor').close();state.dirty=false;state.followUpDirty=false;state.record=null;$('owner-follow-up-editor').replaceChildren();$('owner-fields').replaceChildren();$('owner-private-details').replaceChildren();}
$('owner-close').addEventListener('click',closeEditor);$('owner-editor').addEventListener('cancel',event=>{event.preventDefault();closeEditor(event);});
window.addEventListener('beforeunload',event=>{if(state.dirty||state.followUpDirty){event.preventDefault();event.returnValue='';}});
$('owner-editor-form').addEventListener('submit',async event=>{
  event.preventDefault();if(state.busy)return;
  if (state.followUpDirty) return message('Save your private follow-up before saving project edits.', true);
  const queueFree = event.submitter?.value === 'queue-free';
  if (queueFree && state.dirty) return message('Save your changes before approving the scheduled launch.', true);
  if(!queueFree && (event.submitter?.value==='approved' || $('edit-status')?.value==='approved') && state.record?.status==='pending' && state.record.launch?.kind==='free' && !confirm('Publish this free launch now instead of using the badge and scheduled date?'))return;
  state.busy=true;const buttons=[...$('owner-editor-form').querySelectorAll('button[type=submit]')];buttons.forEach(b=>b.disabled=true);message('Saving…',true);
  try{
    const formData=new FormData(event.currentTarget);const record=Object.fromEntries([...formData].filter(([name])=>name!=='upload'));
    record.id=isProject()?state.record.id:record.id;record.revision=state.record.revision||0;record.pick=formData.get('pick')==='on';record.removeImage=formData.get('removeImage')==='on';
    if (queueFree) {
      record.status = 'pending';
      record.approveFreeLaunch = true;
    } else if(event.submitter?.value?.startsWith('page-'))record.pageAction=event.submitter.value.slice(5);
    else if(event.submitter?.value&&event.submitter.value!=='save')record.status=event.submitter.value;
    if(isProject()){
      if($('owner-editor-form').elements.namedItem('promotionVerified')) record.promotionVerified=formData.get('promotionVerified')==='on';
      const gallery=formData.get('clearGallery')==='on'?[]:[...(state.record.page?.gallery||[])];
      for(let index=0;index<3;index++){
        const file=formData.get(`gallery${index}`);const alt=formData.get(`galleryAlt${index}`)||'';
        if(file?.size)gallery[index]={image:await optimizedImage(file),alt};
        else if(gallery[index])gallery[index]={...gallery[index],alt};
      }
      record.page={bio:formData.get('pageBio'),alt:formData.get('pageAlt'),ctaLabel:formData.get('pageCtaLabel'),ctaUrl:formData.get('pageCtaUrl'),consent:formData.get('pageConsent')==='on',gallery:gallery.filter(Boolean)};
    }
    const file=formData.get('upload');if(file?.size){if(file.size>500*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Use a JPG, PNG, or WebP image up to 500 KB.');record.image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Could not read image.'));reader.readAsDataURL(file);});}
    const data=await api('',{action:'save',kind:recordKind(state.kind),record});renderEditor(data.record);state.dirty=false;
    const savedMessage=queueFree ? 'Owner approved. Launch date locked.' : record.pageAction ? (data.record.pagePublished?'Saved. Launch page is published.':'Saved. Launch page is private.') : ['approved','featured','published'].includes(data.record.status)?'Saved. This item is now public.':'Saved. This item is not public.';
    const emailMessage=data.notification==='sent'?' The creator was emailed.':data.notification==='unavailable'?' Email notifications are not configured yet.':data.notification==='failed'?' The creator email could not be sent. The project was saved.':'';
    message(savedMessage+emailMessage,true);await Promise.all([load(), refreshOverview()]);
  }catch(error){message(errorText(error),true);if(!state.csrf)message(errorText(error));}
  finally{state.busy=false;$('owner-editor-form').querySelectorAll('button[type=submit]').forEach(button=>button.disabled=button.value==='featured'&&!['approved','featured'].includes(state.record?.status));}
});
api().then(data=>signedIn(data.csrf)).catch(error=>{signedOut();message(error.message.includes('Sign in')?'':errorText(error));});

async function optimizedImage(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)throw new Error('Choose a JPG, PNG or WebP up to 8 MB.');
  const bitmap=await createImageBitmap(file);const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  let result=canvas.toDataURL('image/webp',.82);
  if(result.length>680000)result=canvas.toDataURL('image/webp',.55);
  if(result.length>680000)throw new Error('Screenshot is too detailed. Resize it before uploading.');
  return result;
}


$('owner-duplicates').addEventListener('click', async () => {
  const button = $('owner-duplicates');
  button.disabled = true;
  try {
    const { count } = await api('', { action: 'archive-duplicate-projects' });
    if (!count) {
      message('No duplicate live projects tied to the same account.');
      return;
    }
    if (!confirm(`Archive ${count} duplicate projects? This keeps one per verified account, prioritizing verified promotions, then featured status, then the oldest listing.`)) return;
    const result = await api('', { action: 'archive-duplicate-projects', apply: true });
    await Promise.all([selectKind('archive'), refreshOverview()]);
    message(`Archived ${result.count} duplicate projects.`);
  } catch (error) {
    message(errorText(error));
  } finally {
    button.disabled = false;
  }
});

// Permanent cleanup of stuck submissions (pending, never approved or never paid).
// The server previews the exact rows; only those confirmed ids are deleted, and each is rechecked.
$('owner-stuck').addEventListener('click', async () => {
  const button = $('owner-stuck');
  button.disabled = true;
  try {
    const { items } = await api('', { action: 'stuck-submissions' });
    if (!items.length) { message('No stuck submissions. Badge launches, member spotlights and live projects are never included.'); return; }
    const names = items.slice(0, 15).map(item => `• ${item.name || item.id}${item.creator ? ' — ' + item.creator : ''}${item.stage === 'payment' ? ' (unpaid checkout)' : ''}`).join('\n');
    const more = items.length > 15 ? `\n…and ${items.length - 15} more` : '';
    if (!confirm(`Permanently delete ${items.length} stuck submission${items.length === 1 ? '' : 's'}?\n\n${names}${more}\n\nThis cannot be undone. Badge launches, member spotlights and live projects are kept.`)) return;
    const { count } = await api('', { action: 'delete-stuck-submissions', ids: items.map(item => item.id) });
    await load();
    message(`Deleted ${count} stuck submission${count === 1 ? '' : 's'}.`);
  } catch (error) {
    message(errorText(error));
  } finally {
    button.disabled = false;
  }
});

const menu=$('flight-menu');
function deskMenu(open){
  menu.setAttribute('aria-expanded',String(open));
  menu.textContent=open?'Close menu −':'Workspace menu ＋';
}
menu.onclick=()=>deskMenu(menu.getAttribute('aria-expanded')!=='true');
$('desk-sections').addEventListener('click',e=>{if(e.target.closest('button,a'))deskMenu(false);});
