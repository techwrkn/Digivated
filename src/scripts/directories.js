import { directories, launchPlan } from '../data/directories.mjs';

const $ = key => document.querySelector('[data-'+key+']');
const key = 'dg-directory-v1';
const state = new Map();
const tracker = $('directory').dataset.directory === 'tracker';
const list = $('list');
const rows = Array.from(list?.children || []);
const statuses = ['Saved','Submitted','Live','Skipped'];
let limit = 15, timer;
const say = text => {
  $('notice').textContent = text;
  clearTimeout(timer);
  timer = setTimeout(()=> { $('notice').textContent = ''; },3000);
};
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    state.clear();
    for (const d of directories) if (statuses.includes(saved[d.slug])) state.set(d.slug,saved[d.slug]);
  } catch { say('Device storage unavailable. Changes last until reload.'); }
}
function toggle(slug, value) {
  if (value) state.set(slug,value);
  else state.delete(slug);
  try { localStorage.setItem(key,JSON.stringify(Object.fromEntries(state))); }
  catch { say('Device storage unavailable. Changes last until reload.'); }
  refresh();
}
function refresh() {
  if ($('saved')) $('saved').textContent = state.size || '';
  for (const button of document.querySelectorAll('[data-save]')) {
    const saved = state.has(button.dataset.save);
    button.setAttribute('aria-pressed',String(saved));
    const label = button.querySelector('span');
    if (label) label.textContent = saved?'Saved':'Save';
    else button.setAttribute('aria-label',(saved?'Remove ':'Save ')+button.closest('li').dataset.name);
  }
  if (!list) return;
  const q = $('search')?.value.trim().toLowerCase() || '';
  const focus = $('focus')?.value;
  const status = $('status-filter')?.value;
  const link = $('link')?.value;
  const minimum = Number($('minimum')?.value || 0);
  document.querySelector('.dir-filter')?.classList.toggle('applied',Boolean(link || minimum || focus || $('sort')?.value));
  let count = 0;

  for (const row of rows) {
    const {id,category,name,domain} = row.dataset;
    const match = tracker ? state.has(id) && (!status || status === state.get(id))
      : Number(row.dataset.dr)>=minimum && (!link || (link==='sample' ? row.dataset.observed==='Followed' : !!row.dataset.follow)) &&
        (!focus || category===focus) && [name,domain,category].join(' ').toLowerCase().includes(q);
    row.hidden = !match || ++count > limit;
    const position = row.querySelector('.dir-position');
    if (position && !row.hidden && $('directory').dataset.directory!=='leaderboard') position.textContent = String(count);
    if (tracker && match) row.querySelector('select').value = state.get(id);

  }
  if ($('count')) $('count').textContent = count + (tracker ? (count === 1 ? ' site' : ' sites') : ' verified');
  if ($('compare')) $('compare').hidden = state.size < 2;
  $('empty').hidden = count > 0;
  $('more').hidden = count <= limit;
}
function reorder() {
  const order = $('sort')?.value;
  rows.sort(({dataset:a},{dataset:b})=> {
    if (order==='name') return a.name.localeCompare(b.name);
    if (order==='dr') return b.dr-a.dr || a.order-b.order;
    if (order==='free') return Number(b.cost==='Free')-Number(a.cost==='Free') || a.order-b.order;
    return a.order-b.order;
  });
  list.replaceChildren(...rows);
}
function runFilter() {
  limit=15;
  refresh();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    list.animate([{opacity:.55,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:200,easing:'ease-out'});
  }
}
load();
refresh();
addEventListener('storage',event=>{if(event.key===key){load();refresh();}});
for (const img of document.querySelectorAll('.dir-logo img')) {
  img.onerror = () => img.remove();
  if(img.complete && !img.naturalWidth) img.remove();
}
for (const button of document.querySelectorAll('[data-save]')) {
  button.onclick = () => {
    const slug = button.dataset.save;
    toggle(slug,state.has(slug)?null:'Saved');
  };
}
for (const row of rows) {
  const select = row.querySelector('select');
  if (select) select.onchange = () => toggle(row.dataset.id,select.value);
}
for (const name of ['search','focus','status-filter','sort','link','minimum']) {
  if ($(name)) $(name).oninput = () => { if(name==='sort') reorder(); runFilter(); };
}
if ($('reset')) $('reset').onclick=()=>{
  for (const field of ['search','focus','sort','link','minimum']) if ($(field)) $(field).value='';
  reorder();
  runFilter();
};
if ($('more')) $('more').onclick = () => {
  const first = list.querySelectorAll('li:not([hidden])').length;
  limit += 15;
  refresh();
  list.querySelectorAll('li:not([hidden])')[first]?.querySelector('a').focus({preventScroll:true});
};
const savedSites = () => directories.filter(d=>state.has(d.slug));
if ($('compare')) $('compare').onclick = () => {
  const grid=$('grid');
  grid.replaceChildren();
  for (const d of savedSites()) {
    const card=document.createElement('article');
    const a=document.createElement('a');
    a.href=d.path;
    a.textContent=d.name;
    card.append(a);
    for(const value of [d.focus,d.price,d.timing,'DR '+d.dr,...(d.follow?['Dofollow offer — '+d.follow]:[]),d.advice]) {
      const p=document.createElement('p');
      p.textContent=value;
      card.append(p);
    }
    grid.append(card);
  }
  $('comparison').showModal();
};
if ($('export')) $('export').onclick=()=>{
  const csv=[['Directory','URL','Status'],...savedSites().map(d=>[d.name,d.url,state.get(d.slug)])].map(row=>row.join(',')).join('\r\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));
  a.download='digivated-tracker.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000);
};
const copy = async text => {
  try { await navigator.clipboard.writeText(text); say('Copied'); }
  catch { window.prompt('Copy this text',text); }
};
const form=$('suggestion');
if (form) {
  const site=new URLSearchParams(location.search).get('site');
  if (site) {form.elements.site.value=site;form.elements.request.selectedIndex=1;}
  const body=()=>[form.elements.request.value,form.elements.site.value,form.elements.notes.value].join('\n\n');
  form.onsubmit=e=>{
    e.preventDefault();
    location.href=form.dataset.mail+'?subject='+encodeURIComponent(form.elements.request.value)+'&body='+encodeURIComponent(body());
  };
  $('copy-request').onclick=()=>{if(form.reportValidity()) void copy(body());};
}
if ($('embed')) $('embed').onclick=()=>copy('<img src="https://digivated.com/directories/'+$('embed').dataset.embed+'.svg" width="210" height="48" alt="Digivated directory ranking">');
const active=document.querySelector('.dir-tabs [aria-current]');
if (active) active.parentElement.scrollLeft = active.offsetLeft-(active.parentElement.clientWidth-active.offsetWidth)/2;

const filters=document.querySelector('.dir-filter');
if (filters) filters.onclick = () => {
  filters.setAttribute('aria-expanded',String(filters.getAttribute('aria-expanded')!=='true'));
};
const planner=$('plan');
if(planner) {
  if(location.hash==='#plan') planner.closest('details').open=true;
  planner.oninput=()=>{ $('preview').hidden=true; };
  planner.onsubmit=event=>{
    event.preventDefault();
    const {plan,estimated}=launchPlan(planner.elements.audience.value,Number(planner.elements.budget.value),8);
    const preview=$('preview');
    preview.hidden=false;
    $('total').textContent=plan.length+' sites within budget. Entry fees from $'+estimated+'.';
    preview.querySelector('ol').replaceChildren(...plan.map(d=>{
      const row=document.createElement('li'), link=document.createElement('a');
      link.href=d.path;
      link.textContent=d.name;
      row.append(link,' — '+d.price+', '+d.timing);
      return row;
    }));
    $('add-plan').onclick=()=>{
      for(const d of plan) if(!state.has(d.slug)) state.set(d.slug,'Saved');
      try{localStorage.setItem(key,JSON.stringify(Object.fromEntries(state)));}
      catch{say('Device storage unavailable. Changes last until reload.');}
      $('status-filter').value='';
      planner.closest('details').open=false;
      refresh();
    };
  };
}
