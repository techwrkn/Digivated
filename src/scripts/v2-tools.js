import { api, copyField, domain, el } from './v2-common.js';

import { grow } from './talk.js';
import { keepDraft } from './keep-draft.js';
import { matchTools } from '../lib/tool-match.mjs';

const get = selector => document.querySelector(selector);
const attribute = value => String(value).replace(/[&"<>]/g, char => ({
  '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;',
})[char]);
const signIn = () => el('a', { href: '/login?next=%2Ftools' }, 'Sign in and Pilot can do this for you.');

/* ---------- Find a tool ---------- */
const find = get('[data-find]'), found = get('[data-find-results]'), more = get('[data-find-more]'), told = get('[data-find-message]');
const want = find.elements.want;
let groups, asked = 0;
const directory = async () => (groups ??= (await import('../data/link-resources.mjs')).resourceGroups);

const row = pick => el('li', {}, el('a', { href: pick.href, target: '_blank', rel: 'noopener noreferrer' },
  el('b', {}, pick.name), el('span', {}, pick.why || pick.category)));

function showPicks(picks) {
  found.replaceChildren(...picks.map(row));
  found.hidden = !picks.length;
}
async function look() {
  const mine = ++asked, text = want.value.trim();
  told.textContent = '';
  get('[data-find-try]').hidden = Boolean(text);
  more.hidden = text.length < 4;
  if (text.length < 3) { showPicks([]); return; }
  const picks = matchTools(text, await directory());
  if (mine !== asked) return;
  showPicks(picks);
  if (!picks.length) told.textContent = 'No obvious match yet. Add a word, or let Pilot look.';
}
let wait;
want.addEventListener('focus', () => void directory(), { once: true });
want.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(look, 180); });
find.addEventListener('submit', event => { event.preventDefault(); clearTimeout(wait); void look(); });
for (const idea of document.querySelectorAll('[data-find-idea]')) idea.addEventListener('click', () => { want.value = idea.textContent; want.focus(); void look(); });
get('[data-find-ask]').addEventListener('click', async event => {
  const button = event.currentTarget, mine = ++asked;
  button.disabled = true;
  told.textContent = 'Pilot is going through the directory…';
  try {
    const { ai, picks } = await api('/api/helper', { auth: true, body: { task: 'tools', note: want.value.trim() } });
    if (mine !== asked) return;
    showPicks(picks);
    told.textContent = ai ? 'Chosen by AI. Check that each one fits before you pay for it.' : picks.length ? 'The closest matches in our directory.' : 'Nothing in the directory fits that yet.';
  } catch (error) { if (mine === asked) told.replaceChildren(error.status === 401 ? signIn() : error.message); }
  finally { button.disabled = false; }
});

/* ---------- The two makers ---------- */
// "yourproduct.com" is enough; the https:// is added here.
function publicUrl(value) {
  const text = value.trim();
  if (!text) return null;
  const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : 'https://' + text);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || !url.hostname.includes('.')) throw Error('Enter a public web address.');
  return url;
}

function output(name, value, waiting, label) {
  const box = get(`[data-output=${name}]`);
  if (!value) { box.replaceChildren(el('p', { class: 'wall-note' }, waiting)); return; }
  const field = box.querySelector('textarea') || el('textarea', { 'aria-label': name === 'page' ? 'Open Graph tags' : 'Your link', rows: name === 'page' ? 5 : 2, readonly: true, spellcheck: 'false' });
  field.value = value;
  if (field.isConnected) return;
  const button = el('button', { class: 'wall-btn wall-primary', type: 'button', onclick: () => copyField(field, button, label) }, label);
  box.replaceChildren(field, button);
}

