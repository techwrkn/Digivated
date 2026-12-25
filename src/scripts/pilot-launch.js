import { api, el } from './v2-common.js';
import { askD, handOver } from './helper.js';
import { fitFile, fitImage } from './fit-image.js';
import { readiness } from '../lib/pilot-readiness.mjs';
import { makerReady } from './maker-step.js';

export function launchCard(card, categoryLabel, keep, owner) {
  const { name, url, tagline, description, category } = card;
  const note = el('p', { class: 'pilot-note', role: 'status' });
  const preview = el('img', { width: 56, height: 56, alt: 'Launch logo', hidden: true });
  const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', 'aria-label': 'Choose launch logo', hidden: true });
  let logoImage, maker;
  const suggestedLogo = /^data:image\/(png|jpeg|webp|gif|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,/i.test(card.logo) ? card.logo : null;
  if (suggestedLogo) {
    preview.src = suggestedLogo;
    preview.hidden = false;
    preview.onerror = () => { preview.hidden = true; };
  }
  const edit = el('button', { type: 'button', class: 'pilot-quiet', onclick: () =>
    handOver('listing', { ...card, logo: logoImage || suggestedLogo, ai: true }, '/submit?url=' + encodeURIComponent(url), owner) }, 'Edit or choose paid launch');
  const action = el('button', { type: 'button', class: 'wall-btn wall-primary' }, 'Review free submission');
  const footer = el('footer', {}, action, edit);
  const score = el('p', { class: 'pilot-note' });
  function check() {
    const result = readiness({ ...card, has_logo: Boolean(logoImage || (!maker && suggestedLogo)) });
    score.textContent = 'Listing completeness ' + result.score + '% ' + result.missing.join('. ');
  }
  check();
  const finish = () => {
    score.hidden = true;
    preview.hidden = file.hidden = true;
    note.textContent = card.result;
    footer.replaceChildren(el('a', { href: '/submit' }, 'View your listings'));
  };
  const showLogo = image => {
    logoImage = image;
    check();
    preview.hidden = !image;
    if (image) preview.src = image;
    action.textContent = 'Confirm free submission';
    note.textContent = image ? 'Submit as @' + maker + ' to the free queue for 30 days. Check the logo and details above.' : 'Choose a logo to continue.';
  };
  file.onchange = async () => {
    if (!file.files[0]) return;
    action.disabled = file.disabled = true;
    try { showLogo(await fitFile(file.files[0])); }
    catch (error) { showLogo(null); note.textContent = error.message; }
    finally { action.disabled = !logoImage; file.disabled = false; }
  };
  action.onclick = async () => {
    action.disabled = edit.disabled = file.disabled = true;
    note.textContent = logoImage ? 'Submitting…' : 'Checking your maker card and free spots…';
    try {
      const [{ profile }, account] = await Promise.all([
        api('/api/creator-profile', { auth: true }), api('/api/wall?view=account', { auth: true }),
      ]);
      if (!makerReady(profile)) throw Error('Add your name, photo and handle in the launch form first.');
      if (account.listings.length >= 3) throw Error('All three included spots are in use. Extra projects cost $5 in the launch form.');
      if (!logoImage || maker !== profile.handle) {
        maker = profile.handle;
        const found = suggestedLogo ? { logo: suggestedLogo } : await askD('logo', url).catch(() => null);
        showLogo(found?.logo ? await fitImage(found.logo).catch(() => null) : null);
        file.hidden = false;
        return;
      }
      const { listing } = await api('/api/listings', { auth: true, body: { name, url, tagline, description, category, logoImage, launch: 'free' } });
      card.result = listing.extra_project ? 'Your free spots filled up. The project is paused. No charge was made.'
        : listing.status === 'active' ? 'Your product is live.' : listing.status === 'queued' ? 'Your product is in the free queue.' : 'Check your listing status before trying again.';
      keep();
      finish();
    } catch (error) { note.textContent = error.message; }
    finally { action.disabled = !file.hidden && !logoImage; edit.disabled = file.disabled = false; }
  };
  if (card.result) finish();
  return el('section', { class: 'pilot-card pilot-launch', 'aria-label': 'Launch draft' },
    el('h3', {}, name), el('p', { class: 'pilot-lead' }, tagline),
    description && description !== tagline ? el('p', {}, description) : null,
    el('p', { class: 'pilot-note' }, url + ' in ' + categoryLabel), score, preview, file, note, footer);
}
