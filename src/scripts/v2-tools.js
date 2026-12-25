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
    catch { notice.textContent = 'That doesn’t look like a web address yet.'; }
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
