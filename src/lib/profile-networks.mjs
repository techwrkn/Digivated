import { brandFor } from './social-brands.mjs';

export const networks = {
  instagram:'instagram.com/', youtube:'youtube.com/@', threads:'threads.net/@',
  x:'x.com/', producthunt:'producthunt.com/@', bluesky:'bsky.app/profile/',
  tiktok:'tiktok.com/@', dribbble:'dribbble.com/', behance:'behance.net/',
  reddit:'reddit.com/user/', medium:'medium.com/@', twitch:'twitch.tv/'
};

export function profileLink(value, platform = '') {
  if (typeof value !== 'string') return '';
  let input = value.trim();
  if (!input || input.length > 300 || /[\s\\]/.test(input)) return '';
  if (Object.hasOwn(networks,platform) && /^@?[\w.-]+$/.test(input)) {
    input = networks[platform] + input.replace(/^@/,'');
  }
  try {
    const url = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input);
    const brand = brandFor(url.href);
    if (!brand || !Object.hasOwn(networks,brand.id) || url.username || url.password || url.port ||
        !/^\/[^/]/.test(url.pathname) || (platform && platform !== brand.id)) return '';
    url.protocol='https:';
    url.hash='';
    url.search='';
    return url.href.length <= 300 ? url.href : '';
  } catch { return ''; }
}
