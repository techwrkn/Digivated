import { REPUTATION_AWARDS } from '../lib/reputation.mjs';
const $ = id => document.getElementById(id);
import {preference,period,recent} from './desk-window.js';
const state={csrf:'',items:[],panel:'wall'};
let wallRequest=0,revision=0,filter='all';
const element = (tag, text, className) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; };
let noticeTimer;
function message(text, editor = false) {
  if(!editor){
    clearTimeout(noticeTimer);
    if(state.csrf && text)noticeTimer=setTimeout(()=>{if($('owner-status').textContent===text)$('owner-status').textContent='';},6000);
  } const node = $(editor ? 'owner-editor-status' : 'owner-status'); node.textContent = text; }
function signedOut(){
 resetQueueEditor();clearDesk();wallRequest++;revision++;state.items=[];state.projects=new Map();state.csrf='';
 for(const id of ['owner-wall-list','owner-wall-status','room-feed','room-status','room-tabs','auto-state'])$(id).replaceChildren();
 $('room-query').value='';$('owner-wall-metrics').hidden=true;
 $('owner-dashboard').hidden=true;$('owner-login').hidden=false;$('owner-logout').hidden=true;
}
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
const wallStatuses = { active: 'Live', queued: 'Queued', paused: 'Paused', deleted: 'Removed' };
const wallDay = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
function wallDate(value) {
  return value && Number.isFinite(Date.parse(value)) ? wallDay.format(new Date(value)) : '';
}
const DAILY_FREE_LAUNCHES=10; // Matches the cap in owner_listing_change.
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
    if(!free&&queued.filter(x=>x.queue_release_date===date).length<DAILY_FREE_LAUNCHES)free=date;
    if(i<=7||date===free) dates.add(date);
  }
  $('flight-info').textContent='Last '+period()+' days and all upcoming launches. '+queued.length+' queued across '+new Set(queued.map(x=>x.user_id)).size+' makers. Next opening '+wallDate(free)+' UTC.';
  for (const d of [...dates].sort()) {
    const n=queued.filter(x=>x.queue_release_date===d).length;
    const b=deskButton(new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'}),()=>{dayFilter=dayFilter===d?'':d;renderDesk();});
    b.setAttribute('aria-pressed',String(dayFilter===d));
    const meter=element('span');for(let i=0;i<DAILY_FREE_LAUNCHES;i++)meter.append(element('i','',i<n?'taken':''));
    b.append(meter,element('small',n>=DAILY_FREE_LAUNCHES?'Full':n+' / '+DAILY_FREE_LAUNCHES+' booked')); days.append(b);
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
    roster=data.items.filter(x=>x.status==='queued'||recent(x.created_at)||recent(x.launched_at)).map(x=>({...x,openCount:counts.get(x.user_id)||0}));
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
  ai.replaceChildren(element('strong','Pilot'),element('small','Reviews saved copy only. No messages are sent.'),options,answer);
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
        resetQueueEditor();message(r.name+' — '+wallStatuses[result.status]+' '+wallDate(result.date));dayFilter='';if(state.panel==="accounts")await load();else await refreshWall();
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
    if(state.panel==="accounts")await load();else await refreshWall();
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
function signedIn(csrf) { state.csrf = csrf; $('owner-password').value = ''; $('owner-login').hidden = true; $('owner-dashboard').hidden = false; $('owner-logout').hidden = false; message('');return navigate(); }
const form = $('owner-login-form'); form.querySelector('button').disabled = false;
form.addEventListener('submit', async event => {
  event.preventDefault(); const button = form.querySelector('button'); button.disabled = true; message('Signing in…');
  try { const data = await api('',{ action:'login',password:$('owner-password').value }); await signedIn(data.csrf); }
  catch (error) { message(errorText(error)); } finally { $('owner-password').value = ''; button.disabled = false; }
});
$('owner-logout').addEventListener('click', async () => {
  if(queueDialog.open)return;
  try { await api('',{action:'logout'}); signedOut(); message('You have signed out.'); } catch (error) { message(errorText(error)); }
});
const menu=$('flight-menu');
function deskMenu(open){
  menu.setAttribute('aria-expanded',String(open));
  menu.textContent=open?'Close menu −':'Workspace menu ＋';
}
menu.onclick=()=>deskMenu(menu.getAttribute('aria-expanded')!=='true');
$('desk-sections').addEventListener('click',e=>{if(e.target.closest('button,a'))deskMenu(false);});
const rooms=['wall','accounts','threads','comments'];
const query=$('room-query');
const entries=r=>state.projects?.get(r.id)||[];
const accountStatus=r=>Date.parse(r.bannedUntil)>Date.now()?'blocked':r.confirmedAt?'verified':'unverified';
function navigate(){
 if(!state.csrf)return;
 if(queueDialog.open){closeQueueEditor();if(queueDialog.open)return;}
 const key=location.hash.slice(1);
 const room=[...rooms,'settings'].includes(key)?key:preference('home',rooms);
 state.panel=room;revision++;state.items=[];state.projects=new Map();
 document.querySelectorAll('[data-room]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.room===room)));
 $('owner-wall').hidden=room!=='wall';$('preferences').hidden=room!=='settings';
 $('inbox').hidden=['wall','settings'].includes(room);
 query.value='';filter='all';$('room-feed').replaceChildren();$('room-tabs').replaceChildren();
 if(room==='wall')return refreshWall();
 if(room==='settings')return settings();
 $('room-label').textContent='LAST '+period()+' DAYS';
 $('room-title').textContent=room[0].toUpperCase()+room.slice(1);
 $('room-note').textContent={accounts:'Recent signups first. Search any account by email, ID or project.',threads:'Read discussions, pin standout posts and restore removed threads.',comments:'Review replies, feedback and publication consent.'}[room];
 query.placeholder=room==='accounts'?'Email, account ID or product':'Search author, topic or text';
 return load();
}
window.addEventListener('hashchange',navigate);
document.querySelectorAll('[data-room]').forEach(b=>b.onclick=()=>{if(location.hash==='#'+b.dataset.room)navigate();else location.hash=b.dataset.room;});
async function load(){
 const token=++revision,kind=state.panel;
 const accounts=kind==='accounts';
 const map=new Map();
 let cursor=accounts?1:0;
 $('room-status').textContent='Refreshing…';
 try{
  const projects=accounts?api('?action=desk').catch(()=>null):null;
  do{
    const data=await api('?action='+kind+(accounts?'&page=':'&offset=')+cursor);
    if(token!==revision)return;
    state.reputation=!!data.reputation;
    for(const item of data.items)if(accounts||recent(item.createdAt||item.date))map.set(item.id,item);
    if(!accounts&&data.items.length&&data.items.every(i=>!recent(i.createdAt||i.date)))break;
    cursor=data.next;
  }while(cursor);
  const rosterData=await projects;
  if(token!==revision)return;
  state.projects=new Map();
  for(const item of rosterData?.items||[]){
    if(!state.projects.has(item.user_id))state.projects.set(item.user_id,[]);
    state.projects.get(item.user_id).push(item);
  }
  state.missing=accounts&&!rosterData;
  state.items=[...map.values()].sort((a,b)=>Date.parse(b.createdAt||b.date)-Date.parse(a.createdAt||a.date));
  renderInbox();
 }catch(error){if(token===revision)$('room-status').textContent=errorText(error);}
}
function renderInbox(){
 const kind=state.panel,accounts=kind==='accounts',q=query.value.toLowerCase().trim();
 const tabs=$('room-tabs'),list=$('room-feed');
 tabs.replaceChildren();list.replaceChildren();
 const matches=state.items.filter(r=>{
   if(accounts&&!q&&!recent(r.createdAt)&&accountStatus(r)!=='blocked')return false;
   return [r.email,r.id,r.title,r.name,r.body,r.forum,r.authorName,r.itemId,...entries(r).flatMap(x=>[x.name,x.profile?.handle,x.profile?.name,x.url])].join(' ').toLowerCase().includes(q);
 });
 const types=accounts?['verified','unverified','blocked']:kind==='threads'?['published','pinned','removed']:['pending','approved','rejected'];
 const accepts=(r,k)=>k==='all'?(!accounts||!!q||recent(r.createdAt)):(accounts?accountStatus(r)===k:k==='pinned'?r.pinned:r.status===k);
 for(const k of ['all',...types]){
   const btn=deskButton((k==='all'&&accounts&&!q?'Recent':k==='blocked'&&!q?'All blocked':k[0].toUpperCase()+k.slice(1))+'  '+matches.filter(r=>accepts(r,k)).length,()=>{filter=k;renderInbox();});
   btn.setAttribute('aria-pressed',String(filter===k));tabs.append(btn);
 }
 const items=matches.filter(r=>accepts(r,filter));
 $('room-status').textContent=(items.length?items.length+' matching '+kind:'No matches in this view.')+(state.missing?' Project data unavailable. Refresh to retry.':'');
 for(const record of items){
   const row=element('article',undefined,'review-row'),copy=element('div');
   if(accounts){
     const blocked=accountStatus(record)==='blocked',projects=entries(record);
     const maker=projects[0]?.profile;
     const info=element('details'),title=element('summary');
     title.append(element('span',(maker?.name||record.email||'?').slice(0,2).toUpperCase(),'initials'),element('strong',record.email||record.id),element('span',accountStatus(record),'tag'));
     info.append(title,element('p',[maker?.name,maker?.handle&&'@'+maker.handle,record.providers.join(', ')].filter(Boolean).join(' / ')),element('p',record.id));
     for(const x of projects){
       const link=deskButton(x.name+'  /  '+wallStatuses[x.status],()=>openQueueEditor(x,link));info.append(link);
     }
     const action=deskButton(blocked?'Restore sign-in':'Block future sign-ins',async()=>{
       if(!confirm(action.textContent+' for '+(record.email||record.id)+'? Existing sessions may remain valid until expiry.'))return;
       action.disabled=true;const token=revision;
       try{const result=await api('',{action:'account-status',id:record.id,operation:blocked?'unblock':'block'});
       if(token===revision){Object.assign(record,result.user);renderInbox();message('Account updated.');}}
       catch(e){message(errorText(e));}finally{action.disabled=false;}
     },'access-action');
     info.append(action);
     row.append(info,element('p','Joined '+wallDate(record.createdAt)+'   /   Last sign-in '+(wallDate(record.lastSignInAt)||'never')+(state.missing?'':'   /   '+projects.length+' projects'),'quiet'));
     list.append(row);continue;
   }
    if(kind==='threads'){
      copy.append(element('span',record.status,'tag'));if(record.pinned)copy.append(element('span','Pinned','tag'));
      copy.append(element('h2',record.title),element('p',`${record.authorName} · ${record.forum} · ${record.createdAt?.slice(0,10)}`,'quiet'),element('p',record.body));
      const view=element('a','Open thread','button');view.href=`/threads/${record.slug}`;view.target='_blank';view.rel='noopener';
      const actions=element('div',undefined,'actions');actions.append(view);
      const choices=[[record.status==='removed'?{status:'published'}:{status:'removed'},record.status==='removed'?'Restore':'Remove'],[{pinned:!record.pinned},record.pinned?'Unpin':'Pin to top']];
      for(const [change,label] of choices){const button=element('button',label,'button');button.type='button';button.addEventListener('click',async()=>{if(label==='Remove'&&!confirm(`Remove “${record.title}” from Threads?`))return;button.disabled=true;try{await api('',{action:'moderate-thread',id:record.id,...change});message(`${label} done.`);if(state.panel===kind)await load();}catch(error){button.disabled=false;message(errorText(error));}});actions.append(button);}
      row.append(copy,actions);list.append(row);continue;
    }
    if(kind==='comments'){
      const packetFeedback=record.purpose==='packet-feedback';
      copy.append(element('span',record.status,'tag'),element('h2',packetFeedback?'Packet trial feedback':record.type==='project'?'Project comment':record.type==='thread'?'Thread comment':'Resource comment'),element('p',`${record.name} · ${record.itemId} · ${record.date?.slice(0,10)}`,'quiet'),element('p',record.body));
      if(packetFeedback)copy.append(element('p',record.quoteConsent?'Author permits a public quote. Approve only genuine feedback you have reviewed.':'Private feedback. No permission to publish.','quiet'));
      const actions=element('div',undefined,'actions');
      const choices=record.status==='pending'?[['approved',packetFeedback?'Approve public quote':'Approve'],['rejected','Reject']]:record.status==='approved'&&record.purpose==='project-feedback'?[['rejected','Hide feedback']]:[];
      for(const [value,label] of choices){if(value==='approved'&&packetFeedback&&!record.quoteConsent)continue;const button=element('button',label,'button');button.type='button';button.addEventListener('click',async()=>{if(value==='rejected'&&!confirm(label+' this comment?'))return;button.disabled=true;try{await api('',{action:'moderate-comment',id:record.id,status:value});message(value==='approved'?'Comment published.':label==='Hide feedback'?'Feedback hidden.':'Comment rejected.');if(state.panel===kind)await load();}catch(error){button.disabled=false;message(errorText(error));}});actions.append(button);}
      if (state.reputation && record.visitReview && record.status === 'approved') copy.append(verificationForm(record));
      row.append(copy,actions);list.append(row);continue;
    }
 }
}
$('room-refresh').onclick=load;
query.oninput=renderInbox;
const auto=$('auto-toggle');
async function settings(){
 $('home-room').value=preference('home',rooms);$('window-days').value=String(period());
 auto.disabled=true;
 try{const info=await api('?action=news-status');
 if(!state.csrf)return;
 $('auto-state').textContent=!info.enabled?'Automatic publishing is disabled.':info.paused?'Scheduled checks paused.':'Scheduled checks running.';
 auto.textContent=info.paused?'Resume checks':'Pause checks';auto.disabled=!info.enabled;
 auto.onclick=async()=>{
   if(!confirm(auto.textContent+' for Digivated News?'))return;
   auto.disabled=true;
   try{await api('',{action:'news-pause',paused:!info.paused});await settings();}
   catch(e){message(errorText(e));auto.disabled=false;}
 };
 }catch(e){$('auto-state').textContent=errorText(e);auto.textContent='Unavailable';}
}
for(const [id,key] of [['home-room','home'],['window-days','days']])$(id).onchange=e=>{
 try{localStorage.setItem('desk:'+key,e.target.value);$('pref-status').textContent='Saved on this device.';}
 catch{$('pref-status').textContent='Browser storage unavailable.';}
};
api().then(data=>signedIn(data.csrf)).catch(error=>{signedOut();message(error.message.includes('Sign in')?'':errorText(error));});
