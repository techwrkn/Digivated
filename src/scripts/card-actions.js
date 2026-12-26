import { launchCaption } from '../lib/launch-summary.mjs';
import { cardFeedback, showToast } from './motion.js';
import { cardIconMarkup } from '../lib/card-icons.mjs';
import { projectFeedbackHref } from '../lib/project-links.mjs';

export function cardIcon(name){const template=document.createElement('template');template.innerHTML=cardIconMarkup(name);return template.content.firstElementChild;}
const el=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
const key=(type,id)=>`${type}:${id}`;
const likedKey=(type,id)=>`digivated:liked:${key(type,id)}`;
const loaded=new Set();
const likeCounts=new Map();
const confirmedVotes=new Map();
const pendingVotes=new Set();
const feedbackCounts=new Map();
const toast=el('p',undefined,'card-toast');toast.hidden=true;toast.setAttribute('role','status');document.body.append(toast);
let toastTimer;
function notice(message){toast.textContent=message;toast.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.hidden=true,3500);}
function localLiked(type,id){if(confirmedVotes.has(key(type,id)))return confirmedVotes.get(key(type,id));try{return localStorage.getItem(likedKey(type,id))==='1';}catch{return false;}}
function markLiked(type,id,liked){confirmedVotes.set(key(type,id),liked);try{if(liked)localStorage.setItem(likedKey(type,id),'1');else localStorage.removeItem(likedKey(type,id));}catch{/* The server still records the preference. */}}
// Project detail controls keep their action readable even when vote totals are private.
function renderLaunchVote(button, count, liked){
 const label=button.querySelector('[data-launch-vote-label]');
 if(!label)return false;
 const total=button.querySelector('[data-like-count]');
 const showTotal=Number.isFinite(count)&&count>=0;
 label.textContent=liked?'Upvoted':'Upvote';
 button.setAttribute('aria-label',liked?'Upvoted. Remove upvote':'Upvote this project');
 total.hidden=!showTotal;
 total.textContent=showTotal?String(count):'';
 return true;
}
function refreshLikes(type,id,count,liked=localLiked(type,id)){likeCounts.set(key(type,id),count);document.querySelectorAll('[data-like-id]').forEach(button=>{if(button.dataset.likeType!==type||button.dataset.likeId!==id)return;button.setAttribute('aria-pressed',String(liked));if(renderLaunchVote(button,count,liked))return;button.setAttribute('aria-label',liked?'Remove upvote':'Upvote this project or resource');button.querySelector('[data-like-count]').textContent=count==null?(button.hasAttribute('data-show-zero')?'–':''):count>0 || button.hasAttribute('data-show-zero') ? String(count) : '';if(count==null)button.title='Upvote counts for this week’s launches show from Tuesday 14:00 UTC.';});}
function refreshFeedbackCount(type,id,count){feedbackCounts.set(key(type,id),count);document.querySelectorAll('[data-comment-id]').forEach(button=>{if(button.dataset.commentType!==type||button.dataset.commentId!==id)return;const badge=button.querySelector('.card-feedback-count');if(badge)badge.textContent=String(count);button.setAttribute('aria-label',`Feedback for this project, ${count} comment${count===1?'':'s'}`);});}
// Signed-in upvotes weigh more in the launch score, so votes carry the session when there is one.
let voteToken;
function sessionToken(){voteToken||=import('./account-session.js').then(m=>m.accountSession({optional:true})).then(s=>s.state==='signed-in'?s.session.access_token:'').catch(()=>'');return voteToken;}
export async function requestCardInteraction(type,id,body){const url=`/api/card-interactions?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`;const token=body&&type==='project'&&/like|upvote/.test(body.action||'')?await sessionToken():'';const response=await fetch(body?'/api/card-interactions':url,{method:body?'POST':'GET',cache:'no-store',credentials:'same-origin',headers:body?{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})}:{},...(body?{body:JSON.stringify({type,id,...body})}:{}),signal:AbortSignal.timeout(12000)});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Try again in a moment.');return data;}
function loadCount(button){const type=button.dataset.likeType,id=button.dataset.likeId,item=key(type,id);if(loaded.has(item))return;loaded.add(item);requestCardInteraction(type,id).then(data=>{if(!confirmedVotes.has(item))refreshLikes(type,id,data.likes);if(type==='project')refreshFeedbackCount(type,id,data.commentCount||0);}).catch(()=>{});}
const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;observer.unobserve(entry.target);loadCount(entry.target);}}, {rootMargin:'160px'}):null;
export function scanCardActions(root=document){root?.querySelectorAll('[data-like-id]').forEach(button=>{const type=button.dataset.likeType,id=button.dataset.likeId,item=key(type,id);const liked=localLiked(type,id);button.setAttribute('aria-pressed',String(liked));const isLaunchVote=renderLaunchVote(button,likeCounts.get(item),liked);if(pendingVotes.has(item))button.setAttribute('aria-busy','true');if(!isLaunchVote&&likeCounts.has(item))button.querySelector('[data-like-count]').textContent=likeCounts.get(item)>0 || button.hasAttribute('data-show-zero') ? String(likeCounts.get(item)) : '';if(!button.dataset.observed){button.dataset.observed='true';if(observer)observer.observe(button);else loadCount(button);}});root?.querySelectorAll('[data-comment-id]').forEach(button=>{const item=key(button.dataset.commentType,button.dataset.commentId);if(feedbackCounts.has(item)){const count=feedbackCounts.get(item);const badge=button.querySelector('.card-feedback-count');if(badge)badge.textContent=String(count);}});}
scanCardActions();document.addEventListener('digivated:collection-updated',()=>scanCardActions());

