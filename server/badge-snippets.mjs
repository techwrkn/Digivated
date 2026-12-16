// Embed one real, crawlable link. The plain version inherits the host site's typography.
export const BADGE_TEXT = '[ listed on Digivated ]';
export const BADGE_STYLES = [
  { key: 'text', label: 'Plain', note: 'Matches your site', ink: '#423434', paper: '#faf6f0' },
];
// Keep old image themes rendering for sites that already installed them.
const LEGACY_BADGE_STYLES = [
  { key: 'honey', label: 'Honey', note: 'Warm amber', ink: '#854017', paper: '#ffedcf' },
  { key: 'mint', label: 'Mint', note: 'Soft green', ink: '#195a46', paper: '#def4e9' },
  { key: 'iris', label: 'Iris', note: 'Quiet lilac', ink: '#514384', paper: '#ede9ff' },
];
export const COUNTED_BADGE_STYLES = [
  { key: 'minimal-light', label: 'White', note: 'With upvote counter', paper: '#ffffff' },
  { key: 'minimal-dark', label: 'Black', note: 'Logo and upvote counter', paper: '#111111' },
];
export const isCountedBadge = key => COUNTED_BADGE_STYLES.some(style => style.key === key);

export const badgeStyle = key => [...BADGE_STYLES, ...LEGACY_BADGE_STYLES].find(s => s.key === key) || BADGE_STYLES[0];
export const badgeCss = style => style.key === 'text' ? '' :
  `color:${style.ink};background:${style.paper};display:inline-block;padding:5px 10px;border-radius:7px;font:500 13px/1.5 ui-monospace,monospace;text-decoration:none`;
// Keep the preview faithful under Digivated’s global theme without forcing styles on other sites.
export const badgePreviewCss = style => badgeCss(style).replace(/[^;]+/g, '$& !important');
export const BADGE_WIDTH = 250;
export const BADGE_HEIGHT = 54;
export const listingUrl = id => `https://digivated.com/projects/listing/${id}`;
export const badgeImageUrl = (id, style = 'dark', origin = 'https://digivated.com') =>
  `${origin}/badge/${encodeURIComponent(id)}?theme=${style}`;

export function badgeSnippet(id, style = 'text') {
  if (isCountedBadge(style)) {
    const safeId = encodeURIComponent(id);
    return `<a href="${listingUrl(safeId)}" data-digivated-project="${safeId}"><img src="${badgeImageUrl(id, style)}" alt="Listed on Digivated" width="${BADGE_WIDTH}" height="${BADGE_HEIGHT}"></a>`;
  }

  const css = badgeCss(badgeStyle(style));
  return `<a href="${listingUrl(id)}" data-digivated-project="${id}"${css ? ` style="${css}"` : ''}>${BADGE_TEXT}</a>`;
}

export const badgeSnippets = id => Object.fromEntries(BADGE_STYLES.map(s => [s.key, badgeSnippet(id, s.key)]));

// Weekly podium badge: same anchor (so it also verifies), award image. The
// server only draws the award for a place the project really earned.
export const awardImageUrl = (id, style = 'dark', origin = 'https://digivated.com') =>
  `${origin}/badge/${encodeURIComponent(id)}?theme=${style}&award=week`;
export function awardBadgeSnippet(id, style = 'dark') {
  const theme = ['dark', 'light', 'terminal'].includes(style) ? style : 'dark';
  return `<a href="${listingUrl(id)}" data-digivated-project="${id}" target="_blank" rel="noopener">\n  <img src="${awardImageUrl(id, theme)}" alt="Top launch of the week on Digivated" width="${BADGE_WIDTH}" height="${BADGE_HEIGHT}">\n</a>`;
}
