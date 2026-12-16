import { accountData, api, busy, buy, el, money, number } from './v2-common.js';

const form = document.querySelector('[data-submit-form]');
const button = form.querySelector('[type=submit]');
const message = document.querySelector('[data-submit-message]');
const login = document.querySelector('[data-submit-login]');
const list = document.querySelector('[data-your-listings]');
const query = new URLSearchParams(location.search);
const plan = document.querySelector('[data-climb-plan]');
const BOOST_KEY = 'digivated:climb-boost';
let pending;

// The Wall's calculator passes the extra points needed for the chosen rank.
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
    plan.replaceChildren(el('b', {}, 'Your climb · ' + money(100 + extra * 10)),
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
  const user = await accountData({ refresh: true });
  if (!user) { login.hidden = false; return; }
  login.hidden = true;
  document.querySelector('[data-listings-section]').hidden = !user.listings.length;
  const extra = plannedBoost();
  list.replaceChildren(...user.listings.map(item => {
    const instant = el('button', { class: 'wall-btn', type: 'button' }, 'Instant Launch · $1.00');
    instant.addEventListener('click', () => busy(instant, message, () => buy('instant_launch', { listing: item.id })));
    const boost = el('button', { class: 'wall-btn wall-primary', type: 'button' }, 'Add ' + number(extra) + ' pts · ' + money(extra * 10));
    boost.addEventListener('click', () => busy(boost, message, async () => {
      try { sessionStorage.removeItem(BOOST_KEY); } catch { /* Ignore. */ }
      await buy('boost', { listing: item.id, points: extra });
    }));
    return el('li', { class: 'wall-archive-row' },
      item.status === 'active' ? el('a', { href: '/p/' + item.slug }, item.name) : el('strong', {}, item.name),
      el('span', { class: 'wall-chip' + (item.status === 'active' ? ' is-live' : '') }, item.status === 'queued' ? 'Queued · ' + item.queue_release_date + ' UTC' : 'Live · ' + number(item.total_points) + ' pts'),
      item.status === 'queued' ? instant : item.status === 'active' && extra ? boost : null);
  }));
}

form.addEventListener('change', () => {
  const choice = new FormData(form).get('launch');
  button.textContent = choice === 'instant' ? 'Continue to $1.00 Checkout' : 'Join the free queue';
  showPlan();
});
showPlan();
form.addEventListener('submit', event => {
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(form));
  void busy(button, message, async () => {
    let listing = pending;
    if (!listing) {
      ({ listing } = await api('/api/listings', { auth: true, body: fields }));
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
    message.textContent = listing.name + ' is queued for ' + listing.queue_release_date + ' UTC.';
    form.reset();
    button.textContent = 'Join the free queue';
    pending = null;
    await render();
  });
});
if (query.get('payment') === 'success') message.textContent = 'Checkout complete. Your listing will go live after Stripe confirms payment.';
if (query.get('payment') === 'canceled') message.textContent = 'Checkout canceled. You can resume from Your listings.';
void render();

void api('/api/wall?view=queue').then(({date}) => {
  form.querySelector('[data-queue-date]').textContent = 'Next free release ' + date + ' UTC.';
}).catch(() => {});
