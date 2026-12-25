import { api, copyField, domain, el } from './v2-common.js';
import { askD } from './helper.js';
import { grow } from './talk.js';
import { keepDraft } from './keep-draft.js';
import { matchTools } from '../lib/tool-match.mjs';

const get = selector => document.querySelector(selector);
const attribute = value => String(value).replace(/[&"<>]/g, char => ({
  '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;',
})[char]);
const signIn = () => el('a', { href: '/login?next=%2Ftools' }, 'Sign in and D can do this for you.');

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
  if (!picks.length) told.textContent = 'No obvious match yet. Add a word, or let D look.';
}
let wait;
want.addEventListener('focus', () => void directory(), { once: true });
want.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(look, 180); });
find.addEventListener('submit', event => { event.preventDefault(); clearTimeout(wait); void look(); });
for (const idea of document.querySelectorAll('[data-find-idea]')) idea.addEventListener('click', () => { want.value = idea.textContent; want.focus(); void look(); });
get('[data-find-ask]').addEventListener('click', async event => {
  const button = event.currentTarget, mine = ++asked;
  button.disabled = true;
  told.textContent = 'D is going through the directory…';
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
    if (frame.dataset.src !== (picture?.href || '')) {
      frame.dataset.src = picture?.href || '';
      frame.replaceChildren(...(picture ? [el('img', { src: picture.href, alt: '', onerror: event => event.target.remove() })] : []));
    }
    site.textContent = where;
    heading.textContent = title || 'Your title';
    text.textContent = description || 'Your description';
    const tags = Object.entries({ type: 'website', title, description, url: link?.href, image: picture?.href }).filter(([, value]) => value);
    output('page', link && title && description ? tags.map(([key, value]) => `<meta property="og:${key}" content="${attribute(value)}">`).join('\n') : '', 'Your tags appear here once there’s a page, a title and a description.', 'Copy the tags');
  },
  utm(values) {
    const link = publicUrl(values.url);
    if (link) for (const key of ['source', 'medium', 'campaign', 'content', 'term']) if (values[key]) link.searchParams.set('utm_' + key, values[key]);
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
    catch { get(`[data-output=${form.dataset.tool}]`).replaceChildren(); notice.textContent = 'Check the web address.'; }
  };
  keepDraft(form, 'digivated:tool:' + form.dataset.tool).restore();
  form.addEventListener('input', update);
  form.addEventListener('submit', event => event.preventDefault());
  update();
}

const page = get('[data-tool=page]');
const fits = [...page.querySelectorAll('textarea')].map(grow);
page.querySelector('[data-tool-read]').addEventListener('click', async event => {
  const button = event.currentTarget, notice = page.querySelector('[data-tool-message]');
  if (!page.elements.url.value.trim()) { notice.textContent = 'Add your page first.'; page.elements.url.focus(); return; }
  button.disabled = true;
  notice.textContent = 'Reading your page…';
  try {
    const draft = await askD('listing', page.elements.url.value.trim());
    page.elements.title.value = [draft.name, draft.tagline].filter(Boolean).join(': ').slice(0, 160);
    page.elements.description.value = (draft.description || draft.tagline || '').slice(0, 400);
    page.elements.title.dispatchEvent(new Event('input', { bubbles: true }));
    fits.forEach(fit => fit());
    notice.textContent = draft.ai ? 'Written by AI from your page. Edit it as you like.' : 'Taken from your page. Edit it as you like.';
  } catch (error) { notice.replaceChildren(error.status === 401 ? signIn() : error.message); }
  finally { button.disabled = false; }
});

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
  if (extra <= 10000) estimate.append(el('a', { href: '/submit?launch=instant' + (extra ? '&boost=' + extra : '') }, 'Open launch form ↗'));
}
async function fetchRanks() {
  const button = get('[data-update-ranks]');
  if (button.disabled) return;
  button.disabled = true;
  standings = null;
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
  get('[data-clock-local]').textContent = 'Next reset at midnight UTC, ' + new Date(reset).toLocaleString(undefined,{dateStyle:'full',timeStyle:'short'}) + ' in ' + Intl.DateTimeFormat().resolvedOptions().timeZone + '.';
}
const checks = [...document.querySelectorAll('.bench-check input')];
const saveKey = 'digivated:launch-checks:v1';
function checkProgress() {
  const states = checks.map(input => input.checked);
  const done = states.filter(Boolean).length;
  get('[data-check-count]').textContent = done + ' of ' + checks.length + ' complete';
  get('.bench-work progress').value = done;
  try { localStorage.setItem(saveKey, JSON.stringify(states)); }
  catch { get('[data-check-count]').textContent += ' (session only)'; }
}
try {
  const saved = JSON.parse(localStorage.getItem(saveKey) || '[]');
  checks.forEach((input,i) => { input.checked = saved[i] === true; });
} catch { /* Start empty. */ }
checks.forEach(input => { input.onchange = checkProgress; });
get('[data-check-reset]').onclick = () => { checks.forEach(input => { input.checked = false; }); checkProgress(); };
checkProgress();