let active = null;
const paint = {
  page({ url, title, description, image }, form) {
    const link = publicUrl(url), picture = publicUrl(image);
    for (const [name, value, best] of [['title', title, 60], ['description', description, 155]]) {
      form.querySelector(`[data-count=${name}]`).textContent = value.length > best ? `${value.length - best} over, the end may be cut` : value ? `${best - value.length} left` : '';
      const room = form.querySelector(`[data-room=${name}]`);
      room.style.setProperty('--used', Math.min(1, value.length / best));
      room.classList.toggle('is-over', value.length > best);
    }
    const where = link ? domain(link.href) : 'yourproduct.com';
    form.querySelector('.kit-where').textContent = link ? where + (link.pathname === '/' ? '' : link.pathname.replaceAll('/', ' › ')) : where;
    const [frame, site, heading, text] = get('[data-preview-share]').children;
    const source = active?.preview && active.source.image === picture?.href ? active.preview : picture?.href;
    if (frame.dataset.src !== (source || '')) {
      frame.dataset.src = source || '';
      frame.replaceChildren(...(picture ? [el('img', { src: source, alt: '', onerror: event => event.target.replaceWith('Image unavailable') })] : []));
    }
    site.textContent = where;
    heading.textContent = title || 'Your title';
    text.textContent = description || 'Your description';
    const tags = Object.entries({ type: 'website', title, description, url: link?.href, image: picture?.href }).filter(([, value]) => value);
    output('page', link && title && description ? tags.map(([key, value]) => `<meta property="og:${key}" content="${attribute(value)}">`).join('\n') : '', 'Your tags appear here once there’s a page, a title and a description.', 'Copy the tags');
  },
  utm(values, form) {
    const link = publicUrl(values.url);
    if (link) for (const key of ['source', 'medium', 'campaign', 'content', 'term']) if (values[key]) link.searchParams.set('utm_' + key, values[key]);
    const batch = get('[data-campaigns]');
    batch.replaceChildren();
    if (link && values.campaign) {
      batch.append(el('h3',{},'Links for every channel'));
      for (const option of form.querySelectorAll('option[data-source]')) {
        const address = new URL(link.href);
        address.searchParams.set('utm_source',option.dataset.source);
        address.searchParams.set('utm_medium',option.dataset.medium);
        const field = el('input',{readonly:true,value:address.href,'aria-label':option.textContent+' link'});
        const copy = el('button',{type:'button',class:'wall-text-btn',onclick:()=>copyField(field,copy,'Copy')},'Copy');
        batch.append(el('div',{},el('b',{},option.textContent),field,copy));
      }
    }
    output('utm', link && values.source && values.medium && values.campaign ? link.href : '',
      !link ? 'Your link appears here as you type.' : 'Add a source, a medium and what it’s for.', 'Copy the link');
  },
};

const updates = {};
for (const form of document.querySelectorAll('[data-tool]')) {
  const notice = form.querySelector('[data-tool-message]');
  const update = updates[form.dataset.tool] = () => {
    notice.textContent = '';
    const values = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, value.replace(/\s+/g, ' ').trim()]));
    try { paint[form.dataset.tool](values, form); }
    catch { if (form.dataset.tool === 'utm') get('[data-campaigns]').replaceChildren(); get(`[data-output=${form.dataset.tool}]`).replaceChildren(); notice.textContent = 'Check the web address.'; }
  };
  keepDraft(form, 'digivated:tool:' + form.dataset.tool).restore();
  form.addEventListener('input', update);
  form.addEventListener('submit', event => event.preventDefault());
  update();
}

const page = get('[data-tool=page]');
const fits = [...page.querySelectorAll('textarea')].map(grow);
const utm = get('[data-tool=utm]'), { place, source, medium } = utm.elements;
place.addEventListener('change', () => {
  const picked = place.selectedOptions[0].dataset;
  source.value = picked.source || '';
  medium.value = picked.medium || '';
  if (!picked.source) { utm.querySelector('details').open = true; source.focus(); }
  updates.utm();
});

const catalog = get('[data-catalog]');
const studio = get('[data-studio]');
const cards = [...catalog.querySelectorAll('[data-group]')];
const panels = [...studio.querySelectorAll('[data-workspace]')];
const filters = [...catalog.querySelectorAll('.bench-filter button')];
for (const filter of filters) filter.onclick = () => {
  filters.forEach(button => button.setAttribute('aria-pressed', String(button === filter)));
  cards.forEach(card => { card.hidden = filter !== filters[0] && card.dataset.group !== filter.textContent; });
};

