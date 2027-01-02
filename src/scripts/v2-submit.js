import { shareLaunch } from './launch-share.js';
import { accountConnection } from './account-session.js';
import { api, busy, buy, el, money, number } from './v2-common.js';
import { askD, takeDraft } from './helper.js';
import { readPrice, priceLabel } from '../lib/listing-price.mjs';
import { fitFile, fitImage } from './fit-image.js';
import { keepDraft } from './keep-draft.js';
import { editListing } from './listing-editor.js';
import { burst } from './burst.js';
import { roll } from './text-motion.js';
import { priceFields } from './price-fields.js';
import { makerReady, makerStep } from './maker-step.js';
import { trackPurchaseFromUrl } from './purchase-tracking.js';
import { dropLink, filled, keepLink, readLaunchLink, waitingLink } from '../lib/launch-link.mjs';

let paymentChecks = 0;
const form = document.querySelector('[data-submit-form]');
const button = form.querySelector('[type=submit]');
const label = button.querySelector('[data-roll]');
const message = document.querySelector('[data-submit-message]');
const login = document.querySelector('[data-submit-login]');
const list = document.querySelector('[data-your-listings]');
// A launch link brings the listing along: /submit?url=…&name=…&tagline=… Its text leaves the address and waits in this browser.
const { listing: linked, query } = readLaunchLink(location.search);
if (filled(linked)) {
  keepLink(linked, query.get('url'));
  history.replaceState(null, '', location.pathname + (query.size ? '?' + query : '') + location.hash);
}
const plan = document.querySelector('[data-climb-plan]');
const details = form.querySelector('[data-launch-details]');
const confirmation = form.querySelector('[data-launch-confirm]');
const start = document.querySelector('[data-fill]');
let detailsOpen = false;
function editDetails({ focus = false } = {}) {
  detailsOpen = true;
  fillButton.textContent = 'Autofill';
  form.hidden = false;
  details.hidden = false;
  confirmation.hidden = true;
  start.hidden = false;
  if (focus) details.querySelector('h2').focus();
}

const stage = document.querySelector('[data-submit-stage]');
// Preview deployments have no accounts of their own: the form opens to look at, and nothing is sent.
const lookOnly = document.documentElement.hasAttribute('data-preview');
const fillNote = document.querySelector('[data-fill-note]');
const logoInput = form.querySelector('[data-logo-input]');
const logoPreview = document.querySelector('[data-logo-preview]');
const price = priceFields(form);
let logoData = null;

const BOOST_KEY = 'digivated:climb-boost';
let pending;
let additional = false;
// Listing ids stay in local guards only. GA receives the event and fixed
// launch type, never the id, slug, name or URL.
function trackOnce(key, name, details = {}) {
  try {
    if (localStorage.getItem(key) === '1') return;
    localStorage.setItem(key, '1');
  } catch { /* Storage optional. */ }
  window.digivatedTrack?.(name, details);
}
function updatePrice(count) {
  additional = count >= 3;
  const free = form.querySelector('[value="free"][name=launch]');
  const paid = form.querySelector('[value="instant"][name=launch]');
  free.disabled = additional;
  free.closest('label').style.display = additional ? 'none' : '';
  if (additional) paid.checked = true;
  paid.closest('label').querySelector('strong').textContent = additional ? '$5' : '$1';
  form.querySelector('[data-quota]').textContent = additional
    ? 'All 3 included spots are in use. Each extra project costs $5 once, including instant launch.'
    : count + ' of 3 included spots in use. After 3, each extra project costs $5 once.';
  form.dispatchEvent(new Event('change'));
}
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
  access.hidden = true;
  if (filled(linked) || ['url', 'launch', 'boost', 'payment'].some(key => query.has(key))) location.replace(login.href);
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
      ' Pay ' + (additional ? '$5' : '$1') + ' to launch now. Then add ' + number(extra) + ' points (' + money(extra * 10) + ') from Your listings below.');
  }
}

