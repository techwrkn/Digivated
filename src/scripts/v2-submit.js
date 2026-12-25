import { accountConnection } from './account-session.js';
import { accountData, api, busy, buy, el, money, number, profileSaved } from './v2-common.js';
import { askD, takeDraft } from './helper.js';
import { setRank } from './rank-mark.js';
import { fitFile, fitImage } from './fit-image.js';
import { keepDraft } from './keep-draft.js';
import { editListing } from './listing-editor.js';
import { burst } from './burst.js';

const form = document.querySelector('[data-submit-form]');
const button = form.querySelector('[type=submit]');
const message = document.querySelector('[data-submit-message]');
const login = document.querySelector('[data-submit-login]');
const list = document.querySelector('[data-your-listings]');
const query = new URLSearchParams(location.search);
const plan = document.querySelector('[data-climb-plan]');
const stage = document.querySelector('[data-submit-stage]');
// Preview deployments have no accounts of their own: the form opens to look at, and nothing is sent.
const lookOnly = document.documentElement.hasAttribute('data-preview');
const fillNote = document.querySelector('[data-fill-note]');
const logoInput = form.querySelector('[data-logo-input]');
const logoPreview = document.querySelector('[data-logo-preview]');
let logoData = null;
let queue;
const BOOST_KEY = 'digivated:climb-boost';
let pending;
// Queue dates are UTC calendar days, shown the same way as the dashboard.
const day = value => {
  const time = Date.parse(String(value).slice(0, 10) + 'T00:00:00Z');
  return Number.isFinite(time) ? new Date(time).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) + ' UTC' : value + ' UTC';
};
const access = document.querySelector('[data-submit-access]');
login.href = '/login?next=' + encodeURIComponent('/submit' + location.search);
function requireLogin() {
  stage.hidden = true;
  form.hidden = true;
  plan.hidden = true;
  login.hidden = false;
  location.replace(login.href);
}

// The Floor's calculator passes the extra points needed for the chosen rank.
const requested = Number(query.get('boost'));
if (Number.isInteger(requested) && requested >= 10 && requested <= 10000) {
  try { sessionStorage.setItem(BOOST_KEY, String(requested)); } catch { /* Storage can be unavailable. */ }
}
function plannedBoost() {
  try {
    const value = Number(sessionStorage.getItem(BOOST_KEY));
    return Number.isInteger(value) && value >= 10 && value <= 10000 ? value : 0;
  } catch { return 0; }
}
function showPlan() {
  const extra = plannedBoost();
  const instantChoice = new FormData(form).get('launch') === 'instant';
  plan.hidden = !extra || !instantChoice;
  if (!plan.hidden) {
    plan.replaceChildren(el('b', {}, 'Your spot costs ' + money(100 + extra * 10) + ' in two steps.'),
      ' Pay $1 to launch now. Then add ' + number(extra) + ' points (' + money(extra * 10) + ') from Your listings below.');
  }
}

// What they typed last time, logo included. A link or launch choice from The Floor wins over it.
const draft = keepDraft(form, 'digivated:launch-draft', { extra: () => ({ logo: logoData }), onKept: () => { document.querySelector('[data-draft-kept]').hidden = false; } });
let kept = draft.restore();
const website = query.get('url');
if (website && website.length <= 1024) {
  try {
    const url = new URL(website);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) {
      // A different product starts from an empty form.
      if (kept && form.elements.url.value && form.elements.url.value !== url.href) { startOver(); kept = null; }
      form.elements.url.value = url.href;
    }
  } catch { /* Leave the website field empty for invalid links. */ }
}
if (query.get('launch') === 'instant') {
  form.querySelector('[name=launch][value=instant]').checked = true;
}
if (new FormData(form).get('launch') === 'instant') button.textContent = 'Launch today for $1';

function openForm() {
  const first = stage.hidden;
  stage.hidden = false;
  form.hidden = false;
  access.hidden = true;
  login.hidden = true;
  showPlan();
  paint();
  if (!first) return;
  if (kept?.logo && !logoData && form.elements.url.value) setLogo(kept.logo);
  const waiting = takeDraft();
  if (waiting) void useDraft(waiting);
  // A form that was already filled in is left as they had it.
  else if (form.elements.name.value) { fillNote.textContent = 'Welcome back. Everything you typed is still here.'; document.querySelector('[data-draft-kept]').hidden = false; }
  else if (form.elements.url.value) void fill();
  else form.elements.url.focus();
}

