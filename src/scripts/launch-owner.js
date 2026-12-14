import { accountSession } from './account-session.js';
import { prepareProjectImage, prepareScreenshot } from './submission-image.js';
import { projectCategoryGroups } from '../data/community.mjs';
import { projectPricingOptions } from '../lib/project-pricing.mjs';

// Owner tools on a project page: a short "this is yours" bar and a side panel
// that edits everything a maker can change without a review. Name and website
// stay locked after review, so an approved listing cannot be pointed elsewhere.

const SHOT_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ICON = {
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="m13.5 6.5 4 4" stroke="currentColor" stroke-width="1.8"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  close: '<path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  plus: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="currentColor" stroke-width="1.8"/>',
};
const svg = (name, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">${ICON[name]}</svg>`;
const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  for (const child of children) if (child != null) node.append(child);
  return node;
};
const field = (label, hint, control, extra) => {
  const wrap = make('div', { className: 'calm-field' });
  const id = control.id || `calm-${Math.random().toString(36).slice(2, 8)}`;
  control.id = id;
  const head = make('div', { className: 'calm-field-head' }, make('label', { htmlFor: id, textContent: label }), extra || null);
  wrap.append(head);
  if (hint) wrap.append(make('p', { className: 'calm-field-hint', textContent: hint }));
  wrap.append(control);
  return wrap;
};