// What they typed last time, logo included. A launch link, or a website or launch choice from The Floor, wins over it.
let draft, kept, owner, given = {};
function prepareDraft(id) {
  if (draft) return;
  owner = id;
  draft = keepDraft(form, 'digivated:launch-draft:' + owner, { extra: () => ({ logo: logoData }), onKept: () => { document.querySelector('[data-draft-kept]').hidden = false; } });
  kept = draft.restore();
  const link = filled(linked) ? linked : waitingLink(query.get('url')), fields = form.elements;
  let website = '';
  try {
    const url = new URL(query.get('url'));
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && url.href.length <= 1024) website = url.href;
  } catch { /* Leave the website field as it is for invalid links. */ }
  // A different product starts from an empty form.
  const other = website ? fields.url.value && fields.url.value !== website : link.name && fields.name.value && fields.name.value !== link.name;
  if (kept && other) { startOver(); kept = null; }
  if (website) fields.url.value = website;
  for (const [name, text] of Object.entries(link)) {
    if (name === 'category' && ![...fields.category.options].some(option => option.value === text)) continue;
    fields[name].value = given[name] = text;
  }
  if (['free', 'instant'].includes(query.get('launch'))) form.querySelector(`[name=launch][value=${query.get('launch')}]`).checked = true;
  if (new FormData(form).get('launch') === 'instant') label.textContent = 'Launch today for $1';
}

function openForm() {
  const first = stage.hidden;
  stage.hidden = false;
  form.hidden = !detailsOpen;
  if (form.elements.name.value || query.has('payment')) editDetails();
  access.hidden = true;
  login.hidden = true;
  showPlan();
  paint();
  if (!first) return;
  if (kept?.logo && !logoData && form.elements.url.value) setLogo(kept.logo);
  const waiting = takeDraft('listing', owner);
  if (waiting && waiting.url === form.elements.url.value) void useDraft(waiting);
  else if (filled(given)) void useLink();
  // A form that was already filled in is left as they had it.
  else if (form.elements.name.value) { fillNote.textContent = 'Welcome back. Everything you typed is still here.'; document.querySelector('[data-draft-kept]').hidden = false; }
  else if (form.elements.url.value) void fill();
}

async function render() {
  let user;
  try {
    const connection = await accountConnection({ optional: true });
    const session = connection && await connection.client.auth.getSession();
    if (session?.error) throw session.error;
    if (!connection && lookOnly) { prepareDraft('preview'); openForm(); access.hidden = false; access.textContent = 'Preview: sign-in is off here, so nothing you enter is sent.'; return; }
    if (!session?.data.session?.access_token) { requireLogin(); return; }
    const id = session.data.session.user?.id;
    if (!id) { requireLogin(); return; }
    if (owner && owner !== id) { location.reload(); return; }
    prepareDraft(id);
    user = await api('/api/wall?view=account', { auth: true });
  } catch (error) {
    if (error.status === 401) { requireLogin(); return; }
    stage.hidden = true;
    form.hidden = true;
    access.hidden = false;
    access.textContent = 'Could not check your account. Refresh to try again.';
    return;
  }
  if (query.get('payment')==='success' && query.has('launchId')) {
    const paid = user.listings.find(item=>item.id===query.get('launchId') && item.is_paid && item.status==='active');
    if (paid) {
      trackOnce('digivated:launch-live:' + paid.id, 'launch_live', { launch_type: 'instant_launch' });
      query.delete('launchId');
      history.replaceState(null,'','/submit');
      message.textContent=paid.name+' is live.';
      shareLaunch(paid);
    } else if (paymentChecks++ < 5) {
      setTimeout(()=>void render(),2500);
    }
  }
  updatePrice(user.listings.length);
  openForm();
  const listings = [...(user.pendingProjects || []), ...user.listings];
  document.querySelector('[data-listings-section]').hidden = !listings.length;
  const extra = plannedBoost();
  for (const item of listings) {
    const launchedAt = Date.parse(item.launched_at || '');
    if (item.status === 'active' && Number.isFinite(launchedAt) &&
      Date.now() - launchedAt >= 0 && Date.now() - launchedAt <= 7 * 86400000) {
      trackOnce('digivated:launch-live-seen:' + item.id, 'launch_live_seen', {
        launch_type: item.is_paid ? 'instant_launch' : 'free_queue',
      });
    }
  }
  list.replaceChildren(...listings.map(item => {
    const instant = el('button', { class: 'wall-btn', type: 'button' }, item.status === 'paused' ? 'Launch for $5' : 'Launch now for $1');
    instant.addEventListener('click', () => busy(instant, message, () => buy('instant_launch', { listing: item.id, extraProject: item.status === 'paused' })));
    if (query.get('payment') === 'canceled' && query.get('launchId') === item.id &&
        ['paused', 'queued'].includes(item.status)) {
      query.delete('launchId');
      instant.classList.add('wall-primary');
      instant.textContent = item.status === 'paused' ? 'Resume checkout · $5' : 'Resume checkout · $1';
      instant.setAttribute('aria-label', instant.textContent + ' for ' + item.name);
      requestAnimationFrame(() => {
        if (!instant.isConnected) return;
        instant.focus({ preventScroll: true });
        instant.scrollIntoView({ block: 'center' });
      });
    }
    const boost = el('button', { class: 'wall-btn wall-primary', type: 'button' }, 'Add ' + number(extra) + ' points for ' + money(extra * 10));
    boost.addEventListener('click', () => busy(boost, message, async () => {
      try { sessionStorage.removeItem(BOOST_KEY); } catch { /* Ignore. */ }
      await buy('boost', { listing: item.id, points: extra });
    }));
    return el('li', { class: 'submit-listing-row' },
      el('div', { class: 'submit-listing-summary' },
        item.status === 'active' ? el('a', { href: '/p/' + item.slug }, item.name) : el('b', {}, item.name),
        el('small', {}, item.status === 'paused' ? 'Awaiting payment' : item.status === 'queued' ? 'Live on ' + day(item.queue_release_date) : 'Live, ' + number(item.total_points) + ' pts')),
      el('div', { class: 'submit-listing-actions' },
        item.status === 'paused' ? null : el('button', { class: 'wall-btn', type: 'button', onclick: () => editListing(item, () => void render()) }, 'Edit'),
        item.status === 'active' ? el('button', { class: 'wall-btn', type: 'button', onclick: () => shareLaunch(item) }, 'Share') : null,
        item.status !== 'active' ? instant : extra ? boost : null));
  }));
}

