import { cleanListingText, overview } from '../lib/product-overview.mjs';
import { priceLabel } from '../lib/listing-price.mjs';
import { shareLaunch } from './launch-share.js';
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

// A small tap confirms a review is genuine, from another maker or from the maker of the product.
// The page says when it was the product's own maker, so readers can weigh it. The first one earns its author +1.
function verifyButton(review) {
  let count = Number(review.verified) || 0, byMe = Boolean(review.verified_by_me);
  const makers = total => `${number(total)} ${total === 1 ? 'maker' : 'makers'}`;
  const words = () => review.verified_by_maker && !byMe ? 'Confirmed by the maker' + (count > 1 ? ` and ${number(count - 1)} ${count === 2 ? 'other' : 'others'}` : '')
    : byMe ? (count > 1 ? `Confirmed by you and ${number(count - 1)} ${count === 2 ? 'other' : 'others'}` : 'Confirmed by you')
    : count ? `Confirmed by ${makers(count)}` : '';
  const note = el('span', { class: 'wall-verify-note', role: 'status' });
  const seal = el('span', { class: 'wall-verify-done' });
  seal.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path pathLength="1" d="m3 8.6 3.3 3.2L13 4.8"/></svg><span></span>';
  const line = el('div', { class: 'wall-verify' });
  const paint = () => { seal.lastChild.textContent = words(); seal.hidden = !words(); };
  paint();
  // Whoever wrote it sees where it stands, never a button that cannot work for them.
  if (review.mine) {
    if (!count) note.textContent = 'Not confirmed yet. Another maker can do that.';
    line.append(seal, note);
    return line;
  }
  const button = el('button', { type: 'button', title: 'Adds 1 point for the person who wrote it' }, 'Confirm this is genuine');
  button.hidden = byMe;
  line.append(seal, button, note);
  button.addEventListener('click', async () => {
    if (button.getAttribute('aria-disabled')) return;
    button.setAttribute('aria-disabled', 'true');
    note.replaceChildren();
    try {
      const result = await api('/api/reviews', { auth: true, body: { verify: review.id } });
      count = Math.max(1, Number(result.verified) || 0);
      byMe = true;
      paint();
      line.classList.add('is-fresh');
      // Focus moves on before the button goes, so a keyboard keeps its place.
      seal.tabIndex = -1;
      if (document.activeElement === button) seal.focus({ preventScroll: true });
      button.hidden = true;
      note.replaceChildren(el('span', { class: 'wall-sr' }, 'Thank you. This review is confirmed.'));
    } catch (error) {
      if (error.status === 401) note.replaceChildren(el('a', { href: '/login?next=' + encodeURIComponent('/p/' + slug) }, 'Sign in'), ' to confirm it.');
      else if (/^Launch a product/.test(error.message)) note.replaceChildren('Only makers with a live product can confirm. ', el('a', { href: '/submit' }, 'Launch yours'));
      else note.textContent = error.message || 'That did not go through. Please try again.';
    } finally { button.removeAttribute('aria-disabled'); }
  });
  return line;
}

