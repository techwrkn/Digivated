import { api, busy, domain, el, icon } from './v2-common.js';
import { askD } from './helper.js';
import { fitFile } from './fit-image.js';
import { keepDraft } from './keep-draft.js';
import { priceFields } from './price-fields.js';
import { priceLabel, readPrice } from '../lib/listing-price.mjs';

const dialog = document.querySelector('[data-listing-editor]');
const find = name => dialog.querySelector('[data-editor-' + name + ']');
const form = dialog && find('form');
const price = form && priceFields(form);
let item, logo = '', draft, done, undo = null;

const fields = () => ({ tagline: form.elements.tagline.value.trim(), description: form.elements.description.value.trim(), category: form.elements.category.value });
const say = (text, ...more) => find('note').replaceChildren(text, ...more);

function pane(name) {
  for (const section of form.querySelectorAll('[data-pane]')) section.hidden = section.dataset.pane !== name;
  for (const button of form.querySelectorAll('[data-section]')) button.setAttribute('aria-pressed', String(button.dataset.section === name));
  if (name === 'preview') {
    const { price: model, error } = readPrice(price.read());
    find('preview-title').textContent = item.name;
    find('preview-tagline').textContent = fields().tagline;
    find('preview-description').textContent = fields().description;
    find('preview-facts').textContent = [form.elements.category.selectedOptions[0]?.textContent, error || priceLabel(model)].filter(Boolean).join('  /  ');
  }
}

function paint() {
  price.sync();
  const frame = find('logo');
  if (logo) frame.replaceChildren(el('img', { src: logo, alt: '' }));
  else frame.replaceChildren(...icon(item.name, item.logo_url).childNodes);
  const art = frame.cloneNode(true);
  art.removeAttribute("data-editor-logo");
  find("art").replaceChildren(art);
  const values = fields();
  const checks = [
    [values.tagline, 'details', 'Add a tagline', form.elements.tagline],
    [values.description, 'details', 'Describe the product', form.elements.description],
    [values.category, 'details', 'Pick a category', form.elements.category],
    [price.read().pricing && !readPrice(price.read()).error, 'pricing', 'Set pricing'],
    [logo || item.logo_url, 'images', 'Upload a logo'],
  ];
  const missing = checks.filter(([ok]) => !ok);
  find('total').textContent = (checks.length - missing.length) + ' / ' + checks.length;
  find('progress').value = checks.length - missing.length;
  const next = find('next');
  next.hidden = !missing.length;
  if (missing.length) {
    const [,section,label,field] = missing[0];
    next.textContent = label + ' →';
    next.onclick = () => { pane(section); field?.focus(); };
  }
  const left = 130 - form.elements.tagline.value.length;
  find('count').textContent = left < 40 ? left + ' left' : '';
}

function write({ tagline, description, category }) {
  form.elements.tagline.value = tagline || '';
  form.elements.description.value = description || '';
  form.elements.category.value = category || 'other';
}

const changed = () => Boolean(logo) || price.changed(item) || JSON.stringify(fields()) !== JSON.stringify({ tagline: (item.tagline || '').trim(), description: (item.description || '').trim(), category: item.category_slug || 'other' });

/** Opens the editor on one of the signed-in maker's own listings. `onSaved` gets the new values. */
export function editListing(listing, onSaved) {
  item = listing;
  done = onSaved;
  logo = '';
  undo = null;
  find('name').textContent = item.name;
  find('url').textContent = domain(item.url);
  write({ tagline: item.tagline, description: item.description, category: item.category_slug });
  price.write(item);
  const key = 'digivated:listing-edit:' + item.id;
  // One form serves every listing, so the previous listing's draft must stop listening first.
  draft?.pause();
  draft = keepDraft(form, key, { extra: () => ({ logo }), onKept: () => { if (changed()) say('Kept on this device. Save to publish.'); } });
  const extra = draft.restore();
  if (extra?.logo) logo = extra.logo;
  const unsaved = Boolean(extra) && changed();
  if (extra && !unsaved) draft.clear();
  find('kept').hidden = !unsaved;
  say('');
  paint();
  pane('details');
  dialog.showModal();
  dialog.scrollTop = 0;
  find('form').querySelector('[data-section=details]').focus({preventScroll:true});
}

if (dialog) {
  for (const button of form.querySelectorAll('[data-section]')) button.onclick = () => pane(button.dataset.section);
  find('replace').onclick = () => find('file').click();
  form.addEventListener('input', paint);
  form.addEventListener('change', paint);
  find('discard').addEventListener('click', () => {
    pane('details');
    draft.clear();
    logo = '';
    write({ tagline: item.tagline, description: item.description, category: item.category_slug });
    price.write(item);
    find('kept').hidden = true;
    say('');
    paint();
  });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { if (changed()) draft.save(); else draft.clear(); });
  find('file').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try { logo = await fitFile(file); draft.save(); paint(); }
    catch (error) { say(error.message); }
    event.target.value = '';
  });
  find('ask').addEventListener('click', async event => {
    const button = event.currentTarget, target = item;
    button.disabled = true;
    dialog.classList.add('is-reading');
    say('Reading ' + domain(item.url) + '…');
    try {
      const fresh = await askD('listing', item.url);
      if (item !== target) return;
      undo = fields();
      pane('details');
      write({ tagline: fresh.tagline || undo.tagline, description: fresh.description || undo.description, category: undo.category });
      paint();
      draft.save();
      say(fresh.ai ? 'Written by AI from your page. Check it, then save. ' : 'Taken from your page. Check it, then save. ',
        el('button', { type: 'button', class: 'wall-text-btn', onclick: () => { write(undo); paint(); draft.save(); say(''); } }, 'Undo'));
    } catch (error) { say(error.message); }
    finally { button.disabled = false; dialog.classList.remove('is-reading'); }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!form.elements.tagline.value.trim()) { pane('details'); say('Add a tagline first.'); form.elements.tagline.focus(); return; }
    if (!changed()) { dialog.close(); return; }
    const { error } = readPrice(price.read());
    if (error) { pane('pricing'); say(error); form.elements.priceAmount.focus(); return; }
    void busy(form.querySelector('[type=submit]'), find('note'), async () => {
      const { listing } = await api('/api/listings', { auth: true, body: { edit: item.id, ...fields(), ...(price.changed(item) ? price.read() : {}), ...(logo ? { logoImage: logo } : {}) } });
      item = { ...item, ...listing };
      logo = '';
      draft.clear();
      dialog.close();
      done?.(item);
    });
  });
}
