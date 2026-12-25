import { presentScore } from './v2-score-motion.js';
import { upvoteButton } from './v2-upvote.js';
import { api, busy, copyField, el, icon, number } from './v2-common.js';
import { editListing } from './listing-editor.js';
import { showBadgesFor } from './floor-badge-picker.js';

const get = selector => document.querySelector(selector);
const slug = new URLSearchParams(location.search).get('slug') || location.pathname.split('/').filter(Boolean).at(-1);
const path = '/api/wall?view=product&slug=' + encodeURIComponent(slug);
const status = get('[data-product-status]');
const reviewForm = get('[data-review-form]');
const badgeForm = get('[data-badge-form]');
let item;

// A small tap from another maker confirms the feedback is genuine; the first one earns its author +1.
function verifyButton(review) {
  const label = count => '✓ ' + (count ? 'Verified · ' + count : 'Verify');
  const button = el('button', { type: 'button', class: 'wall-verify', 'aria-pressed': String(review.verified_by_me),
    title: review.mine ? 'Other makers can verify your feedback' : 'Confirm this feedback is genuine (+1 point for its author)' }, label(review.verified));
  button.disabled = review.verified_by_me || review.mine || item?.owned;
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const result = await api('/api/reviews', { auth: true, body: { verify: review.id } });
      button.textContent = label(result.verified);
      button.setAttribute('aria-pressed', 'true');
    } catch (error) {
      button.disabled = false;
      button.title = error.message || 'Could not verify right now.';
      button.textContent = '✓ Verify';
      get('[data-review-message]').textContent = error.message || 'Could not verify right now.';
    }
  });
  return button;
}

function showReviews(reviews) {
  get('[data-reviews]').replaceChildren(...(reviews.length ? reviews.map(review => el('li', { class: 'wall-review' },
    el('strong', {}, '★ ' + review.rating + ' / 5'), el('time', { datetime: review.created_at }, review.created_at.slice(0,10)),
    verifyButton(review),
    el('p', {}, review.body))) : [el('li', { class: 'wall-note' }, 'Be the first to leave verified feedback.')]));
}

function listingStats(product) {
  return el('p', { class: 'wall-product-stats' },
    el('span', {}, el('b', {}, '#' + number(product.rank)), ' all-time'),
    el('span', {}, el('b', {}, number(product.total_points)), ' pts in play'),
    Number.isSafeInteger(product.lifetime_points) ? el('span', {}, el('b', {}, number(product.lifetime_points)), ' lifetime pts') : null,
    el('span', {}, el('b', {}, number(product.outbound_clicks)), Number(product.outbound_clicks) === 1 ? ' click' : ' clicks'));
}

// What a finished listing has, with the one thing to do for each. Only its owner sees this.
function showOwner() {
  const bar = get('[data-owner]');
  bar.hidden = !item.owned;
  if (!item.owned) return;
  const edit = () => editListing(item, saved => { Object.assign(item, saved); void render(); });
  const steps = [
    [item.logo_url, 'Logo', edit], [item.description, 'Description', edit],
    [item.badge_active, 'Badge, +30 points', () => get('#badge').scrollIntoView()],
  ].filter(([, , go], index) => index < 2 || (item.status === 'active' && go));
  const left = steps.filter(([done]) => !done).length;
  get('[data-owner-note]').textContent = left ? left + (left === 1 ? ' thing' : ' things') + ' left to finish it.' : 'Everything is filled in.';
  get('[data-owner-steps]').replaceChildren(...steps.map(([done, label, go]) => el('li', {},
    done ? el('span', { class: 'is-done' }, label) : el('button', { type: 'button', onclick: go }, 'Add ' + label.toLowerCase()))));
  get('[data-owner-edit]').onclick = edit;
}

