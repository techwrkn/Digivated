import {socialLinks} from './social-links.js';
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
/** Skills and socials, shared by the dashboard and the editor on a maker's own page. `options` go to social-links.js. */
export function profileEditor(form,options){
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

  const socials=socialLinks(form,options);
  function problem(field,message){
    field.focus();
    field.setCustomValidity(message);
    field.reportValidity();
    field.setCustomValidity('');
    skillNote.textContent=message;
    return false;
  }
  entry.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&!event.isComposing){event.preventDefault();addSkills();}
  });
  const website=f.website;
  function normalize(){
    const value=website.value.trim();
    if(/^[\w-]+(?:\.[\w-]+)+(?:\/|$)/.test(value))website.value='https://'+value;
  }
  website.addEventListener('blur',normalize);
  form.addEventListener('submit',event=>{
    normalize();
    if((entry.value.trim()&&!addSkills())||!socials.commit()){
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },true);
  return {
    links:socials.links,
    setLinks:socials.setLinks,
    pending:()=>[entry.value,socials.pending()],
    arrived:socials.arrived,
    /** After fields change from outside: Pilot's draft, or one kept in this browser. */
    repaint(){socials.paint();paintSkills();},
    load(profile,connected,oneTap){
      entry.value='';
      socials.load(profile,connected,oneTap);
      paintSkills();
    }
  };
}