function showReviews(reviews) {
  const total = reviews.length;
  const jump = get('[data-jump-reviews]');
  jump.textContent = total ? total + (total === 1 ? ' review' : ' reviews') : 'Reviews';
  jump.hidden = false;
  get('[data-reviews]').replaceChildren(...(total ? reviews.map(review => reviewItem(review, { action: verifyButton(review) }))
    : [el('li', { class: 'review-none' }, item?.owned ? 'No reviews yet. Send your link to a few makers and ask what they think.' : `Be the first to review ${item?.name || 'this'}`)]));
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
    get('[data-points-summary]').textContent = number(product.total_points);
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

// Badge emails link to #badge. The box only exists for the owner, so a maker who isn't
// signed in is told how to reach it instead of landing on a plain page.
let askedForBadge = false;
function showBadgeFor() {
  if (askedForBadge) return;
  askedForBadge = true;
  if (item.owned) requestAnimationFrame(() => get('#badge').scrollIntoView({ block: 'start' }));
  else get('.wall-product-head').append(el('p', { class: 'wall-note', role: 'status' }, `Made ${item.name}? `,
    el('a', { href: '/login?next=' + encodeURIComponent(`/p/${slug}#badge`) }, 'Sign in'), ' with the account that listed it to get your badge.'));
}

async function render() {
  try {
    const { product, reviews } = await api(path, { auth: true });
    item = product;
    // The server already wrote a full search title; only fill in the bare template's.
    if (/^Product\b/.test(document.title)) document.title = item.name + ' | Digivated';
    get('[data-product-heading]').replaceChildren(icon(item.name, item.logo_url), el('div', {}, el('h1', {}, item.name),

      item.maker?.url ? el('p', { class: 'wall-product-maker' }, el('span', {}, 'Made by ', el('a', { href: item.maker.url }, item.maker.name))) : null));
    get('[data-performance]').replaceChildren(...(item.rank ? [listingStats(item)] : []));
    // An older tagline that was cut short gives way to the full sentence it came from.
    const full = cleanListingText(item.description).trim(), short = cleanListingText(item.tagline).trim();
    const clipped = /(…|\.\.\.)$/.test(short) && full.startsWith(short.replace(/(…|\.\.\.)$/, ''));
    const sentence = full.match(/^.{12,195}?[.!?](?=\s|$)/u)?.[0];
    const intro = clipped ? (sentence || (full.length <= 240 ? full : short)) : short;
    status.textContent = intro;
    get('[data-product-price]').textContent = priceLabel(item);
    get('[data-product-price]').hidden = true;
    showOwner();
    void showContact();
    if (item.status !== 'active') {
      status.replaceChildren('This listing is still in the free launch queue. ', el('a', { href: '/submit' }, 'Manage your listing →'));
      return;
    }
    get('[data-product-details]').hidden = false;
    // The tagline is already under the name; only a real description is worth a second read.
    const description = full.startsWith(intro) ? full.slice(intro.length).replace(/^[.\s]+/, '') : full;
    get('[data-description]').textContent = description;
    get('[data-description]').hidden = !description;
    const facts = overview({ ...item, launched_at: item.launched_at || get('[data-listing-facts]').dataset.launched });
    const usage = facts.filter(([label]) => ['For', 'Try this'].includes(label));
    get('[data-usage]').replaceChildren(...usage.flatMap(([label, value]) => [
      el('h2', {}, label === 'For' ? 'Made for' : label), el('p', {}, value),
    ]));
    get('.listing-overview > h2').hidden = !description;
    get('[data-listing-facts]').replaceChildren(...facts.filter(row => !usage.includes(row)).map(([label, value]) =>
      el('div', {}, el('dt', {}, label), el('dd', {}, ...(Array.isArray(value)
        ? value.map(([name, href]) => el('a', { href }, name)) : [value])))));
    get('.listing-overview').hidden = !description && !facts.length;
    get('[data-product-links]').replaceChildren(el('a', { class: 'wall-btn wall-primary', href: item.is_dofollow ? item.url : '/api/ref/' + item.slug,
      target: '_blank', rel: item.is_dofollow ? 'noopener' : 'nofollow noopener',
      onclick: () => {
        window.digivatedTrack?.('project_site_visit', { placement: 'listing' });
        if (item.is_dofollow) void fetch('/api/ref/' + item.slug, { redirect: 'manual', keepalive: true }).catch(() => {});
      },
    }, 'Visit website ↗'), upvoteButton(item, { onChange: () => void refreshStats() }) || '');
    get('[data-product-links]').append(el('button',{type:'button',class:'wall-btn',onclick:()=>shareLaunch(item,item.owned)},'Share'));
    if (item.owned && location.hash==='#share') {
      history.replaceState(null,'',location.pathname+location.search);
      shareLaunch(item);
    }
    get('[data-points-summary]').textContent = number(item.total_points);
    presentScore(item);
    get('[data-referral]').value = location.origin + '/api/ref/' + item.slug;
    get('[data-badge-section]').hidden = !item.owned;
    if (item.owned) showBadgesFor(get('[data-floor-badges]'), item);
    badgeForm.elements.url.value = item.badge_url || item.url;
    get('[data-badge-message]').textContent = item.badge_active ? 'Verified. Your 30 points and dofollow link are active.' : 'Waiting for verification';
    if (location.hash === '#badge') showBadgeFor();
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
if (matchMedia('(max-width:900px)').matches) get('[data-launch-points]').open = false;
reviewForm.addEventListener('change', () => { get('[data-review-body]').hidden = false; });
reviewForm.addEventListener('change', event => { if (event.target.name === 'rating') roll(word, RATING_WORDS[event.target.value]); });
for (const starter of reviewForm.querySelectorAll('[data-review-starter]')) starter.addEventListener('click', () => {
  words.value = (words.value.trim() ? words.value.trimEnd() + '\n' : '') + starter.textContent + ': ';
  progress();
  words.focus();
});
const reviewDraft = keepDraft(reviewForm, 'digivated:review:' + location.pathname);
if (reviewDraft.restore()) {
  get('[data-review-body]').hidden = false;
  progress();
  const rated = Number(new FormData(reviewForm).get('rating'));
  if (rated) word.textContent = RATING_WORDS[rated];
}
reviewForm.addEventListener('submit', event => {
  event.preventDefault();
  const fields = new FormData(reviewForm);
  void busy(reviewForm.querySelector('[type=submit]'), get('[data-review-message]'), async () => {
    await api('/api/reviews', { auth: true, body: { listing: item.id, rating: Number(fields.get('rating')), body: fields.get('body'), named: true } });
    window.digivatedTrack?.('review_complete');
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
    const wasVerified = Boolean(item.badge_active);
    const result = await api('/api/badge/verify', { auth: true, body: { listing: item.id, url: badgeForm.elements.url.value } });
    if (result.found && !wasVerified) window.digivatedTrack?.('badge_verified');
    if (result.found) await render();
    else notice.textContent = 'The Digivated link was not found on that page.';
  });
});
get('[data-copy-referral]').addEventListener('click', event => copyField(get('[data-referral]'), event.currentTarget, 'Copy link'));
void render();