async function render() {
  let user;
  try {
    const connection = await accountConnection({ optional: true });
    const session = connection && await connection.client.auth.getSession();
    if (session?.error) throw session.error;
    if (!connection && lookOnly) { openForm(); access.hidden = false; access.textContent = 'Preview: sign-in is off here, so nothing you enter is sent.'; return; }
    if (!session?.data.session?.access_token) { requireLogin(); return; }
    user = await api('/api/wall?view=account', { auth: true });
  } catch (error) {
    if (error.status === 401) { requireLogin(); return; }
    stage.hidden = true;
    form.hidden = true;
    access.hidden = false;
    access.textContent = 'Could not check your account. Refresh to try again.';
    return;
  }
  openForm();
  const listings = Array.isArray(user.listings) ? user.listings : [];
  document.querySelector('[data-listings-section]').hidden = !listings.length;
  const extra = plannedBoost();
  list.replaceChildren(...listings.map(item => {
    const instant = el('button', { class: 'wall-btn', type: 'button' }, 'Launch now for $1');
    instant.addEventListener('click', () => busy(instant, message, () => buy('instant_launch', { listing: item.id })));
    const boost = el('button', { class: 'wall-btn wall-primary', type: 'button' }, 'Add ' + number(extra) + ' points for ' + money(extra * 10));
    boost.addEventListener('click', () => busy(boost, message, async () => {
      try { sessionStorage.removeItem(BOOST_KEY); } catch { /* Ignore. */ }
      await buy('boost', { listing: item.id, points: extra });
    }));
    return el('li', { class: 'wall-archive-row' },
      item.status === 'active' ? el('a', { href: '/p/' + item.slug }, item.name) : el('strong', {}, item.name),
      el('span', { class: 'wall-chip' + (item.status === 'active' ? ' is-live' : '') }, item.status === 'queued' ? 'Live on ' + day(item.queue_release_date) : 'Live, ' + number(item.total_points) + ' pts'),
      el('button', { class: 'wall-btn', type: 'button', onclick: () => editListing(item, () => void render()) }, 'Edit'),
      item.status === 'queued' ? instant : item.status === 'active' && extra ? boost : null);
  }));
}

form.addEventListener('change', () => {
  const choice = new FormData(form).get('launch');
  button.textContent = choice === 'instant' ? 'Launch today for $1' : 'Join the free queue';
  showPlan();
  paint();
});
form.addEventListener('input', paint);

/* ---------- The preview beside the form ---------- */

function paint() {
  const fields = form.elements;
  const instant = new FormData(form).get('launch') === 'instant';
  const show = (name, text) => { document.querySelector('[data-preview-' + name + ']').textContent = text; };
  show('name', fields.name.value.trim() || 'Your product');
  show('tagline', fields.tagline.value.trim() || 'What it does, in one line.');
  show('category', fields.category.selectedOptions[0].textContent);
  const logo = document.querySelector('[data-preview-logo]');
  logo.replaceChildren(logoData ? el('img', { src: logoData, alt: '' }) : (fields.name.value.trim()[0] || '?').toUpperCase());
  const left = 130 - fields.tagline.value.length;
  form.querySelector('[data-count=tagline]').textContent = left < 40 ? left + ' left' : '';
  document.querySelector('[data-land-tile]').classList.toggle('is-date', !instant);
  document.querySelector('[data-land-label]').textContent = instant ? 'Lands today at' : 'Goes live on';
  if (instant) {
    const rank = Number.isInteger(queue?.instantRank) ? '#' + queue.instantRank : '#1';
    setRank(document.querySelector('[data-land-mark]'), rank);
    document.querySelector('[data-land]').textContent = rank;
  }
}

/* ---------- "Fill it in for me" ---------- */

const fillButton = document.querySelector('[data-fill-go]');

function normalUrl() {
  const field = form.elements.url;
  const raw = field.value.trim();
  if (raw && !/^https?:\/\//i.test(raw)) field.value = 'https://' + raw;
  return field.checkValidity();
}

// Only empty fields are filled, so nothing the maker typed is replaced.
async function useDraft(found) {
  for (const name of ['name', 'tagline', 'description', 'category']) {
    const field = form.elements[name];
    if (!found[name] || (name !== 'category' && field.value.trim())) continue;
    field.value = found[name];
    field.classList.remove('is-filled'); void field.offsetWidth; field.classList.add('is-filled');
  }
  if (found.logo && !logoData) {
    try { setLogo(await fitImage(found.logo)); } catch { /* The maker can still choose a file. */ }
  }
  fillNote.textContent = (found.ai ? 'Drafted by AI from your page. ' : 'Filled in from your page. ') + (logoData ? 'Check it, then launch.' : 'Add your logo, check the rest, then launch.');
  paint();
  draft.save();
}

async function fill() {
  if (!normalUrl() || !form.elements.url.value) { form.elements.url.reportValidity(); return; }
  fillButton.disabled = true;
  document.querySelector('[data-fill]').classList.add('is-reading');
  fillNote.textContent = 'Reading your site…';
  try { await useDraft(await askD('listing', form.elements.url.value)); }
  catch (error) { fillNote.textContent = error.message + ' You can fill in the form yourself.'; }
  finally {
    fillButton.disabled = false;
    document.querySelector('[data-fill]').classList.remove('is-reading');
  }
}
fillButton.addEventListener('click', () => void fill());
form.elements.url.addEventListener('change', normalUrl);
form.elements.url.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); void fill(); } });

