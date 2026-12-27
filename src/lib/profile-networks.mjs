import { brandFor, brands } from './social-brands.mjs';

export const networks = {
  instagram:'instagram.com/', youtube:'youtube.com/@', threads:'threads.net/@',
  x:'x.com/', producthunt:'producthunt.com/@', bluesky:'bsky.app/profile/',
  tiktok:'tiktok.com/@', dribbble:'dribbble.com/', behance:'behance.net/',
  reddit:'reddit.com/user/', medium:'medium.com/@', twitch:'twitch.tv/', facebook:'facebook.com/'
};

/** Networks that link with one tap: the person says yes there and we read their public name.
 *  X, GitHub and Discord go through Supabase, Bluesky and those below through server/social-oauth.mjs. */
export const ONE_TAP = ['x', 'github', 'discord', 'bluesky'];
/** One tap too, each from the moment its app's keys are in Vercel (docs/sign-in-options.md). Until then they take a name. */
export const ONE_TAP_WITH_KEY = ['instagram', 'youtube', 'tiktok', 'threads', 'producthunt', 'twitch', 'dribbble'];
/** Every network on a profile, in the order the editor shows them. */
export const SOCIALS = [...ONE_TAP, 'linkedin', 'instagram', 'youtube', 'tiktok', 'threads', 'producthunt', 'facebook', 'reddit', 'twitch', 'dribbble', 'behance', 'medium'];
/** How many of them show before "Show all". An even number fills the last line on a wide screen. */
export const FIRST_SOCIALS = 8;
/** Links kept in `socialLinks`: everything except the fields of their own (social, github, linkedin). */
export const MAX_LINKS = 13;
/** Where someone finds their own page on a network that cannot tell us their name. */
export const OWN_PAGE = { linkedin: 'https://www.linkedin.com/in/me/', youtube: 'https://www.youtube.com/profile', reddit: 'https://www.reddit.com/user/me/', facebook: 'https://www.facebook.com/me' };

const DISCORD = /^(?:discord\.com\/(?:users\/\d{15,22}|invite\/[\w-]{2,60})|discord\.gg\/[\w-]{2,60})\/?$/i;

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
    if (!brand || url.username || url.password || url.port ||
        !/^\/[^/]/.test(url.pathname) || (platform && platform !== brand.id)) return '';
    if (brand.id === 'discord' ? !DISCORD.test(url.hostname.replace(/^www\./, '') + url.pathname) : !Object.hasOwn(networks,brand.id)) return '';
    url.protocol='https:';
    url.hash='';
    url.search='';
    return url.href.length <= 300 ? url.href : '';
  } catch { return ''; }
}

/** What sits in front of the name in the box where someone types it. */
export const prefixOf = network => ({ github: 'github.com/', linkedin: 'linkedin.com/in/', discord: '' })[network] ?? networks[network] ?? '';

/** The network's plain address, shown until there is a name to show. */
export const addressOf = network => prefixOf(network).split('/')[0] || 'discord.com';

/** A typed name or a pasted address as that network's public link, or '' when it is neither. */
export function socialLink(network, value) {
  const input = String(value ?? '').trim();
  if (network !== 'github' && network !== 'linkedin') return SOCIALS.includes(network) ? profileLink(input, network) : '';
  const name = input.replace(/^@/, '');
  if (network === 'github' && /^[a-z\d](?:[a-z\d-]{0,38})$/i.test(name)) return 'https://github.com/' + name;
  if (network === 'linkedin' && /^[\p{L}\d-]{2,100}$/u.test(name)) return 'https://www.linkedin.com/in/' + encodeURIComponent(name);
  if (!input || input.length > 300 || /[\s\\]/.test(input)) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input);
    if (brandFor(url.href)?.id !== network || url.username || url.password || url.port || !/^\/[^/]/.test(url.pathname)) return '';
    url.protocol = 'https:'; url.hash = ''; url.search = '';
    if (network === 'linkedin' && url.hostname === 'linkedin.com') url.hostname = 'www.linkedin.com';
    return url.href;
  } catch { return ''; }
}

/** The name in a public link, as people write it: "@ada". Falls back to the network's own name. */
export function socialName(href) {
  const brand = brandFor(href);
  if (!brand) { try { return new URL(href).hostname.replace(/^www\./, ''); } catch { return ''; } }
  if (brand.id === 'discord') return brand.name;
  const parts = new URL(href).pathname.split('/').filter(Boolean);
  const name = ['in', 'user', 'u', 'profile', 'company', 'channel', 'c'].includes(parts[0]) && parts[1] ? parts[1] : parts[0];
  if (!name || parts[0] === 'channel') return brand.name;
  let plain = name.replace(/^@/, '');
  try { plain = decodeURIComponent(plain); } catch { /* Shown as it is written. */ }
  return ['linkedin', 'facebook'].includes(brand.id) ? plain : '@' + plain;
}

const linksOf = profile => ({
  social: String(profile?.social || ''), github: String(profile?.github || ''), linkedin: String(profile?.linkedin || ''),
  socialLinks: Array.isArray(profile?.socialLinks) ? [...profile.socialLinks] : [],
});

/** One address for each network, and whatever else the profile already shows (a second account, another site). */
export function readSocials(profile) {
  const { social, github, linkedin, socialLinks } = linksOf(profile);
  const byNetwork = {}, extra = [];
  if (github) byNetwork.github = github;
  if (linkedin) byNetwork.linkedin = linkedin;
  for (const href of [social, ...socialLinks]) {
    if (!href) continue;
    const id = brandFor(href)?.id;
    if (SOCIALS.includes(id) && !byNetwork[id]) byNetwork[id] = href;
    else if (byNetwork[id] !== href) extra.push(href);
  }
  return { byNetwork, extra };
}

/** The four link fields of a profile after setting one network, or clearing it with ''. The rest stay. */
export function putSocial(profile, network, href = '') {
  const next = linksOf(profile);
  const now = readSocials(profile).byNetwork[network];
  const wasMain = Boolean(now) && next.social === now;
  if (['github', 'linkedin'].includes(network) && !wasMain && !next.socialLinks.includes(now)) return { ...next, [network]: href };
  const at = next.socialLinks.indexOf(now);
  if (wasMain) next.social = '';
  else if (at >= 0) next.socialLinks.splice(at, 1);
  next.socialLinks = next.socialLinks.filter(link => link !== href);
  if (!href) return next;
  if (['github', 'linkedin'].includes(network)) return { ...next, [network]: href };
  if (wasMain) next.social = href;
  else if (network === 'x' && !next.social) next.social = href;
  // X is the main link. One that was there before moves in with the others.
  else if (network === 'x' && profileLink(next.social)) { next.socialLinks.unshift(profileLink(next.social)); next.social = href; }
  else next.socialLinks.splice(at >= 0 ? at : next.socialLinks.length, 0, href);
  return next;
}

/** Takes one exact address off the profile, wherever it is kept. */
export function dropSocial(profile, href) {
  const next = linksOf(profile);
  for (const field of ['social', 'github', 'linkedin']) if (next[field] === href) next[field] = '';
  next.socialLinks = next.socialLinks.filter(link => link !== href);
  return next;
}

export const networkName = id => brands[id]?.name || '';