const estimate = get('[data-estimate]');
const goal = get('[data-rank-goal]');
let standings;
function calculateRank() {
  if (!standings) return;
  const target = Number(goal.value);
  const current = standings[target - 1];
  const points = current ? Number(current.total_points) + 1 : 0;
  const extra = points > 10 ? Math.max(10, points - 10) : 0;
  const total = (1 + extra / 10).toFixed(2);
  estimate.replaceChildren(el('strong', {}, '$' + total),
    el('p', {}, current ? current.name + ' holds #' + target + ' with ' + (points - 1) + ' points. A new listing needs ' + points + ' to pass.' : 'There are fewer products than your target rank.'),
    el('p', {}, '$1 instant launch with 10 points' + (extra ? ' plus ' + extra + ' points purchased separately.' : '.') + ' Rankings can change.'));
  const table = get('[data-price-table]');
  table.replaceChildren(...[1,3,5,10,20,50].filter(n=>standings[n-1]).map(n=>{
    const floor = Number(standings[n-1].total_points)+1;
    const cost = floor <= 10 ? 1 : Math.max(20,floor)/10;
    return el('button',{type:'button','aria-pressed':String(target===n),onclick:()=>{goal.value=String(n);calculateRank();}},el('span',{},'#'+n),el('span',{},floor+' pts'),el('b',{},'$'+cost.toFixed(2)));
  }));
  if (extra <= 10000) estimate.append(el('a', { href: '/submit?launch=instant' + (active?.url ? '&url='+encodeURIComponent(active.url) : '') + (extra ? '&boost=' + extra : '') }, 'Open launch form ↗'));
}
async function fetchRanks() {
  const button = get('[data-update-ranks]');
  if (button.disabled) return;
  button.disabled = true;
  standings = null;
  get('[data-price-table]').replaceChildren();
  estimate.textContent = 'Checking The Floor…';
  try {
    const response = await fetch('/api/wall?mode=all', { cache:'no-store', signal:AbortSignal.timeout(10000) });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (!Array.isArray(data.listings)) throw Error();
    standings = data.listings;
    calculateRank();
  } catch { estimate.textContent = 'Standings unavailable. Try refreshing.'; }
  finally { button.disabled = false; }
}
goal.onchange = calculateRank;
get('[data-update-ranks]').onclick = fetchRanks;

function clock() {
  const now = Date.now();
  const reset = (Math.floor(now / 86400000) + 1) * 86400000;
  const seconds = Math.ceil((reset - now) / 1000);
  get('[data-clock-time]').textContent = [Math.floor(seconds/3600), Math.floor(seconds/60)%60, seconds%60].map(n => String(n).padStart(2,'0')).join(':');
  if (get('[data-calendar]').dataset.reset !== String(reset)) {
    const calendar = get('[data-calendar]');
    calendar.dataset.reset = String(reset);
    const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g,'').replace('.000','');
    const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Digivated//Reset//EN','BEGIN:VEVENT','UID:'+reset+'@digivated.com','DTSTAMP:'+stamp(now),'DTSTART:'+stamp(reset),'DTEND:'+stamp(reset+900000),'SUMMARY:Digivated daily reset','URL:https://digivated.com/','END:VEVENT','END:VCALENDAR',''];
    calendar.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(lines.join('\r\n'));
    get('[data-timezones]').replaceChildren(...['America/Los_Angeles','America/New_York','Europe/London','Asia/Kolkata','Asia/Tokyo'].map(zone=>el('div',{},zone.split('/')[1].replaceAll('_',' '),el('b',{},new Date(reset).toLocaleString('en-US',{weekday:'short',hour:'numeric',minute:'2-digit',timeZone:zone})))));
  }
  get('[data-clock-local]').textContent = 'Next reset at midnight UTC, ' + new Date(reset).toLocaleString(undefined,{dateStyle:'full',timeStyle:'short'}) + ' in ' + Intl.DateTimeFormat().resolvedOptions().timeZone + '.';
}
const checks = [...document.querySelectorAll('.bench-check input')];
let saveKey = 'digivated:launch-checks:v1';
function checkProgress() {
  const states = checks.map(input => input.checked);
  const done = states.filter(Boolean).length;
  get('[data-check-count]').textContent = done + ' of ' + checks.length + ' complete';
  get('.bench-work progress').value = done;
  try { localStorage.setItem(saveKey, JSON.stringify(states)); }
  catch { get('[data-check-count]').textContent += ' (session only)'; }
}
function loadChecklist(url) {
  saveKey = 'digivated:launch-checks:v1' + (url ? ':' + new URL(url).hostname : '');
  checks.forEach(input=>{input.checked=false;});
  try {
  const saved = JSON.parse(localStorage.getItem(saveKey) || '[]');
  checks.forEach((input,i) => { input.checked = saved[i] === true; });
} catch { /* Start empty. */ }
  checkProgress();
}
loadChecklist();
checks.forEach(input => { input.onchange = checkProgress; });
get('[data-check-reset]').onclick = () => { checks.forEach(input => { input.checked = false; }); checkProgress(); };
checkProgress();

