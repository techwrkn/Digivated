// Ratings are counted in Ds: five heads, as many filled in as the score says.
import { HEAD, headSvg } from '../lib/rating.mjs';
import { ago, el } from './v2-common.js';

const row = Array.from({ length: 5 }, (_, n) => `<path fill-rule="evenodd" transform="translate(${n * 18})" d="${HEAD}"/>`).join('');
const heads = className => `<svg class="${className}" width="87" height="16" viewBox="0 0 87 16" fill="currentColor" aria-hidden="true">${row}</svg>`;

/** Five heads filled to a score, with words beside them when there are any. */
export function ratingMarks(value, words = '') {
  const score = Math.max(0, Math.min(5, Number(value) || 0));
  const marks = el('span', { class: 'rating-marks', role: 'img', 'aria-label': `${score} out of 5` });
  marks.innerHTML = heads('is-base') + `<i style="width:${((Math.floor(score) * 18 + (score % 1) * 15) / 87 * 100).toFixed(1)}%">${heads('is-on')}</i>`;
  return el('span', { class: 'rating' }, marks, words ? el('span', { class: 'rating-words' }, words) : null);
}

/** One review: who wrote it, the score, what they said and what follows. */
export function reviewItem(review, { product = false, action = null } = {}) {
  const author = review.author, name = author?.name || 'A verified maker';
  const face = el('span', { class: 'people-avatar', 'aria-hidden': 'true' }, author ? name.slice(0, 1).toUpperCase() : '');
  if (!author) face.innerHTML = headSvg;
  else if (author.logo_url && author.logo_url !== '/community-avatar.svg') face.append(el('img', { src: author.logo_url, alt: '', loading: 'lazy', onerror: event => event.target.remove() }));
  return el('li', { class: 'review' }, face, el('div', {},
    el('p', { class: 'review-by' }, author?.url ? el('a', { href: author.url }, name) : el('strong', {}, name),
      product && review.product ? el('span', {}, 'on ', el('a', { href: '/p/' + encodeURIComponent(review.product.slug) + '#reviews' }, review.product.name)) : null,
      el('time', { datetime: review.created_at, title: review.created_at.slice(0, 10) }, ago(review.created_at))),
    ratingMarks(review.rating), el('p', { class: 'review-body' }, review.body), action));
}
