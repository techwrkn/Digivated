import { accountConnection } from './account-session.js';
import { accountData, api, busy, buy, el, money, number, profileSaved } from './v2-common.js';

const form = document.querySelector('[data-submit-form]');
const button = form.querySelector('[type=submit]');
const message = document.querySelector('[data-submit-message]');
const login = document.querySelector('[data-submit-login]');
const list = document.querySelector('[data-your-listings]');
const query = new URLSearchParams(location.search);
const plan = document.querySelector('[data-climb-plan]');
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
    plan.replaceChildren(el('b', {}, 'Your spot · ' + money(100 + extra * 10)),
      ' $1 launch now, then add ' + number(extra) + ' points (' + money(extra * 10) + ') from Your listings once it goes live.');
  }
}

const website = query.get('url');
if (website && website.length <= 1024) {
  try {
    const url = new URL(website);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) form.elements.url.value = url.href;
  } catch { /* Leave the website field empty for invalid links. */ }
}
if (query.get('launch') === 'instant') {
  form.querySelector('[name=launch][value=instant]').checked = true;
  button.textContent = 'Continue to $1.00 Checkout';
}

async function render() {
  let user;
  try {
    const connection = await accountConnection({ optional: true });
    const session = connection && await connection.client.auth.getSession();
    if (session?.error) throw session.error;
    if (!session?.data.session?.access_token) { requireLogin(); return; }
    user = await api('/api/wall?view=account', { auth: true });
  } catch (error) {
    if (error.status === 401) { requireLogin(); return; }
    form.hidden = true;
    access.hidden = false;
    access.textContent = 'Could not check your account. Refresh to try again.';
    return;
  }
  form.hidden = false;
  access.hidden = true;
  showPlan();
  login.hidden = true;
  const listings = Array.isArray(user.listings) ? user.listings : [];
  document.querySelector('[data-listings-section]').hidden = !listings.length;
  const extra = plannedBoost();
  list.replaceChildren(...listings.map(item => {
    const instant = el('button', { class: 'wall-btn', type: 'button' }, 'Instant Launch · $1.00');
    instant.addEventListener('click', () => busy(instant, message, () => buy('instant_launch', { listing: item.id })));
    const boost = el('button', { class: 'wall-btn wall-primary', type: 'button' }, 'Add ' + number(extra) + ' pts · ' + money(extra * 10));
    boost.addEventListener('click', () => busy(boost, message, async () => {
      try { sessionStorage.removeItem(BOOST_KEY); } catch { /* Ignore. */ }
      await buy('boost', { listing: item.id, points: extra });
    }));
    return el('li', { class: 'wall-archive-row' },
      item.status === 'active' ? el('a', { href: '/p/' + item.slug }, item.name) : el('strong', {}, item.name),
      el('span', { class: 'wall-chip' + (item.status === 'active' ? ' is-live' : '') }, item.status === 'queued' ? 'Queued · ' + day(item.queue_release_date) : 'Live · ' + number(item.total_points) + ' pts'),
      item.status === 'queued' ? instant : item.status === 'active' && extra ? boost : null);
  }));
}

form.addEventListener('change', () => {
  const choice = new FormData(form).get('launch');
  button.textContent = choice === 'instant' ? 'Continue to $1.00 Checkout' : 'Join the free queue';
  showPlan();
});
// The logo is required and uploaded with the listing. The browser shrinks it to
// at most 256px first, so the request stays small whatever file is chosen.
const logoInput = form.querySelector('[data-logo-input]');
const logoPreview = document.querySelector('[data-logo-preview]');
const LOGO_SIDE = 256;
let logoData = null;

function clearLogo() {
  logoData = null;
  logoPreview.replaceChildren('+');
  logoPreview.classList.remove('has-logo');
}

async function shrinkLogo(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Choose a PNG, JPG or WebP logo.');
  if (file.size > 10_000_000) throw new Error('Choose a logo smaller than 10 MB.');
  const image = new Image();
  const source = URL.createObjectURL(file);
  try {
    image.src = source;
    await image.decode();
  } catch {
    throw new Error('That file couldn’t be read as an image.');
  } finally {
    URL.revokeObjectURL(source);
  }
  const scale = Math.min(1, LOGO_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  // WebP keeps transparency and is small; browsers that cannot encode it return PNG.
  let data = canvas.toDataURL('image/webp', 0.9);
  if (!data.startsWith('data:image/webp') && !data.startsWith('data:image/png')) data = canvas.toDataURL('image/png');
  if (data.length > 390_000) data = canvas.toDataURL('image/jpeg', 0.85);
  return data;
}

logoInput.addEventListener('change', async () => {
  clearLogo();
  message.textContent = '';
  const file = logoInput.files?.[0];
  if (!file) return;
  try {
    logoData = await shrinkLogo(file);
    logoPreview.replaceChildren(el('img', { src: logoData, alt: '' }));
    logoPreview.classList.add('has-logo');
  } catch (error) {
    logoInput.value = '';
    message.textContent = error.message;
  }
});

form.addEventListener('submit', event => {
  event.preventDefault();
  if (form.hidden) return;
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
    if (listing.status === 'active') {
      location.assign('/p/' + listing.slug);
      return;
    }
    if (fields.launch === 'instant') {
      await buy('instant_launch', { listing: listing.id });
      return;
    }
    message.textContent = listing.name + ' is queued for ' + day(listing.queue_release_date) + '.';
    form.reset();
    clearLogo();
    button.textContent = 'Join the free queue';
    pending = null;
    await render();
    loadQueueDate();
  });
});
if (query.get('payment') === 'success') message.textContent = 'Checkout complete. Your listing will go live after Stripe confirms payment.';
if (query.get('payment') === 'canceled') message.textContent = 'Checkout canceled. You can resume from Your listings.';
void render();

// Reloaded after each free submit, since that listing may have filled the day.
function loadQueueDate() {
  void api('/api/wall?view=queue').then(({date}) => {
    if (date) form.querySelector('[data-queue-date]').textContent = 'Next free release ' + day(date) + '.';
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
