import {brands,brandFor,brandSvg} from '../lib/social-brands.mjs';
import {networks,profileLink} from '../lib/profile-networks.mjs';
import '../styles/profile-editor.css';

function node(tag, cls, text=''){
  const el=document.createElement(tag);
  el.className=cls;
  el.textContent=text;
  return el;
}
function button(label,fn){
  const el=node('button','pe-action',label);
  el.type='button';
  el.addEventListener('click',fn);
  return el;
}
function icon(id){
  const mark=node('span','pe-icon');
  mark.innerHTML=brandSvg(id,17);
  return mark;
}

export function profileEditor(form){
  const f=form.elements;
  const skills=f.skills;
  const skillLabel=skills.closest('label');
  const group=node('div','pe-tools');
  const chosen=node('div','pe-tags');
  const suggestions=node('div','pe-tags pe-suggestions');
  const skillNote=node('small','pe-note');
  skillNote.role='status';
  const entry=node('input','pe-field');
  entry.placeholder='Add a skill';
  entry.setAttribute('aria-label','Add a skill');
  const line=node('div','pe-line');
  line.append(entry,button('Add',addSkills));
  group.append(chosen,line,skillNote,suggestions);
  skillLabel.after(group);
  skills.type='hidden';
  skillLabel.hidden=true;
  const title=node('div','pe-title','Skills');
  const total=node('small','');
  title.append(total);
  group.prepend(title);
  const list=()=>skills.value.split(',').map(s=>s.trim()).filter(Boolean);
  function changeSkills(items){
    skills.value=items.join(', ');
    skills.dispatchEvent(new Event('input',{bubbles:true}));
    paintSkills();
  }
  function addSkills(){
    const items=list();
    if(!entry.value.trim())return problem(entry,'Type a skill or choose a suggestion.');
    const additions=entry.value.split(/[,\n]/).map(s=>s.trim()).filter(Boolean);
    for(const item of additions){
      if(item.length>24)return problem(entry,'Use 24 characters or fewer per skill.');
      if(!items.some(s=>s.toLowerCase()===item.toLowerCase()))items.push(item);
    }
    if(items.length>8)return problem(entry,'Choose up to eight skills. Remove one to make room.');
    entry.value='';
    changeSkills(items);
    entry.focus();
    return true;
  }
  function paintSkills(){
    const items=list();
    total.textContent=items.length+' / 8';
    skillNote.textContent='Choose a suggestion or paste a comma-separated list.';
    chosen.replaceChildren();
    suggestions.replaceChildren();
    for(const skill of items){
      const remove=button(skill+' ×',()=>{changeSkills(items.filter(s=>s!==skill));entry.focus();});
      remove.setAttribute('aria-label','Remove '+skill);
      chosen.append(remove);
    }
    if(items.length<8){
      for(const name of ['Product design','Web development','AI workflows','Growth','UX research','Sales','Copywriting','Data analysis']){
        if(!items.some(s=>s.toLowerCase()===name.toLowerCase())){
          suggestions.append(button('+ '+name,()=>changeSkills([...items,name])));
        }
      }
    }
  }

  const panel=node('div','pe-tools pe-networks');
  const heading=node('div','pe-title','More social links');
  const counter=node('small','');
  heading.append(counter);
  const saved=node('div','pe-list');
  const platforms=node('div','pe-tags');
  const input=node('input','pe-field');
  input.setAttribute('aria-label','Additional social links');
  input.autocapitalize='off';
  input.spellcheck=false;
  const row=node('div','pe-line');
  const commit=button('Add',addLinks);
  const cancel=button('Cancel edit',()=>{input.value='';editing='';select('');input.focus();});
  cancel.hidden=true;
  row.append(input,commit);
  const hint=node('small','pe-note');
  hint.role='status';
  panel.append(heading,saved,platforms,row,cancel,hint);
  const social=f.social.closest('label');
  (f.linkedin.closest('.maker-profile-row')||social).after(panel);
  let links=[],platform='';
  function select(id){
    platform=id;
    cancel.hidden=!editing;
    commit.textContent=editing?'Update':'Add';
    for(const el of platforms.children)el.setAttribute('aria-pressed',String(el.dataset.id===id));
    input.placeholder=id?'@handle or profile URL':'Paste one or more links';
    hint.textContent=id?'Adding a '+brands[id].name+' profile.':'Choose a network for @handles. Links are public after saving.';
  }
  for(const [id] of Object.entries(networks)){
    const el=button('',()=>{select(platform===id?'':id);input.focus();});
    el.dataset.id=id;
    el.title=brands[id].name;
    el.setAttribute('aria-label',brands[id].name);
    el.append(icon(id));
    platforms.append(el);
  }
  function paintLinks(){
    counter.textContent=links.length+' / 6';
    saved.replaceChildren();
    for(const url of links){
      const brand=brandFor(url);
      if(!brand)continue;
      const item=node('div','pe-item');
      const edit=button('Edit',()=>{
        if(input.value.trim())return problem(input,'Add or clear the current link first.');
        input.value=url;
        editing=url;
        select(brand.id);
        input.focus();
        input.select();
      });
      const remove=button('×',()=>{
        if(editing===url){editing='';input.value='';select('');}
        links=links.filter(v=>v!==url);
        paintLinks();
        input.focus();
      });
      remove.setAttribute('aria-label','Remove '+brand.name+' link');
      const label=node('span','pe-address',url.replace(/^https:\/\//,''));
      label.title=url;
      item.append(icon(brand.id),label,edit,remove);
      saved.append(item);
    }
  }
  let editing='';
  function addLinks(){
    if(!input.value.trim())return problem(input,'Paste a profile link or choose a network and enter a handle.');
    const next=links.filter(v=>v!==editing);
    const parts=input.value.trim().split(/[\s,]+/).filter(Boolean);
    for(const raw of parts){
      const url=profileLink(raw,platform);
      if(!url)return problem(input,'Check the network and use a supported public profile URL.');
      if(next.includes(url)||profileLink(f.social.value)===url)return problem(input,'This link is already on your profile.');
      if(next.length===6)return problem(input,'Remove a link before adding another.');
      next.push(url);
    }
    links=next;
    editing='';
    input.value='';
    select('');
    paintLinks();
    input.focus();
    return true;
  }
  function problem(field,message){
    field.focus();
    field.setCustomValidity(message);
    field.reportValidity();
    field.setCustomValidity('');
    (field===entry?skillNote:hint).textContent=message;
    return false;
  }
  for(const [field,action] of [[entry,addSkills],[input,addLinks]]){
    field.addEventListener('keydown',event=>{
      if(event.key==='Enter'&&!event.isComposing){event.preventDefault();action();}
    });
  }
  input.addEventListener('input',()=>{
    const url=profileLink(input.value,platform);
    if(url)hint.textContent=brandFor(url).name+' · '+url.replace(/^https:\/\//,'');
    else select(platform);
  });
  for(const name of ['github','linkedin','social']){
    f[name].placeholder={github:'@handle or github.com/…',linkedin:'@handle or linkedin.com/in/…',social:'@handle on X or any URL'}[name];
  }
  const fixed=['website','github','linkedin','social'];
  function normalize(field){
    const value=field.value.trim();
    if(!value)return;
    const prefix={github:'github.com/',linkedin:'linkedin.com/in/',social:'x.com/'};
    if(prefix[field.name] && /^@[\w-]+$/.test(value))field.value='https://'+prefix[field.name]+value.slice(1);
    else if(/^[\w-]+(?:\.[\w-]+)+(?:\/|$)/.test(value))field.value='https://'+value;
  }
  for(const name of fixed){
    const field=f[name];
    field.addEventListener('blur',()=>normalize(field));
    if(form.id==='creator-profile-form'){
      const label=field.closest('label').querySelector('.maker-field-label');
      const mark=node('span','pe-icon');
      label.prepend(mark);
      const update=()=>{
        const id=brandFor(field.value)?.id||({github:'github',linkedin:'linkedin',social:'x'})[name];
        mark.innerHTML=id?brandSvg(id,16):'↗';
      };
      field.addEventListener('input',update);
      field.addEventListener('blur',update);
      field.addEventListener('profile-load',update);
    }
  }
  form.addEventListener('submit',event=>{
    fixed.forEach(name=>normalize(f[name]));
    if((entry.value.trim()&&!addSkills())||((input.value.trim()||editing)&&!addLinks())){
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },true);
  return {
    links:()=>links,
    pending:()=>[entry.value,input.value],
    load(profile){
      links=Array.isArray(profile?.socialLinks)?[...profile.socialLinks]:[];
      entry.value=input.value=editing='';
      select('');
      paintLinks();
      paintSkills();
      fixed.forEach(name=>f[name].dispatchEvent(new Event('profile-load')));
    }
  };
}
