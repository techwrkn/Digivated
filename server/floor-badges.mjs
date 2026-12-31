import { FIND_US, LINE_GLYPHS, ON_DIGIVATED, RANK_GLYPHS, WORDMARK } from './floor-badge-art.mjs';
import { listingUrl } from './badge-snippets.mjs';
import { mark, lockup } from '../src/lib/digi.mjs';
const INK = '#131928', PAPER = '#f3f5f8';
const accent = ink => ink === INK ? '#2258dc' : '#98b7ff';

// The embed badges for products on The Floor. Pure drawing with no Node APIs, so the
// Embed badge page, the product page and the image route all show the same artwork.
// Older image badges (?theme=…) are drawn by badge-render.mjs and stay as they were.
export const FLOOR_BADGES = [
  { key: 'rank', label: 'Rank', note: 'Your live rank beside Digi' },
  { key: 'eyes', label: 'Eyes', note: 'Animated logo without a rank' },
  { key: 'climb', label: 'Climb', note: 'Your live rank, on the way up' },
  { key: 'text', label: 'Text', note: 'A plain link in your site’s style' },
];
export const FLOOR_BADGE_TEXT = 'Find us on Digivated';
export const FLOOR_BADGE_HEIGHT = { rank: 30, eyes: 30, climb: 46 };

const round = value => Math.round(value * 100) / 100;
const validRank = rank => Number.isSafeInteger(rank) && rank > 0;

/** "rank-dark-still" → { style, dark, still }. Anything unknown becomes the badge that needs no rank. */
export function floorBadgeStyle(value) {
  const [style, ...flags] = String(value).split('-');
  const known = Object.hasOwn(FLOOR_BADGE_HEIGHT, style);
  return { style: known ? style : 'eyes', dark: flags.includes('dark'), still: flags.includes('still') };
}
const styleKey = ({ style, dark, still }) => style + (dark ? '-dark' : '') + (still ? '-still' : '');

function line(glyphs, text, x, y) {
  let at = x;
  let marks = '';
  for (const character of text) {
    const [d, width] = glyphs[character];
    marks += `<path transform="translate(${round(at)} ${y})" d="${d}"/>`;
    at += width;
  }
  return { marks, end: at };
}
const measure = (glyphs, text) => [...text].reduce((sum, character) => sum + glyphs[character][1], 0);

// Retain the original intrinsic widths for sites that reserve space for these images.
const nameWidth = 19.2 + 2.4 + WORDMARK[1];
const brand = (ink, x, y, scale) => `<g transform="translate(${x} ${y})scale(${scale})">${lockup(accent(ink), ink)}</g>`;

// The numbers just behind this rank, so the badge rolls up to it. Only ranks with the same number of digits fit the D.
export function rankSteps(rank) {
  const digits = String(rank).length;
  const steps = [3, 2, 1].map(ahead => rank + ahead).filter(value => String(value).length === digits);
  return [rank, ...steps, rank];
}

function rankBadge(rank, ink, paper, still) {
  const hash = RANK_GLYPHS['#'][1] + .6;
  const digits = measure(RANK_GLYPHS, String(rank));
  const width = Math.max(27, hash + digits + 16.5);
  const x = (width - hash - digits) / 2;
  const baseline = 21.05;
  const row = (value, offset) => line(RANK_GLYPHS, String(value), x + hash + (digits - measure(RANK_GLYPHS, String(value))) / 2, baseline + offset).marks;
  const steps = still ? [rank] : rankSteps(rank);
  const numbers = steps.map((value, index) => row(value, index * 26)).join('');
  return {
    width: nameWidth + width, height: 38,
    css: still ? '' : `.n{animation:n 6s cubic-bezier(.65,0,.2,1) infinite}@keyframes n{0%,86%{transform:translateY(0)}100%{transform:translateY(${-26 * (steps.length - 1)}px)}}`,
    body: `<rect y="6" width="${width}" height="26" rx="8" fill="${ink}"/><clipPath id="d"><rect width="${width}" height="26" y="2"/></clipPath><g transform="translate(0 4)">`
      + `<g fill="${paper}" clip-path="url(#d)">${line(RANK_GLYPHS, '#', x, baseline).marks}<g class="n">${numbers}</g></g>`
      + `</g>` + brand(ink, width + 3, 4, .027),
  };
}