const money = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
function revenue(form) {
  const box = get('[data-money]');
  if (!form.checkValidity()) { box.textContent = 'Enter a positive price, a whole customer count and a goal.'; return; }
  const { price, customers, goal, churn, added } = Object.fromEntries(new FormData(form));
  const cents = Math.round(Number(price)*100);
  const monthly = cents * Number(customers);
  const remaining = Math.max(0,Math.ceil(Math.round(Number(goal)*100)/cents)-Number(customers));
  let projected = Number(customers);
  const chart = el('div',{class:'rev-chart'});
  const series = Array.from({length:12},()=>{
    projected = projected * (1 - Number(churn)/100) + Number(added);
    return projected * cents / 100;
  });
  const peak = Math.max(...series,1);
  series.forEach((value,i)=>chart.append(el('i',{style:'height:'+100*value/peak+'%',title:'Month '+(i+1)+' · '+money.format(value)})));
  box.replaceChildren(el('strong',{},money.format(monthly/100)),el('p',{},'Monthly recurring revenue'),el('p',{},money.format(monthly*12/100) + ' annualized'),el('b',{},remaining ? remaining.toLocaleString() + ' more customers to reach your goal' : 'Goal reached'),chart,el('p',{},'Estimated monthly revenue after 12 months: '+money.format(series[11])+'. Assumes churn before new signups, constant pricing and no fees.'));
}

function compose(form) {
  const box = form.querySelector('[data-copy-results]');
  const values = Object.fromEntries([...new FormData(form)].map(([key,value]) => [key,value.trim()]));
  const { product, audience, benefit, link, limit } = values;
  if (!product || (!benefit && !(active?.fields.product === product && active.fields.description))) { box.textContent = 'Add a product name and benefit to see drafts.'; return; }
  let url = '';
  try { if (link) url = publicUrl(link).href; }
  catch { box.textContent = 'Check your launch link.'; return; }
  const imported = active?.fields.product === product ? active.fields : null;
  const summary = imported?.description?.trim() || '';
  const shortTitle = imported?.title?.split(/\s+[|·–—-]\s+/).find(part=>part.length>6 && !part.toLowerCase().includes(product.toLowerCase()));
  const action = benefit.replace(/[.!?]+$/, '');
  const sentence = action.charAt(0).toUpperCase() + action.slice(1);
  const who = audience ? ' for ' + audience : '';
  const oneLine = audience ? product + ' helps ' + audience + ' ' + action : product + ' — ' + sentence;
  const lead = benefit ? oneLine + '.' : summary;
  const variants = benefit ? [oneLine, sentence + ' with ' + product, sentence + who, sentence] : [];
  if (audience) variants.push(product + who);
  if (shortTitle) variants.push(shortTitle);
  if (summary) variants.push(summary.split(/[.!?]\s/)[0]);
  const drafts = limit ? variants
    : [lead + '\n' + url,
      'Meet ' + product + '.\n\n' + (summary || lead) + '\n\nWhat would you want to try first?\n' + url,
      'I’m looking for feedback on ' + product + '.\n\n' + lead + '\n\nIs it clear what the product does when you open the page?\n' + url];
  const usable = [...new Set(drafts)].filter(line => !limit || [...line].length <= Number(limit));
  box.replaceChildren(...usable.map((line,i) => {
    const field = el('textarea', { rows:limit ? 2 : 5, 'aria-label':'Draft ' + (i+1) });
    field.value = line.trim();
    const length = el('small');
    field.oninput = () => { length.textContent = [...field.value].length + (limit ? ' / ' + limit : '') + ' characters'; };
    field.oninput();
    const button = el('button',{ type:'button',class:'wall-text-btn',onclick:()=>copyField(field,button,'Copy') },'Copy');
    return el('div',{class:'bench-copy'},el('b',{},limit ? 'Option '+(i+1) : ['Short post','Announcement','Feedback request'][i]),field,length,button);
  }));
  if (!usable.length) box.textContent = 'Shorten your benefit or raise the character limit.';
}
for (const form of document.querySelectorAll('form.bench-work')) {
  form.onsubmit = event => event.preventDefault();
  const update = form.dataset.workspace === 'revenue' ? revenue : compose;
  form.oninput = () => update(form);
  update(form);
}

