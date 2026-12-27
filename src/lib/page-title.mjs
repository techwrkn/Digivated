export const HOME_TITLE = 'Digivated | Launch Indie Apps and AI Tools Free or for $1';
export const HOME_TITLE_SUFFIX = 'Launch Indie Apps and AI Tools Free or for $1';
export const SOCIAL_IMAGE = 'https://digivated.com/digivated-indie-product-launch-leaderboard-social-card.png?v=20261227';
export const SOCIAL_IMAGE_ALT = 'Digivated | Launch your product and climb The Floor. List free and earn points through reviews and referrals, or launch for $1 and start with 10 points.';

export function pageTitle(path, title) {
  const clean = String(title || HOME_TITLE_SUFFIX)
    .replace(/\s*[·•]\s*/g, ' | ')
    .replace(/\s+/g, ' ')
    .trim();
  if (path === '/') return HOME_TITLE;
  if (/^Digivated\s*\|/i.test(clean) || /\|\s*Digivated$/i.test(clean)) return clean;
  if (/\bDigivated\b/i.test(clean)) return clean;
  return `${clean} | Digivated`;
}