function eyesBadge(ink, still) {
  return {
    width: nameWidth + 25.4, height: 38,
    css: still ? '' : '.digi path:first-child{animation:lift 4s ease-in-out infinite}@keyframes lift{0%,65%,100%{translate:0 0}80%{translate:0 -2px}}',
    body: '<g class="digi">' + brand(ink, 0, 1.5, .032) + '</g>',
  };
}

function climbBadge(rank, ink, still) {
  let words;
  let end;
  if (validRank(rank)) {
    const number = line(LINE_GLYPHS, '#' + rank, 19, 34.9);
    words = number.marks + `<path transform="translate(${round(number.end)} 34.9)" d="${ON_DIGIVATED[0]}"/>`;
    end = number.end + ON_DIGIVATED[1];
  } else {
    words = `<path transform="translate(19 34.9)" d="${FIND_US[0]}"/>`;
    end = 19 + FIND_US[1];
  }
  const at = offset => round(end + offset);
  return {
    width: end + 33, height: 50,
    css: still ? '' : '.l{animation:l 6s cubic-bezier(.6,0,.2,1) infinite}.t{animation:t 6s cubic-bezier(.6,0,.3,1) infinite}'
      + '@keyframes l{0%,80%{stroke-dashoffset:0}87%{stroke-dashoffset:-1.05}87.01%{stroke-dashoffset:1.05}100%{stroke-dashoffset:0}}'
      + '@keyframes t{0%,80%{transform:none;opacity:1}87%{transform:translate(4px,-24px);opacity:1}87.01%,88%{transform:translate(-4px,24px);opacity:0}100%{transform:none;opacity:1}}',
    body: `<g fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">`
      + `<path class="l" pathLength="1" stroke-dasharray="1 2" d="M${at(-8)} 13H18A16.5 16.5 0 0 0 18 46H${at(0)}C${at(13)} 46 ${at(19)} 36 ${at(21.6)} 23"/></g>`
      + `<g class="t"><g transform="translate(${at(11)} 0)scale(.19)"><path fill-rule="evenodd" fill="${accent(ink)}" d="${mark}"/></g></g><g fill="${ink}">${words}</g>`,
  };
}

/** Without a rank (not live yet, or the lookup failed) the badge still reads as a finished Digivated badge. */
export function renderFloorBadge({ style, dark = false, still = false } = {}, rank = null) {
  const [ink, paper] = dark ? [PAPER, INK] : [INK, PAPER];
  const ranked = validRank(rank);
  const drawing = style === 'climb' ? climbBadge(rank, ink, still)
    : style === 'rank' && ranked ? rankBadge(rank, ink, paper, still) : eyesBadge(ink, still);
  const title = ranked && style !== 'eyes' ? `#${rank} on Digivated` : FLOOR_BADGE_TEXT;
  const height = FLOOR_BADGE_HEIGHT[style === 'climb' ? 'climb' : 'rank'];
  const scale = height / drawing.height;
  const width = Math.ceil(drawing.width * scale);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${round(width / scale)} ${drawing.height}" role="img" aria-label="${title}"><title>${title}</title>`
    + (drawing.css ? `<style>${drawing.css}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>` : '')
    + drawing.body + '</svg>';
}
export const floorBadgePreview = (choice, rank) => 'data:image/svg+xml,' + encodeURIComponent(renderFloorBadge(choice, rank));

export const floorListingUrl = slug => `https://digivated.com/p/${encodeURIComponent(slug)}`;
export const floorBadgeUrl = (slug, choice) => `https://digivated.com/badge/${encodeURIComponent(slug)}.svg?style=${styleKey(choice)}`;

const badgeInside = (name, choice) => choice.style === 'text' ? FLOOR_BADGE_TEXT
  : `<img src="${floorBadgeUrl(name, choice)}" alt="${FLOOR_BADGE_TEXT}" height="${FLOOR_BADGE_HEIGHT[choice.style]}">`;

/** One real link to the listing, which is what the daily check looks for. The image inside is decoration. */
export const floorBadgeSnippet = (slug, choice = { style: 'text' }) =>
  `<a href="${floorListingUrl(slug)}">${badgeInside(slug, choice)}</a>`;

/** The same badges for a project that isn't on The Floor. Its own check looks for this link and project ID. */
export function directoryBadgeSnippet(id, choice = { style: 'text' }) {
  const safeId = encodeURIComponent(id);
  return `<a href="${listingUrl(safeId)}" data-digivated-project="${safeId}">${badgeInside(id, choice)}</a>`;
}