form.addEventListener('change', () => {
  const choice = new FormData(form).get('launch');
  roll(label, additional ? 'Launch today for $5' : choice === 'instant' ? 'Launch today for $1' : 'Join the free queue');
  showPlan();
  paint();
});
form.addEventListener('input', paint);

/* ---------- The preview beside the form ---------- */

function paint() {
  price.sync();
  const fields = form.elements;

  const show = (name, text) => { document.querySelector('[data-preview-' + name + ']').textContent = text; };
  show('name', fields.name.value.trim() || 'Your product');
  show('tagline', fields.tagline.value.trim() || 'What it does, in one line.');
  show('category', fields.category.selectedOptions[0]?.textContent || '');
  const logo = document.querySelector('[data-preview-logo]');
  logo.replaceChildren(logoData ? el('img', { src: logoData, alt: '' }) : (fields.name.value.trim()[0] || '?').toUpperCase());
  const left = 130 - fields.tagline.value.length;
  form.querySelector('[data-count=tagline]').textContent = left < 40 ? left + ' left' : '';

}

/* ---------- "Fill it in" ---------- */

const fillButton = document.querySelector('[data-fill-go]');

function normalUrl() {
  const field = form.elements.url;
  const raw = field.value.trim();
  if (raw && !/^https?:\/\//i.test(raw)) field.value = 'https://' + raw;
  return field.checkValidity();
}

const light = field => { field.classList.remove('is-filled'); void field.offsetWidth; field.classList.add('is-filled'); };
const whatNext = () => logoData ? 'Check it, then launch.' : 'Add your logo, check the rest, then launch.';
/** Every text is there, so the site only has to give the logo. */
const written = () => given.category && ['name', 'tagline', 'description'].every(name => form.elements[name].value.trim());

// Only empty fields are filled, so nothing the maker typed or a launch link said is replaced.
async function useDraft(found, from = found.ai ? 'Drafted by AI from your page. ' : 'Filled in from your page. ') {
  for (const name of ['name', 'tagline', 'description', 'category']) {
    const field = form.elements[name];
    if (!found[name] || (name === 'category' ? given.category : field.value.trim())) continue;
    field.value = found[name];
    light(field);
  }
  if (found.logo && !logoData) {
    try { setLogo(await fitImage(found.logo)); } catch { /* The maker can still choose a file. */ }
  }
  fillNote.textContent = from + whatNext();
  editDetails();
  paint();
  draft.save();
}

/** A launch link brought the text. The site has the logo, and whatever the link left out. */
async function useLink() {
  editDetails();
  dropLink();
  for (const name of Object.keys(given)) light(form.elements[name]);
  draft.save();
  const from = 'Filled in from your link. ', website = form.elements.url.value;
  if (website && !(logoData && written())) return fill(from);
  fillNote.textContent = from + (website ? whatNext() : 'Add your website to finish.');
  if (!website) form.elements.url.focus();
}

async function fill(from) {
  if (!normalUrl() || !form.elements.url.value) { form.elements.url.reportValidity(); return; }
  editDetails();
  const logoOnly = written();
  fillButton.disabled = true;
  form.setAttribute('aria-busy', 'true');
  document.querySelector('[data-fill]').classList.add('is-reading');
  fillNote.textContent = (from || '') + (logoOnly ? 'Reading your site for the logo…' : 'Reading your site…');
  try { await useDraft(await askD(logoOnly ? 'logo' : 'listing', form.elements.url.value), from); }
  catch (error) { fillNote.textContent = from ? from + whatNext() : error.message + ' You can fill in the form yourself.'; }
  finally {
    fillButton.disabled = false;
    form.removeAttribute('aria-busy');
    document.querySelector('[data-fill]').classList.remove('is-reading');
  }
}
fillButton.addEventListener('click', async () => {
  await fill();
  if (detailsOpen && document.activeElement === fillButton) details.querySelector('h2').focus();
});
document.querySelector('[data-launch-manual]').addEventListener('click', () => editDetails({ focus: true }));
form.querySelector('[data-launch-edit]').addEventListener('click', () => editDetails({ focus: true }));
function reviewDetails() {
  if (form.hasAttribute('aria-busy')) return;
  normalUrl();
  if (!form.reportValidity()) return;
  const result = readPrice(price.read());
  if (result.error) {
    message.textContent = result.error;
    form.elements.priceAmount.focus();
    return;
  }
  message.textContent = '';
  form.querySelector('[data-launch-summary]').textContent = [new URL(form.elements.url.value).hostname, priceLabel(result.price)].filter(Boolean).join('   ');
  const summary = form.querySelector('.review-description');
  summary.querySelector('p').textContent = form.elements.description.value.trim();
  summary.hidden = !summary.querySelector('p').textContent;
  paint();
  details.hidden = true;
  confirmation.hidden = false;
  start.hidden = true;
  confirmation.querySelector('h2').focus({ preventScroll: true });
  confirmation.scrollIntoView({ block: 'start' });
}
form.querySelector('[data-launch-review]').addEventListener('click', reviewDetails);
form.elements.url.addEventListener('change', normalUrl);
form.elements.url.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); void fill(); } });