// The logo is required and uploaded with the listing. The browser shrinks it to
// at most 256px first, so the request stays small whatever file is chosen.

function startOver() {
  draft.clear();
  form.reset();
  clearLogo();
  button.textContent = 'Join the free queue';
  document.querySelector('[data-draft-kept]').hidden = true;
  fillNote.textContent = '';
}
document.querySelector('[data-draft-clear]').addEventListener('click', () => { startOver(); form.elements.url.focus(); });

function clearLogo() {
  logoData = null;
  logoPreview.replaceChildren('+');
  logoPreview.classList.remove('has-logo');
  logoInput.required = true;
  paint();
}

function setLogo(data) {
  logoData = data;
  logoPreview.replaceChildren(el('img', { src: data, alt: '' }));
  logoPreview.classList.add('has-logo');
  logoInput.required = false;
  paint();
}

logoInput.addEventListener('change', async () => {
  clearLogo();
  message.textContent = '';
  const file = logoInput.files?.[0];
  if (!file) return;
  try {
    setLogo(await fitFile(file));
  } catch (error) {
    logoInput.value = '';
    message.textContent = error.message;
  }
});

form.addEventListener('submit', event => {
  event.preventDefault();
  if (form.hidden) return;
  if (lookOnly && !access.hidden) { message.textContent = 'This is a preview, so nothing was submitted.'; return; }
  if (!logoData) {
    message.textContent = 'Add your logo to continue.';
    logoInput.focus();
    return;
  }
  const fields = Object.fromEntries(new FormData(form));
  delete fields.logoFile;
  fields.logoImage = logoData;
  void busy(button, message, async () => {
    let listing = pending;
    if (!listing) {
      try {
        ({ listing } = await api('/api/listings', { auth: true, body: fields }));
      } catch (error) {
        if (error.status === 401) { requireLogin(); return; }
        throw error;
      }
      pending = listing;
    }
    draft.clear();
    if (listing.status === 'active') {
      location.assign('/p/' + listing.slug);
      return;
    }
    if (fields.launch === 'instant') {
      await buy('instant_launch', { listing: listing.id });
      return;
    }
    startOver();
    pending = null;
    showDone(listing, fields.url);
    await render();
    loadQueueDate();
  });
});
if (query.get('payment') === 'success') message.textContent = 'Checkout complete. Your listing will go live after Stripe confirms payment.';
if (query.get('payment') === 'canceled') message.textContent = 'Checkout canceled. You can resume from Your listings.';
void render();

/* ---------- After a free launch: what happens next, in the same place ---------- */

function showDone(listing, url) {
  const done = document.querySelector('[data-done]');
  done.querySelector('[data-done-title]').textContent = listing.name + ' is queued for ' + day(listing.queue_release_date) + '.';
  done.querySelector('[data-done-posts]').onclick = () => {
    document.querySelector('[data-helper-form]').elements.url.value = url;
    document.querySelector('[data-helper-open]').click();
    document.querySelector('[data-helper-form]').elements.task.value = 'posts';
  };
  done.querySelector('[data-done-more]').onclick = () => { done.hidden = true; stage.classList.remove('is-done'); form.elements.url.focus(); };
  done.hidden = false;
  stage.classList.add('is-done');
  done.focus();
  burst(done.querySelector('.d-eyes'));
}

// Reloaded after each free submit, since that listing may have filled the day.
function loadQueueDate() {
  void api('/api/wall?view=queue').then(result => {
    queue = result;
    if (result.date) {
      form.querySelector('[data-queue-date]').textContent = 'Goes live ' + day(result.date) + '.';
      document.querySelector('[data-land-date]').textContent = new Date(result.date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    }
    paint();
  }).catch(() => {});
}
loadQueueDate();

// Makers without an @handle are offered one before they launch. It shows beside their products on The Floor.
(async () => {
  const card = document.querySelector('[data-claim-profile]');
  const claim = card?.querySelector('[data-claim-form]');
  if (!card || !(await accountData())) return;
  await profileSaved();
  let profile;
  try { ({ profile } = await api('/api/creator-profile', { auth: true })); } catch { return; }
  if (profile?.handle) return;
  const { mountHandleFields } = await import('./handle-fields.js');
  const fields = mountHandleFields(card);
  const note = card.querySelector('[data-claim-message]');
  card.hidden = false;
  claim.addEventListener('submit', event => {
    event.preventDefault();
    if (!fields.handle() || !fields.usable()) { note.textContent = 'Choose a handle that is available.'; fields.focus(); return; }
    void busy(claim.querySelector('[type=submit]'), note, async () => {
      const result = await api('/api/creator-profile?action=claim', { auth: true, body: { handle: fields.handle(), socials: fields.socials() } });
      card.replaceChildren(el('h2', {}, 'You’re @' + result.handle), el('p', {}, 'Your products now carry your handle. ', el('a', { href: '/@' + result.handle }, 'View your profile →')));
    });
  });
})();