const importer = get('.launch-import');
const scan = get('[data-scan]');
const entry = scan.elements.site;
const brief = get('[data-brief]');
const statusLine = get('[data-scan-status]');
const disclosure = get('[data-profile]');
const productKey = 'digivated:tool-brief:1';
const profileFields = [...brief.querySelectorAll('input')];
let pendingScan;

let candidate = null;

function website(value) {
  const address = publicUrl(value);
  if (!address) throw Error('Enter your public website.');
  address.protocol = 'https:';
  address.hash = '';
  address.search = '';
  return address.href;
}

function renderReport(data) {
  const report = get('[data-report]');
  report.replaceChildren();
  const badge = get('[data-pass]');
  if (!data?.scanned) {
    report.append(el('p',{},'Scan your public website to check the HTML that search engines and social previews receive.'));
    badge.textContent = 'Review site ↗';
    return;
  }
  const checks = [
    ['Page title',data.title,'Add a unique title naming your product and its benefit.'],
    ['Description',data.description,'Write a concise summary of what the product does and who it helps.'],
    ['Main heading',data.heading,'Put your primary promise in a visible H1.'],
    ['Action link',data.cta,'Check for a clear first step. We look for common English button labels in the HTML.'],
    ['Canonical URL',data.canonical,'Declare the preferred HTTPS URL for this page.'],
    ['Social title',data.ogTitle,'Add og:title so shared links have a clear headline.'],
    ['Social description',data.ogDescription,'Add og:description with the main benefit.'],
    ['Social image',data.ogImage,'Set og:image to a public HTTPS image.'],
    ['X card',data.card,'Set twitter:card to summary or summary_large_image.'],
    ['Image preview',data.previewAvailable ? 'Fetched a public image' : '', 'Check that the image loads publicly. This preview accepts PNG, WebP, GIF or JPEG up to 1 MB.'],
  ];
  const score = checks.filter(([,v])=>v).length;
  badge.textContent = score + '/10 checks found ↗';
  const summary = el('div',{class:'scan-score'},el('strong',{},score + '/10'),el('div',{},el('b',{},domain(data.url)),el('p',{},'Signals found in the initial HTML. JavaScript-rendered content may be missing.')));
  report.append(summary);
  const handoff = el('a',{href:'#page-preview'},'Edit sharing tags ↗');
  for (const [name,value,tip] of checks.sort((a,b)=>Number(Boolean(a[1]))-Number(Boolean(b[1])))) {
    report.append(el('details',{},el('summary',{},el('span',{},name),el('b',{class:value?'found':''},value?'Found':'Check')),el('p',{},value || tip)));
  }
  report.append(handoff);
}

function showBrief(data) {
  for (const input of profileFields) input.value = (data?.[input.name] || '').slice(0,input.maxLength);
  disclosure.querySelector('summary').textContent = data ? 'Review product details' : 'Enter details manually';
}