export async function mountOwnerTools() {
  const id = document.querySelector('[data-like-type="project"][data-like-id]')?.dataset.likeId || '';
  if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(id)) return;
  const { state, session } = await accountSession({ optional: true });
  if (state !== 'signed-in' || !session?.access_token) return;
  const response = await fetch('/api/project-account', { headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store' });
  if (!response.ok) return;
  const data = await response.json();
  const item = data.submissions?.find(entry => entry.id === id);
  if (!item) return;
  const intro = document.querySelector('.launch-intro');
  const description = document.querySelector('[data-launch-description]');
  if (!intro || !description || document.querySelector('.launch-owner-bar')) return;

  const bar = make('div', { className: 'launch-owner-bar' });
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Your launch');
  const status = make('p', { className: 'launch-owner-status' });
  status.append(make('span', { className: 'launch-owner-dot' }), make('strong', { textContent: 'This is your launch.' }), ' Keep it fresh: update the tagline, screenshots, category or logo any time.');
  const edit = make('button', { type: 'button', className: 'launch-owner-edit' });
  edit.dataset.editLaunch = 'true';
  edit.innerHTML = svg('edit') + '<span>Edit listing</span>';
  const stats = make('a', { className: 'launch-owner-link', href: '/dashboard?tab=analytics' });
  stats.innerHTML = svg('chart') + '<span>Stats</span>';
  bar.append(status, make('div', { className: 'launch-owner-actions' }, stats, edit));
  intro.after(bar);
  const open = () => openEditor({ token: session.access_token, id, item, description, trigger: edit });
  edit.addEventListener('click', open);
  const params = new URLSearchParams(location.search);
  if (params.get('edit') === '1' || location.hash === '#edit') {
    params.delete('edit');
    const query = params.toString();
    history.replaceState(history.state, '', location.pathname + (query ? `?${query}` : '') + (location.hash === '#edit' ? '' : location.hash));
    open();
  }
}

function currentFacts() {
  const facts = {};
  for (const row of document.querySelectorAll('.launch-facts > div')) {
    const key = row.querySelector('dt')?.textContent?.trim().toLowerCase();
    const value = row.querySelector('dd')?.textContent?.trim();
    if (key && value) facts[key] = value;
  }
  return facts;
}

function openEditor({ token, id, item, description, trigger }) {
  if (document.querySelector('.calm-editor')) return;
  const listing = item.listing || {};
  const facts = currentFacts();
  const categories = projectCategoryGroups.flatMap(([, names]) => names).concat('Other');
  const startCategory = categories.includes(listing.category) ? listing.category : categories.includes(facts.category) ? facts.category : '';
  const startPricing = projectPricingOptions.includes(listing.pricing) ? listing.pricing : projectPricingOptions.includes(facts.pricing) ? facts.pricing : '';
  const initial = {
    description: (listing.description || description.textContent || '').trim(),
    category: startCategory,
    pricing: startPricing,
    socialUrl: listing.socialUrl || '',
  };
  const logoImage = document.querySelector('.launch-identity img');
  const shots = [...document.querySelectorAll('[data-shot-kind="gallery"]')].map(figure => ({
    index: Number(figure.dataset.galleryIndex),
    alt: figure.querySelector('figcaption')?.textContent?.trim() || 'Screenshot',
    src: figure.querySelector('img')?.getAttribute('src') || '',
    file: null,
  }));
  let logoFile = null;
  let galleryChanged = false;

  const dialog = make('dialog', { className: 'calm-editor' });
  dialog.setAttribute('aria-labelledby', 'calm-editor-title');
  const form = make('form', { className: 'calm-editor-panel', method: 'dialog', noValidate: true });
  const head = make('header', { className: 'calm-editor-head' });
  const titleWrap = make('div', {}, make('p', { className: 'calm-editor-kicker', textContent: item.name || 'Your launch' }), make('h2', { id: 'calm-editor-title', textContent: 'Edit listing' }));
  const close = make('button', { type: 'button', className: 'calm-icon-button' });
  close.setAttribute('aria-label', 'Close editor');
  close.innerHTML = svg('close', 18);
  head.append(titleWrap, close);

  const body = make('div', { className: 'calm-editor-body' });

  // Logo
  const logoPreview = make('span', { className: 'calm-logo-preview' });
  const setLogoPreview = src => {
    logoPreview.replaceChildren();
    if (src) logoPreview.append(make('img', { src, alt: '' }));
    else logoPreview.textContent = (item.name || '?').trim().slice(0, 2).toUpperCase();
  };
  setLogoPreview(logoImage?.getAttribute('src') || '');
  const logoInput = make('input', { type: 'file', accept: SHOT_TYPES.join(','), className: 'calm-file' });
  const logoButton = make('label', { className: 'calm-button', htmlFor: 'calm-logo-file', textContent: 'Replace logo' });
  logoInput.id = 'calm-logo-file';
  const logoRow = make('div', { className: 'calm-logo-row' }, logoPreview, make('div', { className: 'calm-logo-copy' }, make('p', { textContent: 'Square PNG, JPG or WebP. We trim empty edges for you.' }), logoButton, logoInput));
  const logoSection = make('section', { className: 'calm-field' }, make('div', { className: 'calm-field-head' }, make('span', { className: 'calm-label', textContent: 'Logo' })), logoRow);

  // Tagline
  const tagline = make('textarea', { maxLength: 600, rows: 4, value: initial.description, required: true });
  const counter = make('span', { className: 'calm-counter' });
  const updateCounter = () => {
    const length = tagline.value.trim().length;
    counter.textContent = `${length}/600`;
    counter.dataset.state = length < 20 ? 'short' : length > 560 ? 'near' : 'ok';
  };
  updateCounter();
  tagline.addEventListener('input', updateCounter);
  const taglineField = field('Tagline', 'One or two sentences on what it does and who it is for.', tagline, counter);

  // Category
  const category = make('select', {});
  category.append(make('option', { value: '', textContent: startCategory ? 'Choose a category' : `Keep current${facts.category ? ` (${facts.category})` : ''}` }));
  for (const [group, names] of projectCategoryGroups) {
    const optgroup = make('optgroup', { label: group });
    for (const name of names) optgroup.append(make('option', { value: name, textContent: name }));
    category.append(optgroup);
  }
  category.append(make('option', { value: 'Other', textContent: 'Other' }));
  category.value = startCategory;
  const categoryField = field('Category', null, category);

  // Pricing
  const pricing = make('div', { className: 'calm-chips' });
  pricing.setAttribute('role', 'radiogroup');
  pricing.setAttribute('aria-label', 'Pricing');
  let pricingValue = initial.pricing;
  const pricingButtons = projectPricingOptions.map(option => {
    const chip = make('button', { type: 'button', className: 'calm-chip', textContent: option });
    chip.setAttribute('role', 'radio');
    chip.addEventListener('click', () => { pricingValue = pricingValue === option ? '' : option; paintPricing(); });
    return chip;
  });
  const paintPricing = () => pricingButtons.forEach(chip => chip.setAttribute('aria-checked', String(chip.textContent === pricingValue)));
  paintPricing();
  pricing.append(...pricingButtons);
  const pricingField = make('div', { className: 'calm-field' }, make('div', { className: 'calm-field-head' }, make('span', { className: 'calm-label', textContent: 'Pricing' })), pricing);

  // Social
  const social = make('input', { type: 'url', inputMode: 'url', placeholder: 'https://x.com/yourname', value: initial.socialUrl, maxLength: 500 });
  const socialField = field('Social link', 'Where people can follow the build. Optional.', social);

  // Screenshots
  const shotGrid = make('div', { className: 'calm-shots' });
  const addShot = make('button', { type: 'button', className: 'calm-shot-add' });
  addShot.innerHTML = svg('plus', 20) + '<span>Add screenshot</span>';
  const paintShots = () => {
    shotGrid.replaceChildren();
    shots.forEach((shot, position) => {
      const card = make('figure', { className: 'calm-shot' });
      if (shot.src) card.append(make('img', { src: shot.src, alt: '' }));
      const alt = make('input', { type: 'text', value: shot.alt, maxLength: 240, placeholder: 'What does this show?' });
      alt.setAttribute('aria-label', `Description for screenshot ${position + 1}`);
      alt.addEventListener('input', () => { shot.alt = alt.value; galleryChanged = true; });
      const tools = make('div', { className: 'calm-shot-tools' });
      const replaceInput = make('input', { type: 'file', accept: SHOT_TYPES.join(','), className: 'calm-file' });
      replaceInput.id = `calm-shot-${position}`;
      const replace = make('label', { className: 'calm-mini', htmlFor: replaceInput.id, textContent: 'Replace' });
      replaceInput.addEventListener('change', () => {
        const file = replaceInput.files?.[0];
        if (!checkShot(file)) return;
        shot.file = file; shot.src = URL.createObjectURL(file); galleryChanged = true; paintShots();
      });
      const remove = make('button', { type: 'button', className: 'calm-mini is-danger', textContent: 'Remove' });
      remove.addEventListener('click', () => { shots.splice(position, 1); galleryChanged = true; paintShots(); });
      tools.append(replace, replaceInput, remove);
      card.append(make('figcaption', {}, alt, tools));
      shotGrid.append(card);
    });
    if (shots.length < 3) shotGrid.append(addShot);
  };
  const checkShot = file => {
    if (!file) return false;
    if (!SHOT_TYPES.includes(file.type)) { say('Use a JPG, PNG, or WebP screenshot.', 'bad'); return false; }
    if (file.size > 12 * 1024 * 1024) { say('Choose a screenshot smaller than 12 MB.', 'bad'); return false; }
    say('');
    return true;
  };
  addShot.addEventListener('click', () => {
    const picker = make('input', { type: 'file', accept: SHOT_TYPES.join(',') });
    picker.addEventListener('change', () => {
      const file = picker.files?.[0];
      if (!checkShot(file)) return;
      shots.push({ index: -1, alt: 'Screenshot', src: URL.createObjectURL(file), file });
      galleryChanged = true;
      paintShots();
    });
    picker.click();
  });
  paintShots();
  const shotsField = make('section', { className: 'calm-field' },
    make('div', { className: 'calm-field-head' }, make('span', { className: 'calm-label', textContent: 'Screenshots' }), make('span', { className: 'calm-counter', textContent: 'Up to 3' })),
    make('p', { className: 'calm-field-hint', textContent: 'Wide images work best. They show in the gallery on this page.' }),
    shotGrid);

  logoInput.addEventListener('change', () => {
    const file = logoInput.files?.[0];
    if (!file) return;
    if (!SHOT_TYPES.includes(file.type)) { say('Use a JPG, PNG, or WebP logo.', 'bad'); return; }
    logoFile = file;
    setLogoPreview(URL.createObjectURL(file));
    say('');
    refresh();
  });

  const locked = make('p', { className: 'calm-locked' });
  locked.innerHTML = svg('lock', 14);
  locked.append(make('span', { textContent: 'Name and website link are locked after review. ' }), make('a', { href: '/about#about-contact', textContent: 'Ask us to change them' }), '.');

  body.append(logoSection, taglineField, categoryField, pricingField, socialField, shotsField, locked);

  const foot = make('footer', { className: 'calm-editor-foot' });
  const note = make('p', { className: 'calm-editor-status' });
  note.setAttribute('role', 'status');
  const cancel = make('button', { type: 'button', className: 'calm-button', textContent: 'Cancel' });
  const save = make('button', { type: 'submit', className: 'calm-button is-primary', textContent: 'Save changes' });
  foot.append(note, make('div', { className: 'calm-editor-buttons' }, cancel, save));

  form.append(head, body, foot);
  dialog.append(form);
  document.body.append(dialog);

  function say(message, tone = '') { note.textContent = message; note.dataset.tone = tone; }
  const changes = () => {
    const patch = {};
    const text = tagline.value.trim();
    if (text !== initial.description) patch.description = text;
    if (category.value && category.value !== initial.category) patch.category = category.value;
    if (pricingValue !== initial.pricing) patch.pricing = pricingValue;
    if (social.value.trim() !== initial.socialUrl) patch.socialUrl = social.value.trim();
    return patch;
  };
  const dirty = () => Object.keys(changes()).length > 0 || galleryChanged || !!logoFile;
  const refresh = () => { save.disabled = !dirty(); };
  for (const control of [tagline, category, social]) control.addEventListener('input', refresh);
  pricing.addEventListener('click', refresh);
  shotGrid.addEventListener('input', refresh);
  shotGrid.addEventListener('click', () => queueMicrotask(refresh));
  shotGrid.addEventListener('change', () => queueMicrotask(refresh));
  addShot.addEventListener('click', () => setTimeout(refresh, 0));
  refresh();

  const shut = () => {
    if (dirty() && !confirm('Discard your unsaved changes?')) return;
    dialog.classList.add('is-leaving');
    setTimeout(() => { dialog.close(); dialog.remove(); trigger?.focus(); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180);
  };
  close.addEventListener('click', shut);
  cancel.addEventListener('click', shut);
  dialog.addEventListener('cancel', event => { event.preventDefault(); shut(); });
  dialog.addEventListener('click', event => { if (event.target === dialog) shut(); });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const patch = changes();
    const text = tagline.value.trim();
    if (text.length < 20 || text.length > 600) { say('Use a tagline of 20 to 600 characters.', 'bad'); tagline.focus(); return; }
    if (patch.socialUrl && !/^https?:\/\//i.test(patch.socialUrl)) { say('Use a full link for your social profile, starting with https://.', 'bad'); social.focus(); return; }
    patch.description = text;
    save.disabled = true; cancel.disabled = true;
    say('Saving…');
    try {
      if (logoFile) patch.logo = await prepareProjectImage(logoFile);
      if (galleryChanged) {
        patch.gallery = [];
        for (const shot of shots) {
          const alt = (shot.alt || '').trim() || 'Screenshot';
          if (shot.file) patch.gallery.push({ image: await prepareScreenshot(shot.file), alt });
          else if (shot.index >= 0) patch.gallery.push({ keep: shot.index, alt });
        }
      }
      const result = await fetch('/api/project-account?action=edit-listing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id, ...patch }),
      });
      const data = await result.json().catch(() => ({}));
      if (!result.ok) throw new Error(data.error || 'Could not save those changes. Try again.');
      description.textContent = data.description || text;
      say('Saved. Refreshing your page…', 'ok');
      dialog.classList.add('is-saved');
      setTimeout(() => location.reload(), 650);
    } catch (error) {
      say(error.message || 'Could not save those changes. Try again.', 'bad');
      save.disabled = false; cancel.disabled = false;
    }
  });

  dialog.showModal();
  tagline.focus({ preventScroll: true });
  tagline.setSelectionRange(tagline.value.length, tagline.value.length);
}
