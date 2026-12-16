import { accountData, api, busy, buy, el } from './v2-common.js';

const form = document.querySelector('[data-submit-form]');
const button = form.querySelector('[type=submit]');
const message = document.querySelector('[data-submit-message]');
const login = document.querySelector('[data-submit-login]');
const list = document.querySelector('[data-your-listings]');
const query = new URLSearchParams(location.search);
let pending;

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
  if (!user) return;
  login.hidden = true;
  list.replaceChildren(...user.listings.map(item => {
    const instant = el('button', { class: 'wall-btn', type: 'button' }, 'Instant Launch · $1.00');
    instant.addEventListener('click', () => busy(instant, message, () => buy('instant_launch', { listing: item.id })));
    return el('li', { class: 'wall-archive-row' },
      item.status === 'active' ? el('a', { href: '/p/' + item.slug }, item.name) : el('strong', {}, item.name),
      el('span', {}, item.status === 'queued' ? 'Queued for ' + item.queue_release_date + ' UTC' : 'Live'),
      item.status === 'queued' ? instant : null);
  }));
}

form.addEventListener('change', () => {
  const choice = new FormData(form).get('launch');
  button.textContent = choice === 'instant' ? 'Continue to $1.00 Checkout' : 'Join the free queue';
});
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
  form.querySelector('[data-queue-date]').textContent = 'Estimated queue release ' + date + ' UTC.';
}).catch(() => {});
