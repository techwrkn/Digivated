import { api, copyField, el, icon } from './v2-common.js';

const DRAFT = 'digivated:listing-draft';
const CATEGORY = { ai: 'AI', 'developer-tools': 'Developer tools', productivity: 'Productivity', design: 'Design', marketing: 'Marketing', business: 'Business', other: 'Other' };

/** Reads a site and drafts one task. Needs an account; see server/helper.mjs. */
export const askD = (task, url) => api('/api/helper', { auth: true, body: { task, url } });

/** A draft made in the panel waits here until its form ('listing' or 'profile') picks it up. */
export function takeDraft(task = 'listing') {
  try {
    const draft = JSON.parse(sessionStorage.getItem(DRAFT));
    if (draft?.task !== task) return null;
    sessionStorage.removeItem(DRAFT);
    return draft;
  } catch { return null; }
}
function handOver(task, draft, page) {
  try { sessionStorage.setItem(DRAFT, JSON.stringify({ ...draft, task })); } catch { /* The form still opens. */ }
  location.assign(page);
}

const panel = document.querySelector('[data-helper]');
const form = panel?.querySelector('[data-helper-form]');
const note = panel?.querySelector('[data-helper-note]');
const result = panel?.querySelector('[data-helper-result]');

function draftBox(label, text, rows) {
  const field = el('textarea', { 'aria-label': label, rows });
  field.value = text;
  const copy = el('button', { class: 'wall-btn', type: 'button', onclick: () => copyField(field, copy, 'Copy') }, 'Copy');
  return el('section', { class: 'wall-helper-draft' }, el('header', {}, el('h3', {}, label), copy), field);
}

const show = {
  listing(draft) {
    const use = el('button', { class: 'wall-btn wall-primary', type: 'button', onclick: () => handOver('listing', draft, '/submit?url=' + encodeURIComponent(draft.url)) }, 'Put this in the launch form');
    return [
      el('div', { class: 'wall-helper-card' }, logo(draft),
        el('div', {}, el('b', {}, draft.name), el('p', {}, draft.tagline), el('small', {}, CATEGORY[draft.category]))),
      draft.description && draft.description !== draft.tagline ? el('p', { class: 'wall-helper-text' }, draft.description) : null, use,
    ];
  },
  profile: draft => [
    el('div', { class: 'wall-helper-card' }, logo({ ...draft, name: draft.name || draft.headline }),
      el('div', {}, el('b', {}, draft.name || 'Your name'), el('p', {}, draft.headline))),
    draft.bio ? el('p', { class: 'wall-helper-text' }, draft.bio) : null,
    el('button', { class: 'wall-btn wall-primary', type: 'button', onclick: () => handOver('profile', draft, '/dashboard?tab=profile') }, 'Put this in my profile'),
  ],
  posts: draft => draft.posts.map(post => draftBox(post.place, post.text, 6)),
  title: draft => draft.options.length
    ? draft.options.map((option, index) => draftBox('Option ' + (index + 1), option.title + '\n\n' + option.description, 5))
    : [el('dl', { class: 'wall-helper-check' }, ...[['Title', draft.current.title, 30, 60], ['Description', draft.current.description, 110, 160]].map(([label, text, low, high]) =>
      el('div', {}, el('dt', {}, label), el('dd', {}, text || 'Missing', el('small', {}, !text ? 'Add one: search results show it.'
        : text.length < low ? text.length + ' characters. There is room to say more, up to ' + high + '.'
          : text.length > high ? text.length + ' characters. Search results cut it near ' + high + '.' : text.length + ' characters. Good length.')))))],
};

function logo(draft) {
  const frame = icon(draft.name);
  if (/^data:image\/(png|jpeg|webp|gif|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,/.test(draft.logo || '')) frame.replaceChildren(el('img', { src: draft.logo, alt: '' }));
  return frame;
}

if (panel) {
  for (const button of document.querySelectorAll('[data-helper-open]')) button.addEventListener('click', () => {
    document.getElementById('wall-mobile-menu')?.hidePopover?.();
    if (button.dataset.helperOpen) form.elements.task.value = button.dataset.helperOpen;
    panel.showModal();
    form.elements.url.focus();
  });
  panel.addEventListener('click', event => { if (event.target === panel) panel.close(); });
  form.addEventListener('change', event => { if (event.target.name === 'task') { result.hidden = true; note.textContent = ''; } });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const url = form.elements.url.value.trim();
    if (!url) { note.textContent = 'Paste your website first.'; form.elements.url.focus(); return; }
    const button = form.querySelector('[data-helper-go]');
    button.disabled = true;
    result.hidden = true;
    panel.classList.add('is-reading');
    note.textContent = 'Reading your site…';
    try {
      const draft = await askD(form.elements.task.value, url);
      result.replaceChildren(...show[form.elements.task.value](draft).filter(Boolean));
      result.hidden = false;
      note.textContent = draft.ai ? 'Written by AI from your page. Check it before you use it.' : 'Taken from your page. Edit anything that’s off.';
    } catch (error) {
      note.textContent = error.status === 401 ? 'Sign in first, so D knows whose drafts these are.' : error.message;
      if (error.status === 401) note.append(' ', el('a', { href: '/login?next=' + encodeURIComponent(location.pathname) }, 'Sign in'));
    } finally {
      button.disabled = false;
      panel.classList.remove('is-reading');
    }
  });
}