function applyProfile(data, restoring = false) {
  active = data;
  importer.classList.toggle('has-brief', Boolean(active));
  candidate = null;
  entry.value = data?.url || '';
  showBrief(data?.fields);
  disclosure.open = false;
  get('[data-scan-actions]').hidden = !data;
  const copy = data?.fields || {};
  for (const form of document.querySelectorAll('[data-workspace=tagline],[data-workspace=post]')) {
    for (const key of ['product','audience','benefit']) form.elements[key].value = copy[key] || '';
    if (form.elements.link) form.elements.link.value = data?.url || '';
    compose(form);
  }
  for (const form of restoring ? [] : [page,utm]) {
    form.elements.url.value = data?.url || '';
    if (form === page) {
      for (const key of ['title','description','image']) form.elements[key].value = copy[key] || '';
    } else form.elements.campaign.value = (copy.product || 'launch').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'launch';
    form.dispatchEvent(new Event('input',{bubbles:true}));
  }
  renderReport(data?.source);
  if (standings) calculateRank();
  loadChecklist(data?.url);
  statusLine.textContent = data ? (copy.product || domain(data.url)) + ' · ' + (restoring ? 'Restored in this tab' : 'Ready in your tools') : 'Use a public website or enter details manually.';
  try {
    if (data) sessionStorage.setItem(productKey,JSON.stringify({...data,preview:''}));
    else sessionStorage.removeItem(productKey);
  } catch { statusLine.textContent += ' · Storage unavailable'; }
}

function cancelScan() {
  pendingScan?.abort();
  pendingScan = null;
  scan.querySelector('button').disabled = false;
  scan.querySelector('button').textContent = 'Fill it in';
  importer.classList.toggle('has-brief', Boolean(active && entry.value.trim() === active.url));
  if (candidate) { showBrief(active?.fields); renderReport(active?.source); }
  candidate = null;
}
entry.addEventListener('input',()=>{
  cancelScan();
  if (active) {
    const same = entry.value.trim() === active.url;
    showBrief(same ? active.fields : null);
    renderReport(same ? active.source : null);
  }
  statusLine.textContent = 'Scan to preview these details before applying.';
});
scan.onsubmit = async event => {
  event.preventDefault();
  cancelScan();
  let url;
  try { url = website(entry.value); }
  catch { statusLine.textContent = 'Enter a public domain like digivated.com.'; return; }
  const controller = new AbortController();
  pendingScan = controller;
  const timeout = setTimeout(()=>controller.abort(),34000);
  const button = scan.querySelector('button');
  button.disabled = true;
  button.textContent = 'Reading…';
  statusLine.textContent = 'Reading the page title, main heading and sharing tags…';
  try {
    const response = await fetch('/api/helper',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({task:'inspect-site',url}),signal:controller.signal});
    const data = await response.json();
    if (pendingScan !== controller) return;
    if (!response.ok || !data.url) throw Error(data.error || 'Could not read the site.');
    const {preview,...source} = data;
    candidate = {url:data.url,source:{...source,scanned:true,previewAvailable:Boolean(preview)},preview};
    const existing = active || profileFields.some(field=>field.value) ||
      [...document.querySelectorAll('[data-workspace=post] input,[data-workspace=tagline] input,[data-tool=page] input,[data-tool=page] textarea,#utm-url')].some(field=>field.value);
    const fields = {...data,title:data.title || data.ogTitle,description:data.description || data.ogDescription};
    showBrief(fields);
    renderReport(candidate.source);
    disclosure.open = true;
    statusLine.textContent = 'Review these suggestions. Applying replaces the product fields and generated drafts.';
    entry.value = data.url;
    if (!existing) {
      const values = Object.fromEntries(new FormData(brief));
      applyProfile({...candidate,fields:values});
      statusLine.textContent = values.product + ' · Autofilled. Review your details before sharing.';
    }
    if (location.hash === '#audit') {
      disclosure.open = Boolean(existing);
      if (!existing) get('[data-report]').scrollIntoView({block:'start'});
    }
  } catch (error) {
    if (pendingScan !== controller) return;
    statusLine.textContent = controller.signal.aborted ? 'Reading took too long. Try the final page URL.' : error.message;
    disclosure.open = true;
  } finally {
    clearTimeout(timeout);
    if (pendingScan === controller) {
      pendingScan = null;
      button.disabled = false;
      button.textContent = 'Fill it in';
    }
  }
};
brief.onsubmit = event => {
  event.preventDefault();
  if (pendingScan) return;
  const fields = Object.fromEntries(new FormData(brief));
  let url;
  try {
    url = website(entry.value);
    if (fields.image) fields.image = publicUrl(fields.image).href;
  } catch { statusLine.textContent = 'Check your website and image addresses.'; return; }
  const origin = candidate || (active?.url === url ? active : null);
  applyProfile({...origin,url,fields});
};
get('[data-export-kit]').onclick = () => {
  const lines = [active.fields.product,active.url,'',active.fields.description,'','TAGLINES'];
  for (const field of document.querySelectorAll('[data-workspace=tagline] textarea')) lines.push(field.value);
  lines.push('','LAUNCH POSTS');
  for (const field of document.querySelectorAll('[data-workspace=post] textarea')) lines.push('',field.value);
  lines.push('','CAMPAIGN LINKS');
  for (const field of document.querySelectorAll('[data-campaigns] input')) lines.push(field.value);
  lines.push('','SOCIAL TAGS',get('[data-output=page] textarea')?.value || '','CHECKLIST');
  for (const check of checks) lines.push((check.checked ? '[x] ' : '[ ] ') + check.parentElement.textContent);
  const href = URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}));
  const anchor = el('a',{href,download:'launch-kit.txt'});
  anchor.click();
  setTimeout(()=>URL.revokeObjectURL(href),30000);
};
get('[data-forget]').onclick = () => { cancelScan(); applyProfile(null); };
get('[data-tool-read]').onclick = () => {
  disclosure.open = true;
  if (page.elements.url.value) entry.value = page.elements.url.value;
  if (entry.value) scan.requestSubmit();
  entry.focus();
};
try {
  const saved = JSON.parse(sessionStorage.getItem(productKey));
  if (saved?.fields && saved.url) applyProfile(saved,page.elements.url.value === saved.url && utm.elements.url.value === saved.url);
} catch { /* Optional tab storage. */ }
if (!active) renderReport(null);

