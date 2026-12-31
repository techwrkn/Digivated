import { directoryIcon } from '../lib/directory-icons.mjs';
import { fitFile, fitImage } from './fit-image.js';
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

// Owner listings merge under the verified register. They carry no Domain
// Rating, so they never outrank a verified entry on the DR sort.
const ownerList = document.querySelector('[data-owner-list]');
if (ownerList) {
  fetch('/api/directory-listings').then(r => r.ok ? r.json() : { listings: [] }).then(({ listings }) => {
    if (!listings?.length) return;
    ownerList.hidden = false;
    for (const d of listings) {
      const li = document.createElement('li');
      li.dataset.id = d.slug; li.dataset.category = d.focus; li.dataset.name = d.name;
      li.dataset.dr = '0'; li.dataset.cost = d.price; li.dataset.domain = d.domain;
      li.dataset.follow = d.follow; li.dataset.owner = '1';
      const brand = document.createElement('div'); brand.className = 'dir-brand';
      const link = document.createElement('a'); link.className = 'dir-name'; link.href = d.path;
      const logo = document.createElement('span');
      logo.className = 'dir-logo';
      logo.setAttribute('aria-hidden', 'true');
      logo.textContent = d.name.charAt(0).toUpperCase();
      const source = d.logo || directoryIcon(d.domain);
      if (source) {
        const img = document.createElement('img');
        img.alt = '';
        img.width = img.height = 32;
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => img.remove(), { once: true });
        img.src = source;
        logo.append(img);
      }
      link.append(logo);
      const wrap=document.createElement('span');wrap.className='dir-name-text';const name=document.createElement('strong');name.textContent=d.name;const note=document.createElement('small');note.textContent=d.description;wrap.append(name,note);link.append(wrap);brand.append(link);
      const focus = document.createElement('span'); focus.className = 'dir-focus'; focus.textContent = d.focus;
      const dr = document.createElement('span'); dr.className = 'dir-dr dir-dr-none'; dr.textContent = 'New'; dr.title = 'Owner listed. Domain Rating not verified yet.';
      const type = document.createElement('span'); type.className = 'dir-type'; type.textContent = 'Dofollow';
      const price = document.createElement('span'); price.className = 'dir-price' + (d.price === 'Free' ? ' free' : ''); price.textContent = d.price;
      const visit = document.createElement('a'); visit.className = 'dir-out'; visit.href = d.url;
      visit.rel = 'noopener'; visit.target = '_blank'; visit.setAttribute('aria-label', 'Visit ' + d.name); visit.textContent = '↗';
      const pos=document.createElement('b');pos.className='dir-position';pos.textContent='';const verified=document.createElement('span');verified.className='dir-verified';verified.textContent='Owner listed';li.append(pos,brand,focus,dr,type,price,verified,document.createElement('span'),visit);
      ownerList.append(li);
      rows.push(li);
    }
    refresh();
  }).catch(() => {});
}