// The logo is required and uploaded with the listing. The browser shrinks it to
// at most 256px first, so the request stays small whatever file is chosen.

function startOver() {
  pending = null;
  detailsOpen = false;
  fillButton.textContent = 'Continue';
  start.hidden = false;
  form.hidden = true;
  confirmation.hidden = true;
  given = {};
  draft.clear();
  form.reset();
  if (additional) updatePrice(3);
  clearLogo();
  label.textContent = additional ? 'Launch today for $5' : 'Join the free queue';
  document.querySelector('[data-draft-kept]').hidden = true;
  fillNote.textContent = '';
}
document.querySelector('[data-draft-clear]').addEventListener('click', () => { startOver(); form.elements.url.focus(); });

function clearLogo() {
  logoData = null;
  document.querySelector('[data-upload-label]').textContent = 'Upload logo';
  logoPreview.replaceChildren('+');
  logoPreview.classList.remove('has-logo');
  logoInput.required = true;
  paint();
}

function setLogo(data) {
  logoData = data;
  document.querySelector('[data-upload-label]').textContent = 'Replace logo';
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
  if (confirmation.hidden) { reviewDetails(); return; }
  if (lookOnly && !access.hidden) { message.textContent = 'This is a preview, so nothing was submitted.'; return; }
  if (!logoData) {
    editDetails();
    message.textContent = 'Add your logo to continue.';
    logoInput.focus();
    return;
  }
  const fields = Object.fromEntries(new FormData(form));
  delete fields.logoFile;
  Object.assign(fields, price.read());
  fields.logoImage = logoData;
  void busy(button, message, async () => {
    await makerSetup;
    if (maker && !(await maker.save())) { message.textContent = 'Finish your maker card first.'; return; }
    let listing = pending;
    if (!listing) {
      try {
        ({ listing } = await api('/api/listings', { auth: true, body: fields }));
      } catch (error) {
        if (error.status === 401) { requireLogin(); return; }
        throw error;
      }
      pending = listing;
      window.digivatedTrack?.('launch_submit', { launch_type: listing.extra_project ? 'extra_project' : fields.launch === 'instant' ? 'instant_launch' : listing.status === 'active' ? 'active' : 'free_queue' });
      if (listing.status === 'queued') {
        trackOnce('digivated:queue-joined:' + listing.id, 'queue_joined', { launch_type: 'free_queue' });
      }
      if (listing.status === 'active') {
        trackOnce('digivated:launch-live:' + listing.id, 'launch_live', {
          launch_type: listing.extra_project ? 'extra_project' : fields.launch === 'instant' ? 'instant_launch' : 'active',
        });
      }
    }
    draft.clear();
    if (listing.status === 'active') {
      location.assign('/p/' + listing.slug + '#share');
      return;
    }
    if (listing.extra_project && !additional) {
      pending = null;
      await render();
      message.textContent = 'Your free spots filled up. Resume this project for $5 under Your listings.';
      return;
    }
    if (fields.launch === 'instant' || listing.extra_project) {
      await buy('instant_launch', { listing: listing.id, extraProject: !!listing.extra_project });
      return;
    }
    startOver();
    pending = null;
    showDone(listing);
    await render();
    loadQueueDate();
  });
});
if (query.get('payment') === 'success') {
  message.textContent = 'Checkout complete. Your listing will go live after Stripe confirms payment.';
  // Server verification decides the purchase event, not the listing state,
  // so a slow webhook cannot lose a paid instant launch from GA.
  void trackPurchaseFromUrl(api);
}
if (query.get('payment') === 'canceled') message.textContent = 'Checkout canceled. You can resume from Your listings.';
void render();

