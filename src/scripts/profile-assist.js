import { el } from './v2-common.js';
import { askD, takeDraft } from './helper.js';
import { fitImage } from './fit-image.js';
import { keepDraft } from './keep-draft.js';

const TEXT = ['headline', 'bio', 'building'];

/**
 * What both profile forms share: Pilot's first draft, unsaved typing kept in this browser,
 * and the "how complete is it" meter when the page has one.
 *   key      where the unsaved draft is kept (one per account)
 *   photo    { get, set, has }: the picture chosen but not saved yet, and whether any is saved
 *   links    { get, set }: extra social links, which live outside the form fields
 *   repaint  called after fields change from here
 */
export function profileAssist(form, { key, photo, links, repaint }) {
  const fill = form.querySelector('[data-profile-fill]');
  const note = fill.querySelector('[data-profile-note]');
  const url = fill.querySelector('[data-profile-url]');
  const ask = fill.querySelector('[data-profile-ask]');
  const f = form.elements;
  const draft = keepDraft(form, key, { skip: ['role'], extra: () => ({ photo: photo.get(), links: links.get() }) });
  draft.pause();
  const say = (...parts) => note.replaceChildren(...parts);
  const flash = field => { field.classList.remove('is-filled'); void field.offsetWidth; field.classList.add('is-filled'); };

  /* ---------- Meter ---------- */
  const meter = document.querySelector('[data-profile-meter]');
  const steps = [
    ['Add your name', () => f.name.value.trim(), () => f.name],
    ['Add a photo', () => photo.has() || photo.get(), () => form.querySelector('input[type=file]')],
    ['Choose your @handle', () => !f.handle || f.handle.value.trim(), () => f.handle],
    ['Write a short bio', () => f.bio.value.trim(), () => f.bio],
    ['Add a link', () => links.get().length || ['website', 'social', 'github', 'linkedin'].some(name => f[name].value.trim()), () => f.website],
  ];
  function measure() {
    const missing = steps.filter(([, done]) => !done());
    const percent = Math.round((steps.length - missing.length) / steps.length * 100);
    document.dispatchEvent(new CustomEvent('digivated:profile-progress', { detail: percent }));
    if (!meter) return;
    meter.style.setProperty('--fill', percent + '%');
    meter.querySelector('[data-meter-value]').textContent = percent + '%';
    const next = meter.querySelector('[data-meter-next]');
    next.textContent = missing.length ? 'Next: ' + missing[0][0].toLowerCase() : 'Nothing left to add';
    next.disabled = !missing.length;
    next.onclick = () => { const field = missing[0][2](); field.closest('details')?.setAttribute('open', ''); field.focus(); field.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  }
  form.addEventListener('input', measure);

  /* ---------- Pilot writes the first version ---------- */
  async function use(result) {
    const before = Object.fromEntries([...TEXT, 'name', 'skills', 'website', 'social', 'github', 'linkedin'].map(name => [name, f[name].value]));
    const put = (name, value) => { if (value && f[name].value !== value) { f[name].value = value; flash(f[name]); } };
    for (const name of TEXT) put(name, result[name]);
    // A name, link, skills or photo already there is never replaced.
    if (!before.name.trim()) put('name', result.name);
    if (!before.website.trim()) put('website', result.url);
    for (const key of ['social', 'github', 'linkedin']) if (!before[key].trim()) put(key, result[key]);
    if (!before.skills.trim() && result.skills?.length) f.skills.value = result.skills.join(', ');
    const had = photo.get();
    if (result.logo && !had && !photo.has()) { try { photo.set(await fitImage(result.logo)); } catch { /* They can choose a file. */ } }
    changed();
    say(result.ai ? 'Written by AI from your page. Check it, then save. ' : 'Taken from your page. Check it, then save. ',
      el('button', { type: 'button', class: 'wall-text-btn', onclick: () => { for (const [name, value] of Object.entries(before)) f[name].value = value; photo.set(had); changed(); say(''); } }, 'Undo'));
  }
  function changed() { repaint(); measure(); draft.save(); }
  ask.addEventListener('click', async () => {
    const link = url.value.trim() || f.website.value.trim();
    if (!link) { say('Paste your link first.'); url.focus(); return; }
    ask.disabled = true;
    fill.classList.add('is-reading');
    say('Reading your page…');
    try { await use(await askD('profile', link)); }
    catch (error) { say(error.message + ' You can fill in the form yourself.'); }
    finally { ask.disabled = false; fill.classList.remove('is-reading'); }
  });
  url.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); ask.click(); } });

  return {
    measure,
    /** Call once the saved profile is in the form. Puts back anything typed but not saved. */
    ready(reset) {
      draft.pause();
      const extra = draft.restore();
      if (extra) {
        photo.set(extra.photo || '');
        links.set(extra.links || []);
        repaint();
        say('We kept what you typed last time. ', el('button', { type: 'button', class: 'wall-text-btn', onclick: () => { draft.clear(); photo.set(''); reset(); measure(); say(''); } }, 'Discard it'));
      }
      draft.resume();
      measure();
      const waiting = takeDraft('profile', key.split(':').at(-1));
      if (waiting) void use(waiting);
      return Boolean(extra);
    },
    keep: () => draft.save(),
    /** A link saved itself: a kept draft must not bring the old one back. */
    touch() { draft.touch(); measure(); },
    /** Saved, or closed with nothing changed. */
    saved() { draft.clear(); say(''); measure(); },
  };
}