function positionImport(id) {
  const host = get(id ? '[data-import-tool]' : '[data-import-home]');
  host.append(importer);
  importer.hidden = Boolean(id && !['audit','page-preview','tagline','post','utm','rank','checklist'].includes(id));
  const next = {audit:'page-preview',rank:'checklist',tagline:'post',post:'utm',utm:'checklist',clock:'rank',checklist:'audit','page-preview':'post',revenue:'rank',finder:'checklist'};
  const card = cards.find(item=>item.hash==='#'+next[id]);
  get('[data-related]').replaceChildren(...(card ? [el('a',{href:card.hash},'Next · '+card.querySelector('h2').textContent+' ↗')] : []));
}

let timer;
function openTool() {
  const id = location.hash.slice(1);
  const panel = panels.find(item => item.dataset.workspace === id);
  clearInterval(timer);
  positionImport(panel ? id : "");
  catalog.hidden = Boolean(panel);
  studio.hidden = !panel;
  panels.forEach(item => { item.hidden = item !== panel; });
  if (panel) {
    const card = cards.find(item => item.hash === location.hash);
    const heading = get('[data-studio-title]');
    heading.textContent = card?.querySelector('h2').textContent || 'Tool directory';
    get('[data-studio-description]').textContent = card?.querySelector('p').textContent || '';
    heading.focus({preventScroll:true});
    if (id === 'rank') void fetchRanks();
    if (id === 'clock') { clock(); timer = setInterval(clock,1000); }
    if (id === 'page-preview') fits.forEach(fit => fit());
  }
  if (id || document.readyState === 'complete') window.scrollTo({top:0,behavior:'instant'});
}
window.addEventListener('hashchange',openTool);
openTool();