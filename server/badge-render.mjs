import { BADGE_TEXT, badgeStyle, isCountedBadge, BADGE_WIDTH as W, BADGE_HEIGHT as H } from './badge-snippets.mjs';
import { mark as digiMark } from '../src/lib/digi.mjs';

// Pure SVG drawing for embed badges. No Node APIs, so the browser picker can
// draw exact previews without a network request.
// The current Digivated directory icon, white on its blue tile, on any badge background.
const mark = tile => `<g transform="translate(11 10)"><rect x=".5" y=".5" width="33" height="33" rx="7" fill="#2258dc" stroke="${tile}"/><g transform="translate(6.5 4)scale(.24)"><path fill="#fff" fill-rule="evenodd" d="${digiMark}"/></g></g>`;
const SANS = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";
export const BADGE_THEMES = {
  dark: { bg: '#0a0a0a', line: '#2e2e2e', dash: '', label: '#8a8a8a', name: '#f2f2f2', count: '#f2f2f2', rule: '#262626' },
  light: { bg: '#ffffff', line: '#d9d9d9', dash: '', label: '#6b6b6b', name: '#0a0a0a', count: '#0a0a0a', rule: '#e6e6e6' },
  terminal: { bg: '#050505', line: '#3a3a3a', dash: '4 3', label: '#7a7a7a', name: '#e8e8e8', count: '#e8e8e8', rule: '#2a2a2a' },
};

export function compactCount(n) {
  if (!Number.isFinite(n) || n < 0) return null;
  if (n < 1000) return String(Math.floor(n));
  if (n < 10000) return (Math.floor(n / 100) / 10).toFixed(1).replace(/\.0$/, '') + 'k';
  if (n < 1e6) return Math.floor(n / 1000) + 'k';
  return (Math.floor(n / 1e5) / 10).toFixed(1).replace(/\.0$/, '') + 'm';
}

export const MEDALS = { 1: '#e3c26b', 2: '#c3c9d1', 3: '#cf9a6b' };
const short = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).toUpperCase();

// Award variant: "#1 LAUNCH OF THE WEEK" with a medal star and the week's date.
export function renderAwardBadge(theme = 'dark', award) {
  const t = BADGE_THEMES[theme] || BADGE_THEMES.dark;
  const terminal = theme === 'terminal';
  const rank = [1, 2, 3].includes(award?.rank) ? award.rank : 1;
  const week = Number.isFinite(Date.parse(award?.week)) ? short(award.week) : '';
  const title = `#${rank} launch of the week on Digivated${week ? `, week of ${week}` : ''}`;
  const label = terminal ? `$ #${rank} of the week` : `#${rank} LAUNCH OF THE WEEK`;
  const name = terminal
    ? `<text x="54" y="39" fill="${t.name}" font-family="${MONO}" font-size="14" font-weight="700">[ DIGIVATED ]</text>`
    : `<text x="54" y="39" fill="${t.name}" font-family="${SANS}" font-size="17" font-weight="600" letter-spacing="-.3">Digivated</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}"><title>${title}</title>`
    + `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="6" fill="${t.bg}" stroke="${t.line}"${t.dash ? ` stroke-dasharray="${t.dash}"` : ''}/>`
    + mark(theme === 'light' ? '#111' : t.line)
    + `<text x="54" y="22" fill="${t.label}" font-family="${MONO}" font-size="9" letter-spacing="1.1">${label}</text>`
    + name
    + `<line x1="190.5" y1="12" x2="190.5" y2="42" stroke="${t.rule}"/>`
    + `<text x="218" y="29" text-anchor="middle" fill="${MEDALS[rank]}" font-family="${MONO}" font-size="16">★</text>`
    + (week ? `<text x="218" y="42" text-anchor="middle" fill="${t.label}" font-family="${MONO}" font-size="8.5" letter-spacing=".6">${week}</text>` : '')
    + `</svg>`;
}

// Keep the dimensions and URLs of installed image embeds. Only earned awards
// retain their original artwork. All ordinary badges show the same text as new links.
function renderCountedBadge(theme, votes) {
  const dark = theme === 'minimal-dark';
  const ink = dark ? '#ffffff' : '#111111';
  const background = dark ? '#111111' : '#ffffff';
  const count = Number.isSafeInteger(votes) && votes >= 1e9 ? '999m+' : compactCount(votes);
  const title = count === null ? 'Listed on Digivated' : `Listed on Digivated, ${count} upvotes`;
  const labelX = dark ? 48 : 14;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}"><title>${title}</title>`
    + `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="8" fill="${background}" stroke="#111111"/>`
    + (dark ? `<circle cx="25" cy="27" r="14" fill="#fff"/><g transform="translate(14.5 15.5)scale(.21)"><path fill="#2258dc" fill-rule="evenodd" d="${digiMark}"/></g>` : '')
    + `<text x="${labelX}" y="32" fill="${ink}" font-family="${SANS}" font-size="14">Listed on Digivated</text>`
    + (count === null ? '' : `<path d="M182 14v26" stroke="${dark ? '#777' : '#ccc'}"/><path d="M193 26l4-4 4 4m-4-4v11" fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><text x="206" y="32" fill="${ink}" font-family="${SANS}" font-size="12">${count}</text>`)
    + '</svg>';
}

export function renderBadge(theme = 'dark', votes) {
  if (isCountedBadge(theme)) return renderCountedBadge(theme, votes);
  const legacy = { dark: 'text', light: 'honey', terminal: 'mint' };
  const { ink, paper } = badgeStyle(Object.hasOwn(legacy, theme) ? legacy[theme] : theme);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${BADGE_TEXT}"><title>${BADGE_TEXT}</title>`
    + `<rect x="4" y="5" width="242" height="44" rx="10" fill="${paper}"/>`
    + `<text x="125" y="32" text-anchor="middle" fill="${ink}" font-family="${MONO}" font-size="15" font-weight="500">${BADGE_TEXT}</text></svg>`;
}