/* ---------- After a free launch: what happens next, in the same place ---------- */

function showDone(listing) {
  const done = document.querySelector('[data-done]');
  done.querySelector('[data-done-title]').textContent = listing.name + ' is queued for ' + day(listing.queue_release_date) + '.';
  done.querySelector('[data-done-more]').onclick = () => { done.hidden = true; stage.classList.remove('is-done'); form.elements.url.focus(); };
  done.hidden = false;
  stage.classList.add('is-done');
  done.focus();
  burst(done.querySelector('.d-eyes'));
}

// Reloaded after each free submit, since that listing may have filled the day.
function loadQueueDate() {
  void api('/api/wall?view=queue', { auth: true }).then(result => {

    if (result.date) {
      form.querySelector('[data-queue-date]').textContent = 'Goes live ' + day(result.date) + '.';

    }
    paint();
  }).catch(() => {});
}
loadQueueDate();

// A product never goes up without its maker: anyone missing a photo, name or @handle adds them here first.
let maker = null;
const makerSetup = (async () => {
  const card = document.querySelector('[data-claim-profile]');
  const connection = await accountConnection({ optional:true }).catch(() => null);
  const session = await connection?.client.auth.getSession().catch(() => null);
  if (!session?.data.session) return;
  let profile, id;
  // If the profile can't be read right now, the launch still goes ahead.
  try { ({ profile, id } = await api('/api/creator-profile', { auth: true })); } catch { return; }
  if (makerReady(profile)) return;
  card.hidden = false;
  maker = makerStep(card.querySelector('form'), {
    key: 'digivated:maker-draft:' + id, profile, id,
    known: {
      name: session.data.session.user.user_metadata?.full_name || session.data.session.user.user_metadata?.name || '',
      handle: session.data.session.user.user_metadata?.user_name || '',
    },
    onSaved: saved => {
      maker = null;
      card.classList.add('is-saved');
      card.replaceChildren(
        el('img', { src: saved.photo, alt: '', width: 48, height: 48 }),
        el('div', {}, el('h2', {}, 'You’re @' + saved.handle), el('p', {}, '', el('a', { href: '/@' + saved.handle }, 'View public profile'))),
      );
    },
  });
})();