const ownerForm = document.querySelector('[data-owner-listing]');
if (ownerForm) {
  const next = document.querySelector('[data-owner-next]');
  const status = document.querySelector('[data-owner-status]');
  let listingId = new URLSearchParams(location.search).get('listing') || '';
  let token = sessionStorage.getItem('dg-directory-token') || '';
  const post = async (action, payload) => {
    const response = await fetch('/api/directory-listings?action=' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Something went wrong. Try again.');
    return data;
  };
  const formStatus = document.querySelector('[data-form-status]');
  const autofillStatus = document.querySelector('[data-autofill-status]');
  const preview = document.querySelector('[data-logo-preview]');
  let logoImage = '';
  const showLogo = value => { logoImage = value; preview.src = value; preview.hidden = !value; };
  ownerForm.elements.logoFile.addEventListener('change', async event => {
    const file = event.target.files[0]; if (!file) return;
    try { showLogo(await fitFile(file)); formStatus.textContent = 'Logo ready.'; }
    catch (error) { event.target.value = ''; formStatus.textContent = error.message; }
  });
  const syncPlan = () => {
    const paid = ownerForm.elements.plan.value === 'paid';
    document.querySelector('[data-badge-page]').hidden = paid;
    document.querySelector('[data-create-listing]').firstChild.textContent = paid ? 'Continue to $10 listing ' : 'Create free listing ';
  };
  ownerForm.addEventListener('change', event => { if (event.target.name === 'plan') syncPlan(); });
  syncPlan();
  // A listing's claim link names its site after the #, so every link is still one page to a crawler.
  const claimed = new URLSearchParams(location.hash.slice(1)).get('site') || new URLSearchParams(location.search).get('site');
  if (claimed && /^https:\/\/\S+$/.test(claimed) && !ownerForm.elements.url.value) ownerForm.elements.url.value = claimed;
  let autofilling = false;
  const autofill = async () => {
    const input = ownerForm.elements.url;
    let value = input.value.trim();
    if (value && !/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = 'https://' + value;
    input.value = value;
    if (!value || autofilling || !input.checkValidity()) return;
    autofilling = true;
    const button = document.querySelector('[data-autofill]'); button.disabled = true;
    autofillStatus.textContent = 'Reading your site…';
    try {
      const data = await post('autofill', { url: value });
      let filled = 0;
      for (const key of ['name','tagline','description','category','submitUrl','badgeUrl']) {
        if (data[key] && !ownerForm.elements[key].value.trim()) { ownerForm.elements[key].value = data[key]; filled++; }
      }
      if (data.logo && !logoImage) {
        try { showLogo(await fitImage(data.logo)); filled++; } catch {}
      }
      autofillStatus.textContent = filled ? 'Filled ' + filled + ' fields. Check them before you continue.' : 'Site read. Fill the rest yourself.';
    } catch (error) { autofillStatus.textContent = error.message; }
    finally { autofilling = false; button.disabled = false; }
  };
  document.querySelector('[data-autofill]').addEventListener('click', autofill);
  ownerForm.elements.url.addEventListener('paste', () => setTimeout(autofill, 0));
  ownerForm.elements.url.addEventListener('blur', () => { if (!ownerForm.elements.name.value.trim()) autofill(); });
  ownerForm.onsubmit = async event => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(ownerForm));
    delete fields.logoFile;
    if (logoImage) fields.logoImage = logoImage;
    if (fields.plan === 'paid') delete fields.badgeUrl;
    formStatus.textContent = 'Creating your listing.';
    status.textContent = 'Creating your listing.';
    try {
      const data = await post('create', fields);
      listingId = data.listing.id; token = data.token;
      sessionStorage.setItem('dg-directory-token', token);
      for (const key of ['text', 'light', 'dark']) {
        document.querySelector(`[data-snippet="${key}"]`).value = data.snippets[key];
      }
      document.querySelector('[data-owner-token]').value = token;
      const paid = fields.plan === 'paid';
      document.querySelector('[data-free-next]').hidden = paid;
      document.querySelector('[data-paid-next]').hidden = !paid;
      next.hidden = false;
      formStatus.textContent = '';
      status.textContent = paid ? data.listing.name + ' is created. Pay $10 once to make it permanent.' : data.listing.name + ' is created. Add the badge, then verify to go live free.';
      next.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) { formStatus.textContent = error.message; status.textContent = error.message; }
  };
  document.querySelector('[data-verify-badge]')?.addEventListener('click', async () => {
    status.textContent = 'Checking your badge page.';
    try {
      const data = await post('verify', { id: listingId, token });
      status.textContent = data.ok ? 'Badge verified. Your directory is live on Digivated.' : data.problem;
    } catch (error) { status.textContent = error.message; }
  });
  document.querySelector('[data-pay-listing]')?.addEventListener('click', async () => {
    status.textContent = 'Opening Stripe Checkout.';
    try {
      const data = await post('checkout', { id: listingId, token });
      location.href = data.url;
    } catch (error) { status.textContent = error.message; }
  });
  if (new URLSearchParams(location.search).get('paid')) {
    next.hidden = false;
    status.textContent = 'Payment received by Stripe. Your permanent listing activates when the signed webhook lands, usually within a minute.';
  }
}
