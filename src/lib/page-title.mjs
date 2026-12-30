import { BRAND_VERSION, brandAssets } from '../data/brand-assets.mjs';

export const HOME_TITLE = 'Digivated | Startup Directory & Product Launches';
export const HOME_TITLE_SUFFIX = 'Startup Directory & Product Launches';
export const SOCIAL_IMAGE = `https://digivated.com${brandAssets.card.src}?v=${BRAND_VERSION}`;
export const SOCIAL_IMAGE_ALT = brandAssets.card.alt;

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
