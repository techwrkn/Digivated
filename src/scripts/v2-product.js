import { keepDraft } from './keep-draft.js';
import { presentScore } from './v2-score-motion.js';
import { upvoteButton } from './v2-upvote.js';
import { api, busy, copyField, el, icon, number } from './v2-common.js';
import { editListing } from './listing-editor.js';
import { showBadgesFor } from './floor-badge-picker.js';
import { RATING_WORDS } from '../lib/rating.mjs';
import { ratingMarks, reviewItem } from './rating.js';
import { channelsOf, reachOut } from './reach-out.js';
import { roll } from './text-motion.js';

const get = selector => document.querySelector(selector);
const slug = new URLSearchParams(location.search).get('slug') || location.pathname.split('/').filter(Boolean).at(-1);
const path = '/api/wall?view=product&slug=' + encodeURIComponent(slug);
const status = get('[data-product-status]');
const reviewForm = get('[data-review-form]');
const badgeForm = get('[data-badge-form]');
let item;

// A small tap from another maker confirms the feedback is genuine; the first one earns its author +1.
function verifyButton(review) {
  const label = count => count ? `Confirmed by ${count} ${count === 1 ? 'maker' : 'makers'}` : 'Confirm this is genuine';
  const button = el('button', { type: 'button', class: 'wall-verify', 'aria-pressed': String(review.verified_by_me),
    title: review.mine ? 'Other makers can confirm your feedback' : 'Confirm this feedback is genuine (+1 point for its author)' }, label(review.verified));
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
      button.textContent = label(review.verified);
      get('[data-review-message]').textContent = error.message || 'Could not verify right now.';
    }
  });
  return button;
}

function showReviews(reviews) {
  const total = reviews.length;
  get('[data-reviews]').replaceChildren(...(total ? reviews.map(review => reviewItem(review, { action: verifyButton(review) }))
    : [el('li', { class: 'review-none' }, item?.owned ? 'No reviews yet. Send your link to a few makers and ask what they think.' : `Nobody has reviewed ${item?.name || 'this'} yet. Yours would be the first.`)]));
  get('[data-review-score]').replaceChildren(...(total ? [ratingMarks(reviews.reduce((sum, review) => sum + review.rating, 0) / total,
    `${(reviews.reduce((sum, review) => sum + review.rating, 0) / total).toFixed(1)} from ${total} ${total === 1 ? 'review' : 'reviews'}`)] : []));
}

// "Contact the maker" appears once we know they shared a way to be reached.
let contactFor;
async function showContact() {
  const maker = item.maker;
  if (!maker?.id || item.owned || contactFor === maker.id) return;
  contactFor = maker.id;
  const { profile } = await api('/api/creator-profile?id=' + encodeURIComponent(maker.id)).catch(() => ({}));
  if (!profile || !channelsOf(profile).length) return;
  get('.wall-product-maker')?.append(el('button', { type: 'button', class: 'wall-text-btn', onclick: () => reachOut({ ...profile, id: maker.id, product: item.name }, { profile }) }, 'Contact the maker'));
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
    if (/^Product\b/.test(document.title)) document.title = item.name + ' | Digivated';
    get('[data-product-heading]').replaceChildren(icon(item.name, item.logo_url), el('div', {}, el('h1', {}, item.name),
      item.rank ? listingStats(item) : null,
      item.maker?.url ? el('p', { class: 'wall-product-maker' }, el('span', {}, 'Made by ', el('a', { href: item.maker.url }, item.maker.name))) : null));
    // An older tagline that was cut short gives way to the full sentence it came from.
    const full = (item.description || '').trim(), short = (item.tagline || '').trim();
    const intro = /(…|\.\.\.)$/.test(short) && full.length <= 240 && full.startsWith(short.replace(/(…|\.\.\.)$/, '')) ? full : short;
    status.textContent = intro;
    showOwner();
    void showContact();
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
    get('[data-badge-message]').textContent = item.badge_active ? 'Verified. 30 points are active.' : 'Waiting for verification';
    reviewForm.hidden = item.owned;
    showReviews(reviews);
  } catch (error) {
    status.replaceChildren(error.status === 503 ? 'Live product pages open with the Floor. ' : error.message + ' ', el('a', { href: '/' }, 'Back to the Floor →'));
  }
}

// The review form answers back: the score in words, openers for a blank page, and how much is left to write.
const word = get('[data-review-word]'), words = reviewForm.elements.body, need = words.minLength;
const progress = () => get('[data-review-fill]').style.setProperty('--fill', Math.min(1, words.value.trim().length / need));
words.addEventListener('input', progress);
reviewForm.addEventListener('change', event => { if (event.target.name === 'rating') roll(word, RATING_WORDS[event.target.value]); });
for (const starter of reviewForm.querySelectorAll('[data-review-starter]')) starter.addEventListener('click', () => {
  words.value = (words.value.trim() ? words.value.trimEnd() + '\n' : '') + starter.textContent + ': ';
  progress();
  words.focus();
});
const reviewDraft = keepDraft(reviewForm, 'digivated:review:' + location.pathname);
if (reviewDraft.restore()) {
  progress();
  const rated = Number(new FormData(reviewForm).get('rating'));
  if (rated) word.textContent = RATING_WORDS[rated];
}
reviewForm.addEventListener('submit', event => {
  event.preventDefault();
  const fields = new FormData(reviewForm);
  void busy(reviewForm.querySelector('[type=submit]'), get('[data-review-message]'), async () => {
    await api('/api/reviews', { auth: true, body: { listing: item.id, rating: Number(fields.get('rating')), body: fields.get('body'), named: true } });
    reviewDraft.clear();
    reviewForm.reset();
    progress();
    roll(word, 'Thank you');
    get('[data-review-message]').textContent = 'Your review is live, and your listing earned 2 points.';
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