const dialog=el('dialog',undefined,'comment-dialog');dialog.setAttribute('aria-labelledby','comment-dialog-title');
const head=el('div',undefined,'comment-dialog-header');const heading=el('div',undefined,'feedback-heading');const eyebrow=el('span','PROJECT FEEDBACK','feedback-eyebrow');const title=el('h2','Share feedback');title.id='comment-dialog-title';const introduction=el('p','What worked well? What could be clearer?','feedback-intro');heading.append(eyebrow,title,introduction);
const close=el('button','×');close.type='button';close.setAttribute('aria-label','Close feedback');close.addEventListener('click',()=>dialog.close());head.append(heading,close);
const body=el('div',undefined,'comment-dialog-body');const form=el('form',undefined,'comment-form');
const commentLabel=el('label','Your feedback'),comment=el('textarea');comment.name='comment';comment.required=true;comment.minLength=4;comment.maxLength=500;comment.placeholder='I liked… One thing I would improve is…';comment.id='project-feedback-text';commentLabel.htmlFor=comment.id;
const counter=el('span','0 / 500','feedback-counter');counter.id='feedback-counter';comment.setAttribute('aria-describedby',counter.id);comment.addEventListener('input',()=>{counter.textContent=`${comment.value.length} / 500`;});
const nameLabel=el('label','Your name (optional)'),name=el('input');name.name='name';name.maxLength=40;name.placeholder='Guest';name.id='project-feedback-name';nameLabel.htmlFor=name.id;
const helper=el('p','Your feedback will appear on this project right away. Be specific and kind.','feedback-note');
const submit=el('button','Send feedback','button primary');submit.type='submit';const feedback=el('p',undefined,'comment-status');feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
const formActions=el('div',undefined,'feedback-form-actions');formActions.append(helper,submit);form.append(commentLabel,comment,counter,nameLabel,name,formActions,feedback);
const responses=el('section',undefined,'feedback-responses');const responsesTitle=el('h3','Community feedback');const empty=el('p','Loading feedback…','feedback-empty');const list=el('ul',undefined,'comment-list');responses.append(responsesTitle,empty,list);
body.append(responses,form);dialog.append(head,body);document.body.append(dialog);
let current=null,returnFocus=null,dialogRequest=0;
dialog.addEventListener('close',()=>{if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});});
function renderComments(comments){list.replaceChildren();for(const entry of comments){const row=el('li');row.append(el('strong',entry.name),el('p',entry.body));list.append(row);}responsesTitle.textContent=current?.type==='project'?`Community feedback${comments.length?` (${comments.length})`:''}`:`Comments${comments.length?` (${comments.length})`:''}`;empty.textContent=comments.length?'':current?.type==='project'?'No public feedback yet. Be the first to share something useful.':'No comments yet. You can start the conversation.';}
async function openComments(type,id,trigger){if(current && key(current.type,current.id)!==key(type,id)){comment.value='';counter.textContent='0 / 500';name.value='';}current={type,id};returnFocus=trigger;const generation=++dialogRequest;const isProject=type==='project';const projectName=trigger.closest('[data-project]')?.dataset.projectName||trigger.closest('article')?.querySelector('h1,h2,h3')?.textContent?.trim();dialog.classList.toggle('is-project-feedback',isProject);eyebrow.textContent=isProject?'PROJECT FEEDBACK':'COMMUNITY COMMENTS';title.textContent=isProject?`Feedback for ${projectName||'this project'}`:'Join the conversation';introduction.textContent=isProject?'A thoughtful note can help the creator improve.':'Share a thought about this resource.';close.setAttribute('aria-label',isProject?'Close feedback':'Close comments');commentLabel.textContent=isProject?'Your feedback':'Your comment';comment.placeholder=isProject?'I liked… One thing I would improve is…':'What stood out to you?';helper.textContent=isProject?'Your feedback will appear on this project right away. Be specific and kind.':'Comments are reviewed before they appear. Please keep them helpful and respectful.';submit.textContent=isProject?'Send feedback':'Post comment';responsesTitle.textContent=isProject?'Community feedback':'Comments';feedback.textContent='';renderComments([]);empty.textContent=isProject?'Loading feedback…':'Loading comments…';dialog.showModal();comment.focus({preventScroll:true});try{const data=await requestCardInteraction(type,id);if(generation===dialogRequest){renderComments(data.comments||[]);if(isProject)refreshFeedbackCount(type,id,data.commentCount||0);}}catch(error){if(generation===dialogRequest)empty.textContent=error.message;}}
form.addEventListener('submit',async event=>{event.preventDefault();if(!current)return;submit.disabled=true;submit.setAttribute('aria-busy','true');feedback.textContent=current.type==='project'?'Sending your feedback…':'Sending your comment…';try{const target={...current};const data=await requestCardInteraction(target.type,target.id,{action:target.type==='project'?'project-feedback':'comment',name:name.value,comment:comment.value});feedback.textContent=data.message;comment.value='';counter.textContent='0 / 500';if(target.type==='project'){try{const updated=await requestCardInteraction(target.type,target.id);refreshFeedbackCount(target.type,target.id,updated.commentCount||0);if(current && key(current.type,current.id)===key(target.type,target.id))renderComments(updated.comments||[]);}catch{feedback.textContent=`${data.message} Reopen feedback to see it.`;}}}catch(error){feedback.textContent=error.message;}finally{submit.disabled=false;submit.removeAttribute('aria-busy');}});

