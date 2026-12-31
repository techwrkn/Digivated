import { D_FACES, faceSvg } from '../lib/d-faces.mjs';
import { handleProblem, normalizeHandle } from '../lib/creator-handle.mjs';
import { api, busy, el } from './v2-common.js';
import { fitFile, fitImage } from './fit-image.js';
import { mountHandleFields } from './handle-fields.js';
import { askD } from './helper.js';
import { keepDraft } from './keep-draft.js';

/** A maker is ready to launch with a photo, a name and an @handle. */
export const makerReady = profile => Boolean(profile?.hasLogo && profile.handle && profile.name);

/**
 * The profile step (src/components/MakerStep.astro).
 *   key       where unsaved typing is kept, one per account
 *   known     name and username from the account they signed in with, used where nothing is filled in
 *   onChange  called with { name, handle, bio, photo } whenever something changes
 *   onSaved   called with the saved profile
 */
export function makerStep(form, { key, profile = null, id = '', known = null, onChange = () => {}, onSaved = () => {} }) {
  const f = form.elements;
  const face = form.querySelector('[data-step-face]');
  const empty = [...face.childNodes];
  const input = form.querySelector('[data-step-photo]');
  const note = form.querySelector('[data-step-note]');
  const ask = form.querySelector('[data-step-ask]');
  const faces = [...form.querySelectorAll('[data-face]')];
  const handles = mountHandleFields(form);
  const savedPhoto = profile?.hasLogo ? '/api/creator-profile?logo=' + encodeURIComponent(id) : '';
  let photo = '';
  let saved = makerReady(profile);
  // The handle follows the name until someone types their own.
  let follow = !profile?.handle;
  let following = false;

  const draft = keepDraft(form, key, { extra: () => ({ photo, follow }) });
  const shown = () => photo || savedPhoto;
  const changed = () => onChange({ name: f.name.value.trim(), handle: handles.handle(), bio: f.bio?.value.trim() || '', photo: shown() });

  function setPhoto(data, faceId = '') {
    photo = data;
    face.replaceChildren(...(shown() ? [el('img', { src: shown(), alt: '' })] : empty));
    form.classList.toggle('has-photo', Boolean(shown()));
    input.required = !shown();
    for (const button of faces) button.setAttribute('aria-pressed', String(button.dataset.face === faceId));
    note.textContent = '';
    changed();
  }

  function followName() {
    const wanted = f.name.value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 20);
    const next = handleProblem(wanted) ? '' : wanted;
    if (next === handles.input.value) return;
    handles.input.value = next;
    following = true;
    handles.input.dispatchEvent(new Event('input', { bubbles: true }));
    following = false;
  }

  /* ---------- What they already have ---------- */
  f.name.value = profile?.name && profile.name !== profile.handle ? profile.name : '';
  handles.input.value = profile?.handle || '';
  if (f.bio) f.bio.value = profile?.bio || '';
  if (f.website) f.website.value = profile?.website || '';
  const kept = draft.restore();
  if (kept && typeof kept.follow === 'boolean') follow = kept.follow;
  setPhoto(kept?.photo || '');
  if (handles.input.value) void handles.check();
  if (known && !kept) void useKnown();

  /** Someone who came from GitHub or Google starts with their name, username and picture already there. */
  async function useKnown() {
    const name = String(known.name).replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!f.name.value && name.length > 1 && !name.includes('@')) f.name.value = name;
    const username = normalizeHandle(String(known.handle).replaceAll('-', '_'));
    if (!handles.input.value && username && !handleProblem(username)) { handles.input.value = username; follow = false; void handles.check(); }
    else if (follow && f.name.value) followName();
    changed();
    if (shown()) return;
    try {
      const { image } = await api('/api/creator-profile?action=provider-photo', { auth: true });
      if (image && !shown()) setPhoto(await fitImage(image));
    } catch { /* They can add one. */ }
  }

  /* ---------- Typing ---------- */
  f.name.addEventListener('input', () => { if (follow) followName(); });
  handles.input.addEventListener('input', () => { if (!following) follow = !handles.input.value; });
  form.addEventListener('input', () => { saved = false; changed(); });

  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try { setPhoto(await fitFile(file)); draft.save(); }
    catch (error) { note.textContent = error.message; }
    finally { input.value = ''; }
  });
  for (const button of faces) button.addEventListener('click', async () => {
    const picked = D_FACES.find(item => item.id === button.dataset.face);
    setPhoto(await fitImage('data:image/svg+xml,' + encodeURIComponent(faceSvg(picked))), picked.id);
    draft.save();
  });

  ask?.addEventListener('click', () => {
    const link = f.website.value.trim();
    if (!link) { note.textContent = 'Paste your link first.'; f.website.focus(); return; }
    void busy(ask, note, async () => {
      const result = await askD('profile', link);
      if (result.bio) f.bio.value = result.bio;
      if (!f.name.value.trim() && result.name) { f.name.value = result.name; if (follow) followName(); }
      if (result.url) f.website.value = result.url;
      if (!shown() && result.logo) { try { setPhoto(await fitImage(result.logo)); } catch { /* They can choose one. */ } }
      saved = false;
      changed();
      draft.save();
      note.textContent = result.ai ? 'Written by AI from your page. Change anything you like.' : 'Taken from your page. Change anything you like.';
    });
  });

  /* ---------- Saving ---------- */
  const stop = (text, field) => { note.textContent = text; field.focus(); field.scrollIntoView({ block: 'center' }); return false; };

  /** Saves if needed. Resolves to true once the profile is complete. */
  async function save() {
    if (saved) return true;
    const handle = normalizeHandle(handles.input.value);
    if (!shown()) return stop('Upload a photo or choose an icon.', input);
    if (f.name.value.trim().length < 2) return stop('Add your name.', f.name);
    if (handleProblem(handle)) return stop(handleProblem(handle), handles.input);
    if (!handles.usable()) return stop('That handle is taken. Try another.', handles.input);
    const website = f.website?.value.trim() || '';
    let result;
    try {
      result = await api('/api/creator-profile?action=claim', { auth: true, body: {
        handle, name: f.name.value.trim(),
        ...(photo ? { image: photo } : {}),
        ...(f.bio?.value.trim() ? { bio: f.bio.value.trim() } : {}),
        ...(website ? { website: /^https?:\/\//i.test(website) ? website : 'https://' + website } : {}),
      } });
    } catch (error) {
      if (error.status === 409) return stop('That handle was just taken. Try another.', handles.input);
      throw error;
    }
    saved = true;
    draft.clear();
    document.dispatchEvent(new Event('digivated:profile-logo-updated'));
    onSaved({ ...result.profile, handle: result.handle, photo: shown() });
    return true;
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    void busy(form.querySelector('[type=submit]'), note, save);
  });
  return { save };
}
