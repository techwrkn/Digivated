import {profileEditor} from './profile-editor.js';
import { mountHandleFields } from './handle-fields.js';
import { profileAssist } from './profile-assist.js';
import { fitFile } from './fit-image.js';
import { humanError } from '../lib/human-error.mjs';
import { celebrate } from './celebrate.js';
import { accountSession } from './account-session.js';
import { statsPanel } from './maker-stats-panel.js';
import { projectStage, trackerElement, badgeSteps, nextStepCopy, badgeLater } from './launch-tracker.js';

const state=document.getElementById('account-state');
if(state){
 const form=document.getElementById('account-sign-in'),panel=document.getElementById('account-signed-in'),list=document.getElementById('account-submissions');
 const callback=new URLSearchParams(location.hash.slice(1));
 const projectAnchor=/^#project-[a-z0-9_-]{1,100}$/i.test(location.hash)?location.hash:'';
 const clearAuthFragment=()=>{
  if(location.hash&&location.hash!=='#account-submissions'&&location.hash!==projectAnchor)history.replaceState(null,'',location.pathname+location.search);
 };
 const requestedTab = new URLSearchParams(location.search).get('tab');
 const signInDestination = projectAnchor ? '/dashboard' + projectAnchor
  : ['analytics', 'profile', 'settings'].includes(requestedTab) ? '/dashboard?tab=' + requestedTab : '';
 if(signInDestination)form.querySelector('a[href="/login"]').href='/login?next='+encodeURIComponent(signInDestination);
 const arrivingFromEmail=callback.has('access_token');
 const callbackError=callback.get('error_description');
 const recovering=callback.get('type')==='recovery'||new URLSearchParams(location.search).get('reset')==='password';
 const show=message=>{state.textContent=message;};
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function setupTabs(onSelect){
  const tabs=[...document.querySelectorAll('[data-account-tab]')];
  const select=(name,focus=false)=>{
   for(const tab of tabs){const on=tab.dataset.accountTab===name;tab.setAttribute('aria-selected',String(on));tab.tabIndex=on?0:-1;document.getElementById(tab.getAttribute('aria-controls')).hidden=!on;if(on&&focus)tab.focus();}
   onSelect(name);
   document.dispatchEvent(new CustomEvent('dg:account-tab',{detail:name}));
   const url=new URL(location.href);if(name==='projects')url.searchParams.delete('tab');else url.searchParams.set('tab',name);history.replaceState(null,'',url.pathname+url.search+url.hash);
  };
  tabs.forEach((tab,index)=>{tab.onclick=()=>select(tab.dataset.accountTab);tab.onkeydown=event=>{const step={ArrowRight:1,ArrowLeft:-1}[event.key];if(!step)return;event.preventDefault();select(tabs[(index+step+tabs.length)%tabs.length].dataset.accountTab,true);};});
  select(!projectAnchor&&tabs.some(tab=>tab.dataset.accountTab===requestedTab)?requestedTab:'projects');
 }
 async function boot(){
  const {state:authState,client,session,email}=await accountSession({ optional: !recovering });
  clearAuthFragment();
  if(recovering){
   document.querySelector('h1').textContent='Choose a new password.';
   document.querySelector('.page-intro .lede').textContent='Save a new password to get back to your Digivated account.';
   if(callbackError||!session||authState!=='signed-in'){
    form.hidden=false;show('This password reset link could not be verified. Request a fresh link from the login page.');return;
   }
   history.replaceState(null,'','/dashboard?reset=password');
   const reset=document.getElementById('account-password-reset'),submit=reset.querySelector('button');
   reset.hidden=false;show('Your reset link is verified. Choose your new password below.');
   reset.elements.password.focus();
   reset.onsubmit=async event=>{
    event.preventDefault();
    if(reset.elements.password.value!==reset.elements.confirmation.value){show('The passwords do not match. Please check them.');reset.elements.confirmation.focus();return;}
    submit.disabled=true;show('Saving your new password…');
    try{
     const {error}=await client.auth.updateUser({password:reset.elements.password.value});
     if(error)throw error;
     reset.reset();location.replace('/dashboard');
    }catch(error){show(humanError(error)||'Your password could not be saved. Please try again.');submit.disabled=false;}
   };
   return;
  }
  document.getElementById('account-sign-out').onclick=async()=>{const {error}=await client.auth.signOut();if(error){show('Could not sign out. Please try again.');return;}location.replace('/login');};
  if(authState==='signed-out'||authState==='unverified'){
   form.hidden=false;
   show(callbackError?'That link has expired or was already used. Request a new one below.':authState==='unverified'?'Use an emailed sign-in link to finish verifying this account.':'Sign in to view your projects. You can browse the site without an account.');
   return;
  }
  panel.hidden=false;
  document.getElementById('account-email').textContent=email||session?.user?.email||'';
  const projects = new Map();
  const statsCache = new Map();
  const selector = document.getElementById('analytics-project');
  const result = document.getElementById('analytics-result');
  function showAnalytics() {
   if (!panel.querySelector('#account-panel-analytics').hidden && projects.has(selector.value)) {
    const id = selector.value;
    if (!statsCache.has(id)) statsCache.set(id, statsPanel(projects.get(id), session));
    result.replaceChildren(statsCache.get(id));
   }
  }
  selector.onchange = showAnalytics;
  function updateOverview() {
   const items = [...projects.values()];
   const live = items.filter(item => projectStage(item).key === 'live');
   const counts = {total: items.length, live: live.length, scheduled: items.filter(item => projectStage(item).key === 'scheduled').length};
   const totals = document.getElementById('launch-totals');
   totals.hidden = false;
   for (const field of totals.querySelectorAll('[data-count]')) field.textContent = counts[field.dataset.count];
   const selected = selector.value;
   selector.replaceChildren(...live.map(item => new Option(item.name, item.id)));
   if (live.some(item => item.id === selected)) selector.value = selected;
   document.getElementById('analytics-picker').hidden = live.length < 2;
   if (!live.length) {
    result.replaceChildren(emptyLaunchState('No live launches yet', 'Analytics appear after your first launch goes live.'));
   }
   else showAnalytics();
  }
  setupTabs(name => { if (name === 'analytics') showAnalytics(); });
  // Delete account: open, type DELETE, confirm. The server clears site data, then removes the sign-in.
  const deleteOpen=document.getElementById('account-delete-open'),deleteForm=document.getElementById('account-delete-form'),deleteInput=document.getElementById('account-delete-confirm'),deleteStatus=document.getElementById('account-delete-status');
  if(deleteOpen&&deleteForm){
   deleteOpen.onclick=()=>{deleteForm.hidden=false;deleteOpen.hidden=true;deleteInput.focus();};
   document.getElementById('account-delete-cancel').onclick=()=>{deleteForm.reset();deleteStatus.textContent='';deleteForm.hidden=true;deleteOpen.hidden=false;deleteOpen.focus();};
   deleteForm.onsubmit=async event=>{
    event.preventDefault();
    if(deleteInput.value.trim()!=='DELETE'){deleteStatus.dataset.tone='error';deleteStatus.textContent='Type DELETE in capital letters to confirm.';deleteInput.focus();return;}
    const buttons=[...deleteForm.querySelectorAll('button')];buttons.forEach(button=>{button.disabled=true;});
    deleteStatus.dataset.tone='';deleteStatus.textContent='Deleting your account…';
    try{
     const current=(await client.auth.getSession())?.data?.session||session;
     const response=await fetch('/api/project-account?action=delete-account',{method:'POST',headers:{Authorization:`Bearer ${current.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({confirm:'DELETE'}),cache:'no-store'});
     const result=await response.json().catch(()=>({}));
     if(!response.ok||!result.deleted)throw new Error(result.error||'Your account could not be deleted. Please try again.');
     try { localStorage.removeItem('digivated:home-board:v1'); localStorage.removeItem('digivated:launch-draft:v2:'+current.user.id); } catch {}
     deleteStatus.dataset.tone='ok';deleteStatus.textContent='Your account was deleted. Taking you to the homepage…';
     try{await client.auth.signOut({scope:'local'});}catch{}
     setTimeout(()=>location.replace('/'),1600);
    }catch(error){deleteStatus.dataset.tone='error';deleteStatus.textContent=humanError(error)||'Your account could not be deleted. Please try again.';buttons.forEach(button=>{button.disabled=false;});}
   };
  }
  document.getElementById('account-reset-link').onclick=async event=>{
   const button=event.currentTarget,message=document.getElementById('account-reset-status');button.disabled=true;
   try{const {error}=await client.auth.resetPasswordForEmail(email||session.user.email,{redirectTo:`${location.origin}/account`});if(error)throw error;message.dataset.tone='ok';message.textContent='Check your inbox for a reset link.';}
   catch(error){message.dataset.tone='error';message.textContent=humanError(error)||'Could not send the link. Try again.';}
   finally{button.disabled=false;}
  };
  if(authState==='unavailable'){show('You have a session, but we could not verify your account right now. Please try again shortly.');list.textContent='Your submissions could not be loaded.';return;}
  if(arrivingFromEmail){location.replace('/');return;}
  show(`You're logged in as ${email}.`);
  document.dispatchEvent(new CustomEvent('dg:account-ready',{detail:{email}}));
  state.hidden=true; // The dashboard bar already shows who is signed in.
  void loadSubmissions();
  void loadPlan();
  // Upload plan: Free 1 project, Starter 3, Membership unlimited. Display only.
  async function loadPlan(){
   const note=document.getElementById('account-plan-note');if(!note)return;
   const copy=note.querySelector('[data-plan-copy]');
   try{
    const current=(await client.auth.getSession())?.data?.session||session;
    const response=await fetch('/api/submissions',{method:'POST',headers:{Authorization:`Bearer ${current.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({action:'plan'}),cache:'no-store',signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error();
    const plan=await response.json();
    if(!['free','starter','member'].includes(plan?.plan)||typeof plan.name!=='string'||plan.checkFailed)throw Error();
    const used=Number(plan.used)||0;
    const slots=plan.limit?`${Math.min(used,plan.limit)} of ${plan.limit} project${plan.limit===1?'':'s'} used.`:`${used} project${used===1?'':'s'}, no limit.`;
    note.querySelector('[data-plan-tag]').textContent=plan.name;
    copy.replaceChildren(`${slots} `,plan.instant?'Publish instantly or choose your launch date.':'Launch instantly after badge verification or choose a date.');
    if(plan.plan!=='member'){const more=document.createElement('a');more.href='/pricing';more.textContent=plan.plan==='free'?'Get more projects →':'Go unlimited →';copy.append(' ',more);}
   }catch{copy.textContent='Plan details are temporarily unavailable.';}
  }
  function emptyLaunchState(title, description, { guide = false } = {}) {
   const card = document.createElement('div');
   card.className = 'maker-empty-state' + (guide ? ' maker-empty-guide' : '');
   const mark = document.createElement('img');
   mark.src = '/digivated-daylight-mark.png';
   mark.width = 34;
   mark.height = 34;
   mark.alt = '';
   const heading = document.createElement('h3');
   heading.textContent = title;
   const copy = document.createElement('p');
   copy.textContent = description;
   const action = document.createElement('a');
   action.className = 'button primary';
   action.href = '/launch';
   action.textContent = 'Submit launch';
   card.append(mark, heading, copy, action);
   if (guide) {
    // A short path for a first launch, so an empty dashboard says what to do next.
    const steps = document.createElement('ol');
    steps.className = 'maker-empty-steps';
    for (const [label, hint] of [['Paste your link', 'We fill in your listing.'], ['Add your badge', 'Optional on Starter and Pro.'], ['Go live', 'Publish now or pick a date.']]) {
     const step = document.createElement('li');
     step.append(Object.assign(document.createElement('b'), { textContent: label }), Object.assign(document.createElement('small'), { textContent: hint }));
     steps.append(step);
    }
    const more = Object.assign(document.createElement('a'), { className: 'maker-empty-more', href: '/how-to-launch', textContent: 'See how a launch works' });
    card.append(steps, more);
   }
   return card;
  }
  function renderSubmissions(submissions){
   projects.clear();
   for (const item of submissions) projects.set(item.id, item);
   updateOverview();
   list.replaceChildren();
   // Directory projects come from the original launch flow. New products go on
   // The Floor, so members without any keep a dashboard focused on it.
   const directory=document.getElementById('dash-directory');
   if(directory)directory.hidden=!submissions.length;
   if(!submissions.length){
    list.append(emptyLaunchState('No launches yet', 'Start with your product link. Track your launches here.', { guide: true }));
    return;
   }
   for(const item of submissions)list.append(projectCard(item));
  }
  function projectCard(item){
   const stage=projectStage(item);
   const card=document.createElement('article');card.className='account-item fl-card fl-project';card.dataset.stage=stage.key;card.id='project-'+item.id;
   const head=document.createElement('header');head.className='fl-project-head';
   const title=document.createElement('h3');title.textContent=item.name;
   const pill=document.createElement('span');pill.className='fl-pill';pill.dataset.tone=stage.tone;pill.setAttribute('data-submission-state','');pill.textContent=stage.label;
   const meta=document.createElement('p');meta.className='quiet fl-project-meta';
   meta.textContent=(item.shared?'Shared ':'Submitted ')+new Date(item.date).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
   if(item.url){try{const host=new URL(item.url).hostname.replace(/^www\./,'');meta.append(' · ');const link=Object.assign(document.createElement('a'),{href:item.url,target:'_blank',rel:'noopener noreferrer',textContent:host});meta.append(link);}catch{}}
   const titleWrap=document.createElement('div');titleWrap.append(title,meta);
   const avatar=document.createElement('span');avatar.className='fl-project-avatar';avatar.setAttribute('aria-hidden','true');avatar.textContent=(String(item.name||'?').trim()[0]||'?').toUpperCase();
   const ident=document.createElement('div');ident.className='fl-project-ident';ident.append(avatar,titleWrap);
   const remove=document.createElement('button');remove.type='button';remove.className='fl-project-delete';remove.setAttribute('aria-label',`Delete ${item.name}`);remove.title='Delete project';
   remove.innerHTML='<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
   remove.onclick=()=>openDeleteConfirm(item,card,remove);
   if(item.shared){const tag=Object.assign(document.createElement('span'),{className:'fl-shared-tag',textContent:'Shared by you',title:'You shared this product. It shows as “Submitted by” you, not as the maker.'});titleWrap.append(tag);}
   head.append(ident,pill);card.append(remove,head,trackerElement(stage));
   const message=nextStepCopy(stage,item);
   if(stage.key==='badge')card.append(badgeSteps(item,{onVerify:verifyBadge}));
   else if(message){const next=document.createElement('p');next.className='fl-next-copy'+(stage.key==='scheduled'?' account-launch':'');next.textContent=message;card.append(next);}
   const actions=document.createElement('div');actions.className='fl-actions';
   if(['approved','featured'].includes(item.status)){const view=Object.assign(document.createElement('a'),{className:'button primary',href:item.pageUrl||'/projects/listing/'+encodeURIComponent(item.id),textContent:'View project and feedback'});const edit=Object.assign(document.createElement('a'),{className:'button',href:(item.pageUrl||'/projects/listing/'+encodeURIComponent(item.id))+'?edit=1',textContent:'Edit listing'});edit.dataset.editListing=item.id;actions.append(view,edit);}
   if(item.awaitingInstantPayment){const finish=Object.assign(document.createElement('a'),{className:'button primary',href:'/launch?resume='+encodeURIComponent(item.id),textContent:'Finish publishing'});const cancel=Object.assign(document.createElement('button'),{type:'button',className:'button',textContent:'Cancel checkout'});cancel.dataset.cancelInstant=item.id;cancel.onclick=()=>cancelInstant(item,cancel);actions.append(finish,cancel);}
   if(actions.childElementCount)card.append(actions);
   if(stage.key==='scheduled' && typeof item.scheduledDescription==='string') card.append(scheduledEditor(item));
   const later=badgeLater(item,stage);if(later)card.append(later);
   if (item.feedback) {
    const feedback = document.createElement('div');
    feedback.className = 'review-feedback fl-feedback';
    const label = document.createElement('strong');
    label.textContent = 'Review feedback';
    const body = document.createElement('p');
    body.textContent = item.feedback;
    feedback.append(label, body);
    card.append(feedback);
   }
   return card;
  }
  function scheduledEditor(item) {
   const details = Object.assign(document.createElement('details'), { className: 'fl-badge-later fl-scheduled-editor' });
   const summary = Object.assign(document.createElement('summary'), { textContent: 'Edit launch description' });
   const edit = Object.assign(document.createElement('form'), { className: 'launch-editor-form' });
   const field = Object.assign(document.createElement('textarea'), { id: 'launch-copy-'+item.id, rows: 6, maxLength: 600, minLength: 20, required: true, value: item.scheduledDescription });
   const label = Object.assign(document.createElement('label'), { htmlFor: field.id, textContent: 'Launch description' });
   const help = Object.assign(document.createElement('p'), { className: 'fl-hint', textContent: 'Your launch date and badge stay the same.' });
   const save = Object.assign(document.createElement('button'), { type: 'submit', className: 'fl-btn', textContent: 'Save description' });
   const status = Object.assign(document.createElement('p'), { className: 'fl-status' });
   status.setAttribute('role','status');
   const count = document.createElement('span');
   const heading = document.createElement('div');
   heading.className = 'launch-editor-heading';
   heading.append(label, count);
   help.id = field.id + '-help';
   field.setAttribute('aria-describedby', help.id);
   const reset = Object.assign(document.createElement('button'), { type: 'button', className: 'fl-btn', textContent: 'Revert changes' });
   const actions = document.createElement('div');
   actions.className = 'launch-editor-actions';
   actions.append(reset, save);
   edit.append(heading,field,help,actions,status);

   function fit() {
    if (!details.open || !field.clientWidth) return;
    field.style.height = 'auto';
    field.style.height = (field.scrollHeight + field.offsetHeight - field.clientHeight) + 'px';
   }
   function refresh() {
    const length = field.value.trim().length;
    const changed = field.value !== item.scheduledDescription;
    count.textContent = field.value.length + ' / 600';
    help.textContent = length < 20 ? 'Add at least ' + (20 - length) + ' more characters.'
      : item.launch.planApprovedAt ? 'Your launch date stays the same.' : 'Your launch date and badge stay the same.';
    save.disabled = !changed || length < 20 || field.readOnly;
    reset.disabled = !changed || field.readOnly;
    fit();
   }
   field.oninput = () => { status.textContent = ''; refresh(); };
   reset.onclick = () => {
    field.value = item.scheduledDescription;
    status.textContent = '';
    refresh();
    field.focus();
   };
   const observer = new ResizeObserver(fit);
   details.ontoggle = () => {
    if (details.open) { refresh(); observer.observe(heading); }
    else observer.disconnect();
   };
   refresh();
   details.append(summary,edit);
   edit.onsubmit = async event => {
    event.preventDefault();
    if (save.disabled) return;
    field.readOnly = true;
    refresh();
    status.textContent = 'Saving…';
    try {
     const { data: { session: current } } = await client.auth.getSession();
     if(!current) throw Error('Sign in again to save the description.');
     const response = await fetch('/api/project-account?action=edit-scheduled-description',{ method:'POST', headers:{'Content-Type':'application/json',Authorization:`Bearer ${current.access_token}`}, body:JSON.stringify({id:item.id,description:field.value}), signal:AbortSignal.timeout(20000) });
     const data = await response.json();
     if(!response.ok || typeof data.description!=='string') throw Error(data.error || 'Could not save the description.');
     field.value = item.scheduledDescription = data.description;
     status.textContent = 'Description saved. Your launch is still scheduled.';
    } catch(error) { status.textContent = error instanceof DOMException ? 'Could not save the description. Try again.' : humanError(error); }
    finally { field.readOnly = false; refresh(); }
   };
   return details;
  }
  // Delete a project in two steps: the X opens this panel, then the maker types the
  // project's name and presses Delete. Nothing happens on the first click.
  function openDeleteConfirm(item,card,opener){
   if(card.querySelector('.fl-delete-confirm'))return card.querySelector('.fl-delete-confirm input').focus();
   const panel=document.createElement('form');panel.className='fl-delete-confirm';panel.noValidate=true;
   const heading=document.createElement('strong');heading.textContent=`Delete “${item.name}”?`;
   const copy=document.createElement('p');copy.textContent=['approved','featured'].includes(item.status)?'Its page comes off Digivated and it leaves Your projects. This can’t be undone from here.':'It leaves the launch queue and Your projects. This can’t be undone from here.';
   const inputId='delete-confirm-'+item.id;
   const label=document.createElement('label');label.htmlFor=inputId;label.append('Type ',Object.assign(document.createElement('b'),{textContent:item.name}),' to confirm');
   const input=Object.assign(document.createElement('input'),{id:inputId,type:'text',autocomplete:'off',spellcheck:false});input.setAttribute('autocapitalize','off');
   const status=document.createElement('p');status.className='fl-status';status.setAttribute('role','status');
   const confirm=Object.assign(document.createElement('button'),{type:'submit',className:'button fl-delete-go',textContent:'Delete project',disabled:true});
   const cancel=Object.assign(document.createElement('button'),{type:'button',className:'button',textContent:'Cancel'});
   const buttons=document.createElement('div');buttons.className='fl-delete-buttons';buttons.append(cancel,confirm);
   const normalize=value=>String(value||'').replace(/\s+/g,' ').trim().toLowerCase();
   input.oninput=()=>{confirm.disabled=normalize(input.value)!==normalize(item.name);};
   const close=()=>{panel.remove();opener.hidden=false;opener.focus();};
   cancel.onclick=close;
   panel.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();close();}};
   panel.onsubmit=async event=>{
    event.preventDefault();
    if(confirm.disabled)return;
    confirm.disabled=cancel.disabled=input.disabled=true;status.dataset.tone='';status.textContent='Deleting…';
    try{
     const {data:{session:current}}=await client.auth.getSession();if(!current)throw Error('Your session expired. Sign in again to delete this project.');
     const response=await fetch('/api/project-account?action=delete-project',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${current.access_token}`},body:JSON.stringify({id:item.id,confirm:input.value}),cache:'no-store',signal:AbortSignal.timeout(20000)});
     const result=await response.json().catch(()=>({}));
     if(!response.ok||!result.deleted)throw Error(result.error||'This project could not be deleted. Please try again.');
     const done=document.createElement('p');done.className='fl-status';done.dataset.tone='ok';done.setAttribute('role','status');done.tabIndex=-1;done.textContent=`Deleted “${item.name}”.`;
     card.replaceWith(done);projects.delete(item.id);statsCache.delete(item.id);updateOverview();done.focus();
     if(!projects.size)setTimeout(()=>{if(!projects.size)renderSubmissions([]);},2500);
     void loadPlan();
     document.dispatchEvent(new CustomEvent('digivated:notifications-updated'));
    }catch(error){status.dataset.tone='error';status.textContent=humanError(error)||'This project could not be deleted. Please try again.';cancel.disabled=input.disabled=false;input.oninput();}
   };
   panel.append(heading,copy,label,input,buttons,status);
   opener.hidden=true;card.querySelector('.fl-project-head').after(panel);input.focus();
  }
  async function verifyBadge(item,message){
   const {data:{session:current}}=await client.auth.getSession();if(!current)throw Error('Your session expired. Sign in again to verify your badge.');
   const response=await fetch('/api/submissions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${current.access_token}`},body:JSON.stringify({action:'verify-badge',id:item.id}),signal:AbortSignal.timeout(30000)});
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(result.error||'Badge could not be verified. Try again.');
   const updated={...item,status:result.pageUrl?'approved':item.status,...(result.pageUrl?{pageUrl:result.pageUrl}:{}),launch:{...item.launch,scheduledAt:result.scheduledAt||item.launch.scheduledAt,badgeVerifiedAt:new Date().toISOString()}};
   const card=document.getElementById('project-'+item.id),replacement=projectCard(updated);
   if(result.pageUrl)celebrate('Your project is live');
   const note=document.createElement('p');note.className='fl-status';note.dataset.tone='ok';note.setAttribute('role','status');note.textContent=result.pageUrl?'Badge verified. Your project is live!':item.launch.instant?'Badge verified. Publishing now.':'Badge verified. Your launch is scheduled.';
   replacement.querySelector('.fl-tracker').after(note);
   card.replaceWith(replacement);projects.set(updated.id,updated);updateOverview();note.focus?.();
   document.dispatchEvent(new CustomEvent('digivated:notifications-updated'));
  }
  // Unpaid Instant checkout: remove the draft (or publish it if the payment did go through).
  async function cancelInstant(item,button){
   const card=document.getElementById('project-'+item.id);
   let note=card.querySelector('[data-cancel-note]');
   if(!note){note=document.createElement('p');note.className='fl-status';note.dataset.cancelNote='';note.setAttribute('role','status');button.parentElement.after(note);}
   button.disabled=true;note.textContent='Cancelling…';
   try{
    const {data:{session:current}}=await client.auth.getSession();if(!current)throw Error('Your session expired. Sign in again to cancel.');
    const response=await fetch('/api/submissions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${current.access_token}`},body:JSON.stringify({action:'cancel-instant',id:item.id}),signal:AbortSignal.timeout(30000)});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw Error(result.error||'Could not cancel. Try again.');
    if(result.published){const updated={...item,status:'approved',pageUrl:result.pageUrl,awaitingInstantPayment:false};card.replaceWith(projectCard(updated));projects.set(item.id,updated);updateOverview();return;}
    const done=document.createElement('p');done.className='fl-status';done.dataset.tone='ok';done.setAttribute('role','status');done.tabIndex=-1;done.textContent=`Cancelled “${item.name}”. You weren’t charged, and you can submit it again any time.`;
    card.replaceWith(done);projects.delete(item.id);updateOverview();done.focus();
    document.dispatchEvent(new CustomEvent('digivated:notifications-updated'));
   }catch(error){note.textContent=humanError(error)||'Could not cancel. Try again.';button.disabled=false;}
  }
  async function loadSubmissions(){
   const loading = document.createElement('p');
   loading.className = 'fl-status dash-loading';
   loading.textContent = 'Loading your projects…';
   list.replaceChildren(loading);
   try {
    const response = await fetch('/api/project-account', { headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store', signal: AbortSignal.timeout(20000) });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Your projects could not be loaded.');
    renderSubmissions(data.submissions || []);
    if (location.hash === '#account-submissions' || projectAnchor) (document.getElementById(location.hash.slice(1)) || list).scrollIntoView({ block: 'start' });
   } catch (error) {
    const message = document.createElement('p');
    message.textContent = error instanceof DOMException ? 'Your projects could not be loaded.' : humanError(error);
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'fl-btn';
    retry.textContent = 'Retry loading projects';
    retry.onclick = loadSubmissions;
    const failure = document.createElement('div');
    failure.className = 'maker-empty-state';
    failure.append(message, retry);
    list.replaceChildren(failure);
    result.textContent = 'Launch analytics could not be loaded. Try loading your projects again from Overview.';
   }
  }
  const profileForm=document.getElementById('creator-profile-form'),profileStatus=document.getElementById('creator-profile-status'),profileLink=document.getElementById('creator-profile-link');
  const logoInput=document.getElementById('creator-logo-input'),logoPreview=document.getElementById('creator-logo-preview');let profileSaved=false,newPhoto='',savedPhoto='',savedProfile=null;
  const profileHeaders={Authorization:`Bearer ${session.access_token}`};
  const setLogo=(src,name)=>{logoPreview.replaceChildren();if(src){const image=document.createElement('img');image.src=src;image.alt='';logoPreview.append(image);}else logoPreview.textContent=(name||'D').slice(0,1).toUpperCase();updatePreview();};
  // Live preview beside the editor, so makers see their card while typing.
  const preview=document.querySelector('[data-profile-preview]');
  const skillList=value=>[...new Set(String(value||'').split(',').map(v=>v.trim()).filter(Boolean))].slice(0,8);
  function updatePreview(){
   if(!preview||!profileForm)return;
   const f=profileForm.elements,q=sel=>preview.querySelector(sel);
   q('[data-preview-name]').textContent=f.name.value.trim()||'Your name';
   q('[data-preview-headline]').textContent=f.headline.value.trim();
   q('[data-preview-location]').textContent=f.location.value.trim();
   q('[data-preview-bio]').textContent=f.bio.value.trim()||'A short bio tells people what you build.';
   const avatar=q('[data-preview-avatar]'),logo=logoPreview.querySelector('img');
   avatar.replaceChildren();if(logo){const image=document.createElement('img');image.src=logo.src;image.alt='';avatar.append(image);}else avatar.textContent=(f.name.value.trim()||'D').slice(0,1).toUpperCase();
   const chips=q('[data-preview-chips]');chips.replaceChildren(...skillList(f.skills.value).map(skill=>Object.assign(document.createElement('span'),{textContent:skill})));
   const count=profileForm.querySelector('[data-count-for=bio]');if(count)count.textContent=`${f.bio.value.length}/240`;
   preview.hidden=false;
  }
  profileForm?.addEventListener('input',updatePreview);
  const editor=profileForm && profileEditor(profileForm);
  const handleFields=profileForm&&mountHandleFields(profileForm.querySelector('[data-handle-fields]'));
  const assist=profileForm&&profileAssist(profileForm,{key:'digivated:profile-draft:'+session.user?.id,
   photo:{get:()=>newPhoto,has:()=>!!savedPhoto,set:src=>{newPhoto=src;setLogo(src||savedPhoto,profileForm.elements.name.value);}},
   links:{get:()=>editor.links(),set:socialLinks=>editor.load({socialLinks})},
   repaint:()=>{editor.load({socialLinks:editor.links()});if(handleFields?.input.value)void handleFields.check();openMore();updatePreview();}});
  // Anything already filled in is never hidden behind "More about you".
  const more=profileForm?.querySelector('[data-profile-more]');
  const openMore=()=>{if(more&&(['location','building','skills','github','linkedin','email'].some(name=>profileForm.elements[name].value.trim())||editor.links().length))more.open=true;};
  const showProfile=async({profile,id})=>{savedProfile={profile,id};savedPhoto='';profileSaved=!!profile?.name;profileForm.elements.name.value=profile?.name||'';profileForm.elements.bio.value=profile?.bio||'';profileForm.elements.website.value=profile?.website||'';profileForm.elements.social.value=profile?.social||'';if(handleFields){handleFields.input.value=profile?.handle||'';if(profile?.handle)void handleFields.check();}for(const field of ['headline','location','building','github','linkedin','email'])if(profileForm.elements[field])profileForm.elements[field].value=profile?.[field]||'';profileForm.elements.skills.value=Array.isArray(profile?.skills)?profile.skills.join(', '):'';for(const box of profileForm.querySelectorAll('input[name=openTo]'))box.checked=Array.isArray(profile?.openTo)&&profile.openTo.includes(box.value);editor.load(profile);openMore();updatePreview();profileLink.href=profile?.handle?'/@'+profile.handle:'/creator?id='+encodeURIComponent(id);profileLink.hidden=!profile?.name;if(profile?.hasLogo){try{const response=await fetch('/api/creator-profile?logo='+encodeURIComponent(id),{headers:profileHeaders,cache:'no-store',signal:AbortSignal.timeout(8000)});if(response.ok){savedPhoto=URL.createObjectURL(await response.blob());setLogo(savedPhoto,profile.name);return;}}catch{}}setLogo('',profile?.name);};
  // Maker / Browser: chosen once after signup, switchable from the profile editor.
  const roleChoice=document.getElementById('dash-role-choice'),roleChoiceStatus=document.getElementById('dash-role-status'),roleStatus=document.getElementById('maker-role-status'),browserNote=document.getElementById('dash-browser-note');
  const dashTitle=document.getElementById('dash-title'),dashLede=document.getElementById('dash-lede');
  let currentRole=null;
  function applyRole(role){
   currentRole=role;const shown=role||'maker';
   for(const input of profileForm.querySelectorAll('input[name=role]'))input.checked=input.value===shown;
   const pill=preview?.querySelector('[data-preview-role]');if(pill){pill.textContent=shown==='browser'?'Browser':'Maker';pill.dataset.role=shown;pill.hidden=false;}
   if(roleChoice)roleChoice.hidden=role!==null;
   if(browserNote)browserNote.hidden=shown!=='browser';
   if(dashTitle)dashTitle.textContent=shown==='browser'?'Your dashboard':'My launches';
   if(dashLede)dashLede.textContent=shown==='browser'?'Follow makers, give feedback and manage your profile and settings.':'Manage your projects, profile, and settings.';
  }
  async function saveRole(role){
   const response=await fetch('/api/creator-profile?action=role',{method:'POST',headers:{...profileHeaders,'Content-Type':'application/json'},body:JSON.stringify({role})});
   const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||'Could not save that choice.');
   applyRole(data.role);return data.role;
  }
  for(const option of document.querySelectorAll('[data-role-choice]'))option.onclick=async()=>{
   const buttons=[...document.querySelectorAll('[data-role-choice]')];buttons.forEach(button=>{button.disabled=true;button.classList.toggle('is-picked',button===option);});
   roleChoiceStatus.textContent='Saving…';
   try{const role=await saveRole(option.dataset.roleChoice);roleStatus.textContent=`You’re listed as a ${role==='browser'?'Browser':'Maker'}.`;roleChoiceStatus.textContent='';}
   catch(error){roleChoiceStatus.textContent=humanError(error);}
   finally{buttons.forEach(button=>{button.disabled=false;button.classList.remove('is-picked');});}
  };
  for(const input of profileForm.querySelectorAll('input[name=role]'))input.onchange=async()=>{
   if(!input.checked)return;const previous=currentRole;roleStatus.textContent='Saving…';
   try{const role=await saveRole(input.value);roleStatus.textContent=`Saved. You’re listed as a ${role==='browser'?'Browser':'Maker'}.`;}
   catch(error){applyRole(previous);roleStatus.textContent=humanError(error);}
  };
  const retryProfile = document.getElementById('creator-profile-retry');
  async function loadProfile() {
   retryProfile.hidden = true;
   profileStatus.textContent = 'Loading your profile…';
   try {
    const response = await fetch('/api/creator-profile', { headers: profileHeaders, cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Profile is temporarily unavailable.');
    await showProfile(data);
    applyRole(data.role === 'browser' || data.role === 'maker' ? data.role : null);
    profileStatus.textContent = '';
    profileForm.hidden = false;
    assist.ready(() => void showProfile(savedProfile).then(assist.measure));
   } catch {
    profileStatus.textContent = 'Your profile could not be loaded.';
    retryProfile.hidden = false;
   }
  }
  retryProfile.onclick = loadProfile;
  void loadProfile();
  // The photo is shrunk here and shown at once. It is uploaded with the first save, or right away on a saved profile.
  const uploadLogo=async image=>{
   const response=await fetch('/api/creator-profile?action=logo',{method:'POST',headers:{...profileHeaders,'Content-Type':'application/json'},body:JSON.stringify({image})}),data=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(data.error||'Could not upload that photo.');
   savedPhoto=image;newPhoto='';setLogo(image,profileForm.elements.name.value);
   document.dispatchEvent(new Event('digivated:profile-logo-updated'));
  };
  logoInput.onchange=async()=>{
   const file=logoInput.files?.[0];if(!file)return;
   logoInput.disabled=true;
   try{
    newPhoto=await fitFile(file);setLogo(newPhoto,profileForm.elements.name.value);
    assist.keep();assist.measure();
    if(!profileSaved)profileStatus.textContent='Photo ready. It goes live when you save.';
    else{profileStatus.textContent='Uploading photo…';await uploadLogo(newPhoto);assist.keep();assist.measure();profileStatus.textContent='Photo updated.';}
   }catch(error){profileStatus.textContent=humanError(error);}
   finally{logoInput.disabled=false;logoInput.value='';}
  };
  profileForm.onsubmit=async event=>{event.preventDefault();const button=profileForm.querySelector('button[type=submit]');if(handleFields&&!handleFields.usable()){profileStatus.textContent='Choose a handle that is available, or clear the box to keep your current one.';handleFields.focus();return;}if(!newPhoto&&!savedPhoto){profileStatus.textContent='Add a photo first. It sits beside everything you launch.';logoInput.focus();logoInput.scrollIntoView({block:'center'});return;}button.disabled=true;profileStatus.textContent='Saving profile…';try{const response=await fetch('/api/creator-profile',{method:'POST',headers:{...profileHeaders,'Content-Type':'application/json'},body:JSON.stringify({...(newPhoto?{image:newPhoto}:{}),socialLinks:editor.links(),name:profileForm.elements.name.value,handle:handleFields?handleFields.handle():'',bio:profileForm.elements.bio.value,website:profileForm.elements.website.value,social:profileForm.elements.social.value,headline:profileForm.elements.headline.value,location:profileForm.elements.location.value,building:profileForm.elements.building.value,skills:profileForm.elements.skills.value,github:profileForm.elements.github.value,linkedin:profileForm.elements.linkedin.value,...(profileForm.elements.email?{email:profileForm.elements.email.value}:{}),openTo:[...profileForm.querySelectorAll('input[name=openTo]:checked')].map(box=>box.value)})}),data=await response.json();if(!response.ok)throw Error(data.error||'Profile could not be saved.');const photo=newPhoto;newPhoto='';await showProfile(data);if(photo){savedPhoto=photo;setLogo(photo,profileForm.elements.name.value);document.dispatchEvent(new Event('digivated:profile-logo-updated'));}assist?.saved();profileStatus.textContent='Profile saved. It’s live on your public profile.';}catch(error){profileStatus.textContent=humanError(error);}finally{button.disabled=false;}};
  const reminder = document.getElementById('return-reminder');
  const reminderToggle = document.getElementById('return-reminder-toggle');
  const reminderStatus = document.getElementById('return-reminder-status');
  async function reminderRequest(action, method = 'GET') {
   const response = await fetch(`/api/return-emails?action=reminder-${action}`, {
    method, headers: { Authorization: `Bearer ${session.access_token}`, ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
    ...(method === 'POST' ? { body: '{}' } : {}), cache: 'no-store', signal: AbortSignal.timeout(10000),
   });
   const result = await response.json();
   if (!response.ok) throw new Error(result.error || 'Could not update your reminder.');
   return result;
  }
  reminderRequest('status').then(state => {
   if (!state.subscribed) return;
   reminder.hidden = false;
   reminderToggle.onclick = async () => {
    reminderToggle.disabled = true;
    reminderStatus.textContent = 'Saving…';
    try {
     await reminderRequest('off', 'POST');
     reminderToggle.hidden = true;
     reminderStatus.textContent = 'Your reminder is off.';
    } catch (error) { reminderStatus.textContent = humanError(error); }
    finally { reminderToggle.disabled = false; }
   };
  }).catch(() => {});

  const weekly=document.getElementById('weekly-email'),toggle=document.getElementById('weekly-toggle'),weeklyStatus=document.getElementById('weekly-status');
  try{
   const headers={Authorization:`Bearer ${session.access_token}`};
   const response=await fetch('/api/return-emails?action=status',{headers,cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(response.ok){const preference=await response.json();let subscribed=preference.subscribed;weekly.hidden=false;if(!preference.available){toggle.hidden=true;weeklyStatus.textContent='Weekly emails are being set up. Check back soon.';}const update=()=>{toggle.textContent=subscribed?'Stop weekly emails':'Get weekly emails';};update();toggle.onclick=async()=>{toggle.disabled=true;weeklyStatus.textContent='Saving…';try{const result=await fetch(`/api/return-emails?action=${subscribed?'off':'on'}`,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:'{}'}),data=await result.json();if(!result.ok)throw Error(data.error||'Try again.');subscribed=data.subscribed;update();weeklyStatus.textContent=data.pending?'Check your inbox and confirm your subscription.':subscribed?'Weekly emails are on.':'Weekly emails are off.';}catch(error){weeklyStatus.textContent=humanError(error);}finally{toggle.disabled=false;}};}
  }catch{}

 }
 boot().catch(error=>{clearAuthFragment();form.hidden=false;show(humanError(error)||'Accounts are temporarily unavailable.');});
}