document.addEventListener('click',async event=>{
 const target=event.target.closest('button');if(!target)return;
 if(target.matches('[data-comment-id]')){
  event.preventDefault();
  if(target.dataset.commentType==='project'){
   // Project discussions live on the project page, like Product Hunt.
   const card=target.closest('[data-project],article,li');
   const pageUrl=card?.querySelector('a[href^="/p/"],a[href^="/projects/"]')?.getAttribute('href')||'';
   location.href=projectFeedbackHref(target.dataset.commentId,pageUrl.split('#')[0]);
   return;
  }
  openComments(target.dataset.commentType,target.dataset.commentId,target);return;}
 if(target.matches('[data-share-url]')){
  const url=new URL(target.dataset.shareUrl,location.origin).href;
  const name=(target.getAttribute('aria-label')||'').replace(/^Share\s+/i,'').trim();
  const message=name&&name.toLowerCase()!=='share'?{title:`${name} | Digivated`,text:`${name} on Digivated`,url}:{title:'Digivated',text:'Found on Digivated',url};
  const project = name && /^\/(p|projects)\/./.test(new URL(url).pathname);
  if(project)message.text=launchCaption({name});
  try{if(navigator.share)await navigator.share(message);else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(project ? message.text+'\n'+url : url);notice(project?'Post copied.':'Link copied.');}else notice('Share this link: '+url);}catch(error){if(error.name!=='AbortError')notice('Could not share this link. Try again.');}return;
 }
 if(target.matches('[data-like-id]')){
  const type=target.dataset.likeType,id=target.dataset.likeId,item=key(type,id);
  if(pendingVotes.has(item))return;
  const wasLiked=localLiked(type,id);
  const next=!wasLiked;
  const previousCount=likeCounts.has(item)?likeCounts.get(item):null;
  const optimistic=typeof previousCount==='number'?Math.max(0,previousCount+(next?1:-1)):previousCount;
  pendingVotes.add(item);
  markLiked(type,id,next);
  refreshLikes(type,id,optimistic,next);
  cardFeedback(target,next?'Upvoted.':'Upvote removed.');
  try{
   const data=await requestCardInteraction(type,id,{action:wasLiked?'remove-upvote':'upvote'});
   markLiked(type,id,data.liked);
   refreshLikes(type,id,data.likes,data.liked);
  }catch(error){
   markLiked(type,id,wasLiked);
   refreshLikes(type,id,previousCount,wasLiked);
   showToast(error.message||'Could not save that upvote.');
  }
  finally{pendingVotes.delete(item);}
 }
});
