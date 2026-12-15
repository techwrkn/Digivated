import {profileEditor} from './profile-editor.js';
import { humanError } from '../lib/human-error.mjs';
import {accountSession} from './account-session.js';
import {projectFeedbackHref,setProjectLink} from '../lib/project-links.mjs';
import {projectMarks} from '../lib/project-marks.mjs';
import {paintMakerBadges} from './maker-badges-view.js';
import {brandFor,brandSvg} from '../lib/social-brands.mjs';
import {iconStrokes} from '../lib/card-icons.mjs';
function showAvatar(container, image) {
  const initial = container.textContent;
  image.addEventListener('error', () => {
    if (image.parentNode === container) container.textContent = initial;
  }, {once:true});
  container.replaceChildren(image);
}

// Link marks: the real brand mark in its own color (very light brand colors fall back to ink),
// a globe for any other site and an envelope for email. No tiles or backgrounds.
const inkFor=hex=>{const n=parseInt(String(hex).slice(1),16),r=n>>16&255,g=n>>8&255,b=n&255;return (0.299*r+0.587*g+0.114*b)/255>.72?'#0b0b0c':hex;};
const globeSvg=size=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">${iconStrokes.globe}</svg>`;
const mailSvg=size=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">${iconStrokes.letter}</svg>`;
const linkIconSvg=(field,href,size=16)=>{
 if(field==='email')return mailSvg(size);
 const brand=href?brandFor(href):null;
 return brand?brandSvg(brand.id,size).replace("<svg ",`<svg style="--brand:${inkFor(brand.color)}" `):globeSvg(size);
};
const validEmail=value=>/^[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[a-z]{2,}$/i.test(String(value||''));
const status=document.getElementById('creator-public-status'),id=document.querySelector('[data-creator-id]')?.getAttribute('data-creator-id')||new URLSearchParams(location.search).get('id');
const creatorProfilePath=()=>{const path=document.querySelector('[data-creator-path]')?.getAttribute('data-creator-path')||'';return path.startsWith('/creator/')?location.origin+path:location.origin+'/creator?id='+encodeURIComponent(id||'');};
const safeUrl=value=>{try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)?url.href:null;}catch{return null;}};
const actionStatus=document.getElementById('creator-action-status');
// Timeline helpers: short post ages ("5m", "3h", "2d", then "Nov 25") and plain line icons.
const postAge=time=>{if(!Number.isFinite(time))return '';const seconds=Math.max(0,(Date.now()-time)/1000);if(seconds<60)return 'now';if(seconds<3600)return Math.floor(seconds/60)+'m';if(seconds<86400)return Math.floor(seconds/3600)+'h';if(seconds<604800)return Math.floor(seconds/86400)+'d';const date=new Date(time);return date.toLocaleDateString('en-US',{month:'short',day:'numeric',...(date.getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{})});};
const postIcon=path=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">${path}</svg>`;
const postIcons={
 like:postIcon('<path d="M12 20s-7-4.35-7-10a4 4 0 0 1 7-2.65A4 4 0 0 1 19 10c0 5.65-7 10-7 10Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>'),
 save:postIcon('<path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>'),
 share:postIcon('<path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'),
};
// Share profile: the phone's share sheet where there is one, otherwise copy the link. The button itself
// confirms ("Link copied") so it is obvious it worked, and there is always a fallback that works.
{
 const shareButton=document.getElementById('creator-share');
 const shareLabel=shareButton.innerHTML;
 const profileLink=()=>creatorProfilePath();
 const copyText=async text=>{
  try{await navigator.clipboard.writeText(text);return true;}catch{}
  const field=document.createElement('textarea');field.value=text;field.setAttribute('readonly','');field.style.cssText='position:fixed;top:0;left:0;opacity:0;pointer-events:none';
  document.body.append(field);field.select();field.setSelectionRange(0,text.length);let copied=false;try{copied=document.execCommand('copy');}catch{}field.remove();return copied;
 };
 let reset=0;
 const confirm=text=>{clearTimeout(reset);shareButton.classList.add('is-copied');shareButton.innerHTML='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'+text;reset=setTimeout(()=>{shareButton.classList.remove('is-copied');shareButton.innerHTML=shareLabel;},2200);};
 shareButton.onclick=async()=>{
  const url=profileLink(),name=(document.getElementById('creator-title')?.textContent||'').trim();
  const touch=matchMedia('(hover: none) and (pointer: coarse)').matches;
  if(touch&&navigator.share){try{await navigator.share({title:name?`${name} on Digivated`:'Digivated profile',url});return;}catch(error){if(error?.name==='AbortError')return;}}
  if(await copyText(url)){confirm('Link copied');actionStatus.textContent='Profile link copied.';}
  else{actionStatus.replaceChildren(document.createTextNode('Copy this link: '));const input=document.createElement('input');input.value=url;input.readOnly=true;input.className='creator-share-field';input.setAttribute('aria-label','Profile link');actionStatus.append(input);input.focus();input.select();}
 };
}
if(!id||!/^[a-f0-9-]{36}$/i.test(id))status.textContent='This profile could not be found.';
else (async()=>{
 const auth=await accountSession({optional:true}).catch(()=>null),headers=auth?.state==='signed-in'?{Authorization:`Bearer ${auth.session.access_token}`}:{},response=await fetch('/api/creator-profile?id='+encodeURIComponent(id),{headers,cache:'no-store'}),data=await response.json();
 if(response.ok&&/^[a-f0-9-]{36}$/i.test(String(data.movedTo||''))){location.replace('/creator?id='+data.movedTo);return;}
 if(!response.ok){if(response.status===404&&!document.querySelector('meta[name="robots"]')){const meta=document.createElement('meta');meta.name='robots';meta.content='noindex,follow';document.head.append(meta);}
  if(response.status===404&&auth?.state==='signed-in'&&auth.session?.user?.id===id){const setup=document.createElement('a');setup.href='/dashboard?tab=profile';setup.textContent='Set up your profile →';status.replaceChildren(document.createTextNode('Your public profile isn’t set up yet. '),setup);return;}
  throw Error(data.error||'This profile could not be found.');}
 const {profile,projects=[]}=data;
 // Profile details: headline, location, joined date, extra links, skills, open to, building, stats.
 const text=(id,value)=>{const node=document.getElementById(id);if(!node)return;const target=node.querySelector('span')||node;target.textContent=value||'';node.hidden=!value;};
 const chipList=(id,items,labels={})=>{const box=document.getElementById(id);if(!box)return 0;box.replaceChildren(...items.map(item=>Object.assign(document.createElement('span'),{textContent:labels[item]||item})));return items.length;};
 const openLabels={feedback:'Feedback','beta-testers':'Beta testers',collaborators:'Collaborators',work:'New work'};
 const showCard=(id,on)=>{const card=document.getElementById(id);if(card)card.hidden=!on;return on;};
 // Links read like a social profile: the site's own address, or the @handle for social accounts.
 const linkLabel=(field,href)=>{try{const url=new URL(href),host=url.hostname.replace(/^www\./,''),first=url.pathname.split('/').filter(Boolean)[0]||'';
  if(field==='social'&&first&&/^(x|twitter|threads|instagram|tiktok)\.(com|net)$/.test(host))return '@'+first.replace(/^@/,'').slice(0,30);
  if(field==='social'&&/^youtube\.com$/.test(host)&&first.startsWith('@'))return first.slice(0,30);
  if(field==='social'&&brandFor(href))return brandFor(href).name;
  if(field==='website'||field==='social'){const path=url.pathname.replace(/\/+$/,'');return (host+(path.length>1&&path.length<24?path:'')).slice(0,40);}
 }catch{}return field==='github'?'GitHub':field==='linkedin'?'LinkedIn':'';};
 const linkWords={website:'Website',social:'Social',github:'GitHub',linkedin:'LinkedIn',email:'Email'};
 // Everything the owner can change is painted here, so saving from Edit profile updates the page in place.
 const paintProfile=p=>{
  document.title=p.name+' · Digivated';const summary=(p.bio||`Projects and posts by ${p.name} on Digivated.`).replace(/\s+/g,' ').slice(0,180);for(const selector of ['meta[name="description"]','meta[property="og:description"]','meta[name="twitter:description"]']){const node=document.querySelector(selector);if(node)node.setAttribute('content',summary);}for(const selector of ['meta[property="og:title"]','meta[name="twitter:title"]']){const node=document.querySelector(selector);if(node)node.setAttribute('content',p.name+' · Digivated');}
  document.getElementById('creator-title').textContent=p.name;const avatar=document.getElementById('creator-avatar');avatar.textContent=p.name.slice(0,1).toUpperCase();if(p.logoUrl){const image=document.createElement('img');image.src=p.logoUrl;image.alt='';showAvatar(avatar,image);}document.getElementById('creator-bio').textContent=p.bio||'Building and sharing on Digivated.';
  text('creator-headline',p.headline);
  text('creator-location',p.location);
  const details=[showCard('creator-skills-card',chipList('creator-skills',Array.isArray(p.skills)?p.skills:[])>0),showCard('creator-opento-card',chipList('creator-opento',Array.isArray(p.openTo)?p.openTo:[],openLabels)>0),showCard('creator-building-card',!!p.building)];
  document.getElementById('creator-building').textContent=p.building||'';
  const detailBox=document.getElementById('creator-details');if(detailBox)detailBox.hidden=!details.some(Boolean);
  const source=document.getElementById('creator-social');
  source.parentElement.querySelectorAll('[data-network]').forEach(node=>node.remove());
  for(const value of p.socialLinks||[]){
   const href=safeUrl(value),brand=href&&brandFor(href);
   if(!brand||[p.social,p.website].includes(href))continue;
   const link=source.cloneNode(true);
   link.removeAttribute('id');
   link.dataset.network=brand.id;
   link.hidden=false;
   link.href=href;
   link.querySelector('[data-link-label]').textContent=brand.name;
   link.querySelector('[data-link-icon]').innerHTML=linkIconSvg('social',href);
   link.setAttribute('aria-label',brand.name+' · '+linkLabel('social',href)+' (opens a new tab)');
   source.parentElement.append(link);
  }
  for(const [field,value] of [['website',p.website],['social',p.social],['github',p.github],['linkedin',p.linkedin],['email',p.email]]){
   const href=field==='email'?(validEmail(value)?'mailto:'+String(value).trim():null):safeUrl(value),link=document.getElementById('creator-'+field);if(!link)continue;
   link.hidden=!href;const label=link.querySelector('[data-link-label]'),icon=link.querySelector('[data-link-icon]');
   if(href){link.href=href;const words=field==='email'?String(value).trim():linkLabel(field,href);if(label)label.textContent=words||linkWords[field];if(icon)icon.innerHTML=linkIconSvg(field,href);
    const brand=field==='email'?null:brandFor(href);link.setAttribute('aria-label',field==='email'?`Email ${p.name}`:`${brand?brand.name:'Website'}: ${words||linkWords[field]} (opens a new tab)`);}
   else{link.removeAttribute('href');link.removeAttribute('aria-label');if(label)label.textContent=linkWords[field];if(icon)icon.innerHTML='';}
  }
 };
 paintProfile(profile);
 const canonical=document.querySelector('link[rel="canonical"]');if(canonical)canonical.href=creatorProfilePath().replace(location.origin,'https://digivated.com');
 const recognition = document.getElementById('creator-reputation');
 if (profile.reputation) {
   const { emblem, status, label } = profile.reputation;
   recognition.textContent = `${emblem} ${status}${label ? ` · ${label}` : ''}`;
   recognition.hidden = false;
 }
 const joined=Date.parse(profile.joinedAt);text('creator-joined',Number.isFinite(joined)?'Joined '+new Date(joined).toLocaleDateString('en-US',{month:'long',year:'numeric'}):'');
 const stat=(id,value)=>{const node=document.getElementById(id);if(node)node.textContent=new Intl.NumberFormat('en-US',{notation:'compact'}).format(Number(value)||0);};
 stat('creator-stat-projects',projects.length);
 // Automatic profiles made from a launch invite the real maker to take them over.
 const claim=document.getElementById('creator-claim');if(claim)claim.hidden=!data.claimable;
 // Maker / Browser label next to the name.
 const rolePill=document.getElementById('creator-role');
 if(rolePill){const role=profile.role==='browser'?'browser':'maker';rolePill.textContent=role==='browser'?'Browser':'Maker';rolePill.dataset.role=role;rolePill.title=role==='browser'?'Explores launches, gives feedback and joins discussions':'Builds and launches projects on Digivated';rolePill.hidden=false;}
 paintMakerBadges(document.querySelector('.creator-name-row'), data.badges);
 const compact=count=>new Intl.NumberFormat('en-US',{notation:'compact'}).format(Math.max(0,Number(count)||0));
 const followerCount=document.getElementById('creator-followers'),followingCount=document.getElementById('creator-stat-following');
 let followers=Number(data.followers)||0,followingTotal=Number(data.followingCount)||0;
 followerCount.textContent=compact(followers);followingCount.textContent=compact(followingTotal);
 const signIn=()=>{location.href='/login?next='+encodeURIComponent(location.pathname+location.search);};
 // One request shape for every follow button on the page.
 const setFollow=async(targetId,next)=>{const result=await fetch('/api/creator-profile?action=follow',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({id:targetId,operation:next?'follow':'unfollow'})}),reply=await result.json().catch(()=>({}));if(!result.ok)throw Error(reply.error||'Could not update follow.');return reply;};
 const plusIcon='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
 const checkIcon='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
 const paintFollow=(button,on)=>{button.classList.toggle('is-following',on);button.setAttribute('aria-pressed',String(on));button.innerHTML=on?`<span class="follow-state">${checkIcon}Following</span><span class="follow-hover">Unfollow</span>`:`${plusIcon}<span>Follow</span>`;};
 const follow=document.getElementById('creator-follow');let following=!!data.following;
 if(!data.ownProfile){follow.hidden=false;paintFollow(follow,following);follow.onclick=async()=>{if(auth?.state!=='signed-in')return signIn();follow.disabled=true;try{const reply=await setFollow(id,!following);following=!!reply.following;paintFollow(follow,following);followers=Number(reply.followers)||0;followerCount.textContent=compact(followers);actionStatus.textContent=following?`You’re following ${profile.name}.`:`You unfollowed ${profile.name}.`;}catch(error){actionStatus.textContent=humanError(error);}finally{follow.disabled=false;}};}
 // Edit profile on your own profile, like X and Threads: a dialog with your saved details.
 // It saves through the same API as the dashboard and repaints this page without a reload.
 if(data.ownProfile&&auth?.state==='signed-in'){
  const openButton=document.getElementById('creator-edit-open'),dialog=document.getElementById('creator-edit'),form=document.getElementById('creator-edit-form');
  if(openButton&&dialog&&form){
   openButton.hidden=false;
   const fields=form.querySelector('[data-edit-fields]'),editStatus=form.querySelector('[data-edit-status]'),save=form.querySelector('[data-edit-save]'),photoInput=form.querySelector('[data-edit-photo]'),photo=form.querySelector('[data-edit-avatar]'),count=form.querySelector('[data-edit-count]');
   const editor=profileEditor(form);
   const names=['name','headline','bio','location','website','social','email','building','skills','github','linkedin'];
   let saved=null,newPhoto='',currentPhoto=profile.logoUrl||'',busy=false,snapshot='';
   const values=()=>JSON.stringify([editor.links(),editor.pending(),...names.map(name=>form.elements[name].value),...[...form.querySelectorAll('input[name=openTo]')].map(box=>box.checked),newPhoto]);
   const paintPhoto=src=>{photo.replaceChildren();if(src){const image=document.createElement('img');image.src=src;image.alt='';photo.append(image);}else photo.textContent=(form.elements.name.value.trim()||profile.name||'D').slice(0,1).toUpperCase();};
   const fill=p=>{setTimeout(()=>paintLinkIcons());for(const name of names)form.elements[name].value=name==='skills'?(Array.isArray(p.skills)?p.skills.join(', '):''):String(p[name]||'');for(const box of form.querySelectorAll('input[name=openTo]'))box.checked=Array.isArray(p.openTo)&&p.openTo.includes(box.value);count.textContent=`${form.elements.bio.value.length}/240`;editor.load(p);};
   const say=message=>{editStatus.textContent=message||'';};
   // Each link field shows the brand it points to as you type (X, Threads, GitHub…), or a globe / mail mark.
   const paintLinkIcons=()=>{for(const slot of form.querySelectorAll('[data-edit-link-icon]')){const name=slot.dataset.editLinkIcon,value=form.elements[name]?.value||'';slot.innerHTML=linkIconSvg(name,name==='email'?value:link(value),18);slot.classList.toggle('is-brand',!!(name!=='email'&&value&&brandFor(link(value))));}};
   for(const slot of form.querySelectorAll('[data-edit-link-icon]'))form.elements[slot.dataset.editLinkIcon]?.addEventListener('input',paintLinkIcons);
   form.elements.bio.addEventListener('input',()=>{count.textContent=`${form.elements.bio.value.length}/240`;});
   form.elements.name.addEventListener('input',()=>{if(!newPhoto&&!currentPhoto)paintPhoto('');});
   const load=async()=>{
    fields.disabled=true;save.disabled=true;say('Loading your profile…');
    try{
     const response=await fetch('/api/creator-profile',{headers,cache:'no-store',signal:AbortSignal.timeout(10000)}),reply=await response.json().catch(()=>({}));
     if(!response.ok)throw Error(reply.error||'Your profile could not be loaded.');
     saved=reply.profile||{};fill(saved);paintPhoto(currentPhoto);snapshot=values();say('');fields.disabled=false;save.disabled=false;
    }catch(error){say(humanError(error));}
   };
   const openEditor=()=>{
    newPhoto='';photoInput.value='';say('');
    if(typeof dialog.showModal==='function'){if(!dialog.open)dialog.showModal();}else dialog.setAttribute('open','');
    if(saved){fill(saved);paintPhoto(currentPhoto);snapshot=values();fields.disabled=false;save.disabled=false;}
    else void load();
   };
   // Closing with unsaved changes asks first, like the big apps do.
   const leave=()=>!saved||busy?!busy:values()===snapshot||confirm('Discard your changes?');
   const closeEditor=()=>{if(!leave())return;dialog.close?.();if(dialog.hasAttribute('open')&&!dialog.close)dialog.removeAttribute('open');};
   openButton.onclick=openEditor;
   form.querySelector('[data-edit-close]').onclick=closeEditor;
   dialog.addEventListener('cancel',event=>{if(!leave())event.preventDefault();});
   dialog.addEventListener('click',event=>{if(event.target===dialog)closeEditor();});
   dialog.addEventListener('close',()=>openButton.focus({preventScroll:true}));
   // Photos are cropped to a square and shrunk in the browser before upload.
   const squarePhoto=async file=>{
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>12_000_000)throw Error('Choose a PNG, JPG or WebP photo under 12 MB.');
    const image=await createImageBitmap(file),canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const side=Math.min(image.width,image.height),context=canvas.getContext('2d');context.imageSmoothingQuality='high';
    context.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,256,256);image.close?.();
    return canvas.toDataURL('image/webp',.85);
   };
   photoInput.onchange=async()=>{const file=photoInput.files?.[0];if(!file)return;try{newPhoto=await squarePhoto(file);paintPhoto(newPhoto);say('');}catch(error){newPhoto='';photoInput.value='';paintPhoto(currentPhoto);say(humanError(error));}};
   const link=value=>{const text=String(value||'').trim();return !text||/^[a-z][a-z0-9+.-]*:\/\//i.test(text)?text:/^[^\s/]+\.[^\s]+/.test(text)?'https://'+text:text;};
   form.onsubmit=async event=>{
    event.preventDefault();if(busy||!saved)return;
    const name=form.elements.name.value.trim();
    if(name.length<2){say('Add a name with at least 2 characters.');form.elements.name.focus();return;}
    if(form.elements.bio.value.trim().length>240){say('Keep your bio to 240 characters.');form.elements.bio.focus();return;}
    const body={socialLinks:editor.links(),name,bio:form.elements.bio.value.trim(),headline:form.elements.headline.value,location:form.elements.location.value,building:form.elements.building.value,skills:form.elements.skills.value,
     website:link(form.elements.website.value),social:link(form.elements.social.value),github:link(form.elements.github.value),linkedin:link(form.elements.linkedin.value),email:form.elements.email.value.trim(),openTo:[...form.querySelectorAll('input[name=openTo]:checked')].map(box=>box.value)};
    busy=true;save.disabled=true;fields.disabled=true;save.textContent='Saving…';say('');
    try{
     const response=await fetch('/api/creator-profile',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)}),reply=await response.json().catch(()=>({}));
     if(!response.ok)throw Error(reply.error||'Your profile could not be saved.');
     saved=reply.profile||saved;
     if(newPhoto){
      const upload=await fetch('/api/creator-profile?action=logo',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({image:newPhoto}),signal:AbortSignal.timeout(15000)}),uploaded=await upload.json().catch(()=>({}));
      if(!upload.ok)throw Error(uploaded.error||'Your details were saved, but the photo could not be uploaded.');
      currentPhoto=newPhoto;newPhoto='';photoInput.value='';
      for(const face of document.querySelectorAll('.creator-post-avatar')){const image=document.createElement('img');image.src=currentPhoto;image.alt='';showAvatar(face,image);}
      document.dispatchEvent(new Event('digivated:profile-logo-updated'));
     }
     // A new name means a new profile address; the server sends the page to it.
     if(saved.name!==profile.name){busy=false;location.replace('/creator?id='+encodeURIComponent(id));return;}
     const fresh=await fetch('/api/creator-profile?id='+encodeURIComponent(id),{headers,cache:'no-store',signal:AbortSignal.timeout(10000)}).then(r=>r.ok?r.json():null).catch(()=>null);
     Object.assign(profile,fresh?.profile||{...saved,logoUrl:profile.logoUrl},{logoUrl:currentPhoto||fresh?.profile?.logoUrl||''});
     paintProfile(profile);
     snapshot=values();busy=false;dialog.close?.();if(dialog.hasAttribute('open'))dialog.removeAttribute('open');
     actionStatus.textContent='Profile saved.';
    }catch(error){say(humanError(error));}
    finally{busy=false;save.disabled=false;fields.disabled=false;save.textContent='Save';}
   };
   if(location.hash==='#edit'){history.replaceState(null,'',location.pathname+location.search);openEditor();}
  }
 }
 // Followers / Following lists.
 const dialog=document.getElementById('creator-connections'),peopleList=document.getElementById('creator-connections-list'),listStatus=document.getElementById('creator-connections-status'),listTitle=document.getElementById('creator-connections-title');
 let listType='followers',listRequest=0;
 const personRow=person=>{const item=document.createElement('li'),link=document.createElement('a'),avatar=document.createElement('span'),copy=document.createElement('span'),name=document.createElement('strong'),meta=document.createElement('span');
  link.className='creator-person';link.href='/creator?id='+encodeURIComponent(person.id);avatar.className='creator-person-avatar';avatar.textContent=(person.name||'M').slice(0,1).toUpperCase();
  if(person.logoUrl){const image=document.createElement('img');image.src=person.logoUrl;image.alt='';image.loading='lazy';showAvatar(avatar,image);}
  copy.className='creator-person-copy';name.append(Object.assign(document.createElement('span'),{className:'creator-person-name',textContent:person.name}));const tag=document.createElement('span');tag.className='creator-role-pill';tag.dataset.role=person.role==='browser'?'browser':'maker';tag.textContent=person.role==='browser'?'Browser':'Maker';name.append(tag);
  meta.className='creator-person-headline';meta.textContent=person.headline||(person.role==='browser'?'Exploring launches on Digivated':'Building on Digivated');copy.append(name,meta);link.append(avatar,copy);item.append(link);
  if(person.self){const you=document.createElement('span');you.className='creator-person-you';you.textContent='You';item.append(you);}
  else{const button=document.createElement('button');button.type='button';button.className='creator-person-follow';let on=!!person.following;paintFollow(button,on);button.setAttribute('aria-label',`${on?'Unfollow':'Follow'} ${person.name}`);
   button.onclick=async()=>{if(auth?.state!=='signed-in')return signIn();button.disabled=true;try{const reply=await setFollow(person.id,!on);on=!!reply.following;paintFollow(button,on);button.setAttribute('aria-label',`${on?'Unfollow':'Follow'} ${person.name}`);
    if(data.ownProfile){followingTotal=Math.max(0,followingTotal+(on?1:-1));followingCount.textContent=compact(followingTotal);}
    if(person.id===id&&!data.ownProfile){following=on;paintFollow(follow,on);followers=Number(reply.followers)||0;followerCount.textContent=compact(followers);}
   }catch(error){listStatus.textContent=humanError(error);listStatus.hidden=false;}finally{button.disabled=false;}};item.append(button);}
  return item;};
 const loadConnections=async type=>{listType=type;const request=++listRequest;listTitle.textContent=type==='followers'?`People following ${profile.name}`:`People ${profile.name} follows`;
  for(const tab of dialog.querySelectorAll('[data-connections-tab]')){const active=tab.dataset.connectionsTab===type;tab.setAttribute('aria-selected',String(active));tab.classList.toggle('active',active);tab.textContent=(tab.dataset.connectionsTab==='followers'?'Followers ':'Following ')+compact(tab.dataset.connectionsTab==='followers'?followers:followingTotal);}
  peopleList.replaceChildren();listStatus.hidden=false;listStatus.textContent='Loading…';
  try{const result=await fetch(`/api/creator-profile?action=connections&id=${encodeURIComponent(id)}&type=${type}`,{headers,cache:'no-store'}),reply=await result.json().catch(()=>({}));if(request!==listRequest)return;if(!result.ok)throw Error(reply.error||'Could not load this list.');
   const people=Array.isArray(reply.people)?reply.people:[];peopleList.replaceChildren(...people.map(personRow));
   const hiddenCount=Math.max(0,(Number(reply.total)||0)-people.length);
   if(!people.length)listStatus.textContent=hiddenCount?'These members keep their profiles private.':type==='followers'?`No followers yet. Be the first to follow ${profile.name}.`:`${profile.name} isn’t following anyone yet.`;
   else if(hiddenCount)listStatus.textContent=`${hiddenCount} more ${hiddenCount===1?'member keeps their':'members keep their'} profile private.`;
   else{listStatus.textContent='';listStatus.hidden=true;}
  }catch(error){if(request===listRequest)listStatus.textContent=humanError(error);}};
 const openConnections=type=>{if(!dialog)return;if(typeof dialog.showModal==='function'){if(!dialog.open)dialog.showModal();}else dialog.setAttribute('open','');loadConnections(type);};
 for(const button of document.querySelectorAll('[data-connections]'))button.onclick=()=>openConnections(button.dataset.connections);
 if(dialog){for(const tab of dialog.querySelectorAll('[data-connections-tab]'))tab.onclick=()=>{if(tab.dataset.connectionsTab!==listType)loadConnections(tab.dataset.connectionsTab);};
  dialog.querySelector('[data-close-connections]').onclick=()=>dialog.close?.();
  dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close?.();});}
 const postList=document.getElementById('creator-posts');
 let projectsShown = false;
 let postsStatus = 'Loading posts…';
 status.textContent = postsStatus;
 const projectTitle = document.getElementById('creator-projects-title');
 const list=document.getElementById('creator-projects');
 const dayLabel=value=>{const time=Date.parse(value||'');return Number.isFinite(time)?new Date(time).toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'}):'';};
 for(const project of projects){const article=document.createElement('article'),link=document.createElement('a'),title=document.createElement('h3'),description=document.createElement('p'),meta=document.createElement('span'),feedback=document.createElement('a');
 article.className='creator-project';const page=/^\/[a-z0-9]/i.test(String(project.pageUrl||''))?project.pageUrl:'';const outside=safeUrl(project.url);
 link.className='creator-project-main';link.href=page||outside||'/discover';if(!page&&outside)setProjectLink(link,outside);
 const logo=document.createElement('span');logo.className='creator-project-logo';logo.setAttribute('aria-hidden','true');logo.textContent=String(project.name||'P').slice(0,1).toUpperCase();
 if(/^\/[a-z0-9]/i.test(String(project.image||''))||safeUrl(project.image)){const image=document.createElement('img');image.src=project.image;image.alt='';image.loading='lazy';image.decoding='async';image.addEventListener('error',()=>image.remove(),{once:true});logo.append(image);}
 const copy=document.createElement('span');copy.className='creator-project-copy';
 title.textContent=project.name;if(project.hunted===true){const shared=document.createElement('span');shared.className='dg-badge dg-badge-hunted';shared.textContent='Submitted';shared.title='Shared by this member. They did not make it.';title.append(shared);}for(const key of projectMarks(project)){const badge=document.createElement('span');badge.className=key==='member'?'dg-badge dg-badge-member':'dg-badge';if(key==='member'){const mark=document.createElement('span');mark.className='dg-member-mark';mark.setAttribute('aria-hidden','true');badge.append(mark);}badge.append(key==='member'?'Pro':key==='spot'?'Spot':key==='fresh'?'New this week':'↗ Rising');title.append(badge);}description.textContent=project.description;meta.className='creator-activity-date';meta.textContent=[project.category,dayLabel(project.publishedAt||project.date)].filter(Boolean).join(' · ')||'Published project';copy.append(title,description,meta);link.append(logo,copy);
 const actions=document.createElement('div');actions.className='creator-project-actions';feedback.className='creator-feedback-link';feedback.href=projectFeedbackHref(project.id,project.pageUrl);feedback.textContent='Give feedback';actions.append(feedback);
 if(outside){const visit=document.createElement('a');visit.className='creator-project-visit';setProjectLink(visit,outside);visit.textContent='Visit ↗';visit.setAttribute('aria-label',`Visit ${project.name} (opens a new tab)`);actions.append(visit);}
 article.append(link,actions);list.append(article);}
 const tabs = [...document.querySelectorAll('[data-profile-tab]')];
 for (const tab of tabs) {
   tab.addEventListener('click', () => {
     projectsShown = tab.dataset.profileTab === 'projects';
     for (const item of tabs) {
       item.classList.toggle('active', item === tab);
       item.setAttribute('aria-pressed', String(item === tab));
     }
     postList.hidden = projectsShown;
     list.hidden = !projectsShown;
     projectTitle.hidden = !projectsShown || !projects.length;
     status.textContent = projectsShown
       ? (projects.length ? `${projects.length} published project${projects.length === 1 ? '' : 's'}` : 'No published projects yet.')
       : postsStatus;
   });
   tab.disabled = false;
 }

 try{const postResponse=await fetch('/api/creator-profile?action=posts&author='+encodeURIComponent(id),{headers,cache:'no-store'}),postData=await postResponse.json();if(!postResponse.ok)throw Error('Posts are temporarily unavailable.');
 postsStatus=postData.posts.length?`${postData.posts.length} recent posts`:'No posts yet.';{const node=document.getElementById('creator-stat-posts');if(node)node.textContent=String(postData.posts.length);}for(const post of postData.posts){const article=document.createElement('article'),heading=document.createElement('strong'),time=document.createElement('time'),body=document.createElement('p');article.className='creator-post';article.id='post-'+post.id;heading.textContent=profile.name;time.dateTime=post.createdAt;const posted=Date.parse(post.createdAt);time.textContent=postAge(posted);if(Number.isFinite(posted))time.title=new Date(posted).toLocaleString('en-US',{dateStyle:'medium',timeStyle:'short'});body.textContent=post.body;
 const face=document.createElement('span');face.className='creator-post-avatar';face.setAttribute('aria-hidden','true');face.textContent=profile.name.slice(0,1).toUpperCase();if(profile.logoUrl){const image=document.createElement('img');image.src=profile.logoUrl;image.alt='';image.loading='lazy';showAvatar(face,image);}
 const main=document.createElement('div');main.className='creator-post-main';const head=document.createElement('div');head.className='creator-post-head';const dot=document.createElement('span');dot.className='creator-post-dot';dot.setAttribute('aria-hidden','true');dot.textContent='·';head.append(heading,dot,time);main.append(head,body);article.append(face,main);
 if(post.media?.url){const media=post.media.type.startsWith('video/')?document.createElement('video'):document.createElement('img');media.src=post.media.url;media.className='creator-post-media';if(media.tagName==='VIDEO'){media.controls=true;media.preload='none';media.playsInline=true;}else{media.alt='Media shared with this post';media.loading='lazy';}main.append(media);}
 const actions=document.createElement('div');actions.className='creator-post-actions';
 for(const kind of ['like','save']){const button=document.createElement('button');button.type='button';button.dataset.postAction=kind;let active=!!post[kind==='like'?'liked':'saved'];const label=()=>kind==='like'?`${active?'Liked':'Like'}${post.likes?' · '+post.likes:''}`:active?'Saved':'Save';const paint=()=>{button.innerHTML=postIcons[kind];const text=document.createElement('span');text.textContent=label();button.append(text);};paint();button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));button.onclick=async()=>{if(auth?.state!=='signed-in'){location.href='/login?next='+encodeURIComponent(location.pathname+location.search);return;}button.disabled=true;try{const response=await fetch('/api/creator-profile?action=react',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({id:post.id,kind})}),result=await response.json();if(!response.ok)throw Error(result.error||'Could not update this post.');active=!!result.active;if(kind==='like')post.likes=result.likes;paint();button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));}catch(error){actionStatus.textContent=humanError(error);}finally{button.disabled=false;}};actions.append(button);}
 const share=document.createElement('button');share.type='button';share.dataset.postAction='share';share.innerHTML=postIcons.share;share.append(Object.assign(document.createElement('span'),{textContent:'Share'}));share.onclick=async()=>{const url=new URL(location.href);url.hash=article.id;try{await navigator.clipboard.writeText(url.href);actionStatus.textContent='Post link copied.';}catch{actionStatus.textContent='Copy this link: '+url.href;}};actions.append(share);
 // Your own profile: a Delete button that asks once more before removing the post.
 if(data.ownProfile){const remove=document.createElement('button');remove.type='button';remove.className='creator-post-delete';remove.textContent='Delete';let armed=null;remove.onclick=async()=>{if(!armed){remove.textContent='Tap again to delete';remove.classList.add('is-armed');armed=setTimeout(()=>{armed=null;remove.textContent='Delete';remove.classList.remove('is-armed');},4000);return;}clearTimeout(armed);armed=null;remove.disabled=true;remove.textContent='Deleting…';try{const result=await fetch('/api/creator-profile?action=delete-post',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({id:post.id})}),reply=await result.json().catch(()=>({}));if(!result.ok)throw Error(reply.error||'This post could not be deleted.');article.remove();const left=postList.querySelectorAll('.creator-post').length;postsStatus=left?`${left} recent posts`:'No posts yet.';status.textContent=postsStatus;const count=document.getElementById('creator-stat-posts');if(count)count.textContent=String(left);actionStatus.textContent='Post deleted.';}catch(error){remove.disabled=false;remove.textContent='Delete';remove.classList.remove('is-armed');actionStatus.textContent=humanError(error);}};actions.append(remove);}
 main.append(actions);postList.append(article);}}catch{postsStatus='Posts are temporarily unavailable.';}
 if (!projectsShown) {
   status.textContent = postsStatus;
   if (location.hash.startsWith('#post-')) document.getElementById(location.hash.slice(1))?.scrollIntoView();
 }

})().catch(error=>{status.textContent=humanError(error);});