let refreshingStats = false;
async function refreshStats() {
  if (item?.status !== 'active' || refreshingStats || document.hidden) return;
  const previous = item;
  refreshingStats = true;
  try {
    const { product } = await api(path, { auth: true });
    if (item !== previous || product?.status !== 'active' || !product.rank) return;
    get('.wall-product-stats')?.replaceWith(listingStats(product));
    if (['purchased', 'subscription', 'earned', 'badge'].some(key => previous[key] !== product[key])) {
      presentScore(product);
    }
    item = product;
  } catch {
    // Keep the last successful stats visible if a background refresh fails.
  } finally {
    refreshingStats = false;
  }
}
window.addEventListener('focus', refreshStats);
window.addEventListener('pageshow', event => { if (event.persisted) void refreshStats(); });

async function render() {
  try {
    const { product, reviews } = await api(path, { auth: true });
    item = product;
    // The server already wrote a full search title; only fill in the bare template's.
    if (/^Product\b/.test(document.title)) document.title = item.name + ' · Digivated';
    get('[data-product-heading]').replaceChildren(icon(item.name, item.logo_url), el('div', {}, el('h1', {}, item.name),
      item.rank ? listingStats(item) : null,
      item.maker?.url ? el('p', { class: 'wall-product-maker' }, 'Made by ', el('a', { href: item.maker.url }, item.maker.name)) : null));
    // An older tagline that was cut short gives way to the full sentence it came from.
    const full = (item.description || '').trim(), short = (item.tagline || '').trim();
    const intro = /(…|\.\.\.)$/.test(short) && full.length <= 240 && full.startsWith(short.replace(/(…|\.\.\.)$/, '')) ? full : short;
    status.textContent = intro;
    showOwner();
    if (item.status !== 'active') {
      status.replaceChildren('This listing is still in the free launch queue. ', el('a', { href: '/submit' }, 'Manage your listing →'));
      return;
    }
    get('[data-product-details]').hidden = false;
    // The tagline is already under the name; only a real description is worth a second read.
    get('[data-description]').textContent = item.description || '';
    get('[data-description]').hidden = !full || full === intro;
    get('[data-product-links]').replaceChildren(el('a', { class: 'wall-btn wall-primary', href: item.is_dofollow ? item.url : '/api/ref/' + item.slug,
      target: '_blank', rel: item.is_dofollow ? 'noopener' : 'nofollow noopener',
      onclick: item.is_dofollow ? () => {
        void fetch('/api/ref/' + item.slug, { redirect: 'manual', keepalive: true }).catch(() => {});
      } : undefined,
    }, 'Visit website ↗'), upvoteButton(item, { onChange: () => void refreshStats() }) || '');
    presentScore(item);
    get('[data-referral]').value = location.origin + '/api/ref/' + item.slug;
    get('[data-badge-section]').hidden = !item.owned;
    if (item.owned) showBadgesFor(get('[data-floor-badges]'), item);
    badgeForm.elements.url.value = item.badge_url || item.url;
    get('[data-badge-message]').textContent = item.badge_active ? 'Verified · +30 points active' : 'Waiting for verification';
    reviewForm.hidden = item.owned;
    showReviews(reviews);
  } catch (error) {
    status.replaceChildren(error.status === 503 ? 'Live product pages open with the Floor. ' : error.message + ' ', el('a', { href: '/' }, 'Back to the Floor →'));
  }
}

reviewForm.addEventListener('submit', event => {
  event.preventDefault();
  const fields = new FormData(reviewForm);
  void busy(reviewForm.querySelector('button'), get('[data-review-message]'), async () => {
    await api('/api/reviews', { auth: true, body: { listing: item.id, rating: Number(fields.get('rating')), body: fields.get('body') } });
    reviewForm.reset();
    get('[data-review-message]').textContent = 'Review published. +2 points awarded to your active listing.';
    showReviews((await api(path, { auth: true })).reviews);
  });
});
badgeForm.addEventListener('submit', event => {
  event.preventDefault();
  const notice = get('[data-badge-message]');
  void busy(badgeForm.querySelector('button'), notice, async () => {
    const result = await api('/api/badge/verify', { auth: true, body: { listing: item.id, url: badgeForm.elements.url.value } });
    if (result.found) await render();
    else notice.textContent = 'The Digivated link was not found on that page.';
  });
});
get('[data-copy-referral]').addEventListener('click', event => copyField(get('[data-referral]'), event.currentTarget, 'Copy link'));
void render();
