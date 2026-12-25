import { copyField, domain, el } from './v2-common.js';
import { askD } from './helper.js';
import { keepDraft } from './keep-draft.js';

const attribute = value => String(value).replace(/[&"<>]/g, char => ({
  '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;',
})[char]);

// "yourproduct.com" is enough; the https:// is added here.
function publicUrl(value) {
  const text = value.trim();
  if (!text) return null;
  const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : 'https://' + text);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || !url.hostname.includes('.')) throw Error('Enter a public web address.');
  return url;
}

function output(name, value, waiting) {
  const box = document.querySelector(`[data-output=${name}]`);
  if (!value) { box.replaceChildren(el('p', { class: 'wall-note' }, waiting)); return; }
  const field = el('textarea', { 'aria-label': 'Result', rows: name === 'page' ? 6 : 3, readonly: true });
  field.value = value;
  const button = el('button', { class: 'wall-btn', type: 'button', onclick: () => copyField(field, button, 'Copy') }, 'Copy');
  box.replaceChildren(field, button);
}

const paint = {
  page({ url, title, description, image }, form) {
    const link = publicUrl(url), picture = publicUrl(image);
    for (const [name, value, best] of [['title', title, 60], ['description', description, 155]]) {
      form.querySelector(`[data-count=${name}]`).textContent = value ? value.length + ' of ' + best : '';
    }
    const where = link ? domain(link.href) : 'yourproduct.com';
    const search = document.querySelector('[data-preview-search]').children;
    search[0].textContent = link ? where + (link.pathname === '/' ? '' : link.pathname.replaceAll('/', ' › ')) : where;
    search[1].textContent = title || 'Your page title';
    search[2].textContent = description || 'Your description appears here, cut at about 155 characters.';
    const [frame, site, heading, text] = document.querySelector('[data-preview-share]').children;
    frame.replaceChildren(...(picture ? [el('img', { src: picture.href, alt: '', onerror: event => event.target.remove() })] : []));
    site.textContent = where;
    heading.textContent = title || 'Your page title';
    text.textContent = description || 'Your description appears here.';
    const tags = Object.entries({ type: 'website', title, description, url: link?.href, image: picture?.href }).filter(([, value]) => value);
    output('page', link && title && description ? tags.map(([key, value]) => `<meta property="og:${key}" content="${attribute(value)}">`).join('\n') : '', 'Add a URL, title and description to get the tags.');
  },
  utm(values) {
    const link = publicUrl(values.url);
    if (link) for (const key of ['source', 'medium', 'campaign', 'content', 'term']) if (values[key]) link.searchParams.set('utm_' + key, values[key]);
    output('utm', link && values.source && values.medium && values.campaign ? link.href : '', 'Add a link, source, medium and campaign.');
  },
};

for (const form of document.querySelectorAll('[data-tool]')) {
  const notice = form.querySelector('[data-tool-message]');
  const update = () => {
    notice.textContent = '';
    const values = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, value.trim()]));
    try { paint[form.dataset.tool](values, form); }
    catch { notice.textContent = 'That doesn’t look like a web address yet.'; }
  };
  keepDraft(form, 'digivated:tool:' + form.dataset.tool).restore();
  form.addEventListener('input', update);
  form.addEventListener('submit', event => event.preventDefault());
  update();
}

const page = document.querySelector('[data-tool=page]');
page.querySelector('[data-tool-read]').addEventListener('click', async event => {
  const button = event.currentTarget, notice = page.querySelector('[data-tool-message]');
  if (!page.elements.url.value.trim()) { notice.textContent = 'Add your page URL first.'; page.elements.url.focus(); return; }
  button.disabled = true;
  notice.textContent = 'Reading your page…';
  try {
    const draft = await askD('listing', page.elements.url.value.trim());
    page.elements.title.value = [draft.name, draft.tagline].filter(Boolean).join(': ').slice(0, 160);
    page.elements.description.value = (draft.description || draft.tagline || '').slice(0, 400);
    page.elements.title.dispatchEvent(new Event('input', { bubbles: true }));
    notice.textContent = draft.ai ? 'Written by AI from your page. Edit it as you like.' : 'Taken from your page. Edit it as you like.';
  } catch (error) { notice.textContent = error.message; }
  finally { button.disabled = false; }
});

const utm = document.querySelector('[data-tool=utm]');
for (const button of utm.querySelectorAll('[data-source]')) button.addEventListener('click', () => {
  utm.elements.source.value = button.dataset.source;
  utm.elements.medium.value = button.dataset.medium;
  if (!utm.elements.campaign.value) utm.elements.campaign.value = 'launch';
  utm.elements.source.dispatchEvent(new Event('input', { bubbles: true }));
});