const money = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
function revenue(form) {
  const box = get('[data-money]');
  if (!form.checkValidity()) { box.textContent = 'Enter a positive price, a whole customer count and a goal.'; return; }
  const { price, customers, goal } = Object.fromEntries(new FormData(form));
  const cents = Math.round(Number(price)*100);
  const monthly = cents * Number(customers);
  const remaining = Math.max(0,Math.ceil(Math.round(Number(goal)*100)/cents)-Number(customers));
  box.replaceChildren(el('strong',{},money.format(monthly/100)),el('p',{},'Monthly recurring revenue'),el('p',{},money.format(monthly*12/100) + ' annualized'),el('b',{},remaining ? remaining.toLocaleString() + ' more customers to reach your goal' : 'Goal reached'));
}

function compose(form) {
  const box = form.querySelector('[data-copy-results]');
  const values = Object.fromEntries([...new FormData(form)].map(([key,value]) => [key,value.trim()]));
  const { product, audience, benefit, link, limit } = values;
  if (!product || !audience || !benefit) { box.textContent = 'Add your product, audience and benefit to see drafts.'; return; }
  let url = '';
  try { if (link) url = publicUrl(link).href; }
  catch { box.textContent = 'Check your launch link.'; return; }
  const action = benefit.replace(/[.!?]+$/, '');
  const sentence = action.charAt(0).toUpperCase() + action.slice(1);
  const drafts = limit ? [product + ' helps ' + audience + ' ' + action, sentence + ' with ' + product, sentence + ' for ' + audience, product + ' for ' + audience, sentence]
    : ['I built ' + product + ' to help ' + audience + ' ' + action + '.\n' + url,
      'Meet ' + product + '.\n\nI made it for ' + audience + ' who want to ' + action + '.\n\nWhat would you try first?\n' + url];
  const usable = drafts.filter(line => !limit || [...line].length <= Number(limit));
  box.replaceChildren(...usable.map((line,i) => {
    const field = el('textarea', { rows:limit ? 2 : 5, 'aria-label':'Draft ' + (i+1) });
    field.value = line.trim();
    const length = el('small');
    field.oninput = () => { length.textContent = [...field.value].length + (limit ? ' / ' + limit : '') + ' characters'; };
    field.oninput();
    const button = el('button',{ type:'button',class:'wall-text-btn',onclick:()=>copyField(field,button,'Copy') },'Copy');
    return el('div',{class:'bench-copy'},field,length,button);
  }));
  if (!usable.length) box.textContent = 'Shorten your benefit or raise the character limit.';
}
for (const form of document.querySelectorAll('form.bench-work')) {
  form.onsubmit = event => event.preventDefault();
  const update = form.dataset.workspace === 'revenue' ? revenue : compose;
  form.oninput = () => update(form);
  update(form);
}

let timer;
function openTool() {
  const id = location.hash.slice(1);
  const panel = panels.find(item => item.dataset.workspace === id);
  clearInterval(timer);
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
