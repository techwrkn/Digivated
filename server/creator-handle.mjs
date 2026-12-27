import { brandFor } from '../src/lib/social-brands.mjs';
import { MAX_LINKS, profileLink } from '../src/lib/profile-networks.mjs';

const handleKey = handle => `digivated:creator:handle:${handle}`;

// Claim `next` for one account and release the one it held before. Atomic, so two people cannot take the same handle.
const CLAIM = `local owner=redis.call('GET',KEYS[1])
if owner and owner~=ARGV[1] then return 0 end
redis.call('SET',KEYS[1],ARGV[1])
if KEYS[2]~=KEYS[1] and redis.call('GET',KEYS[2])==ARGV[1] then redis.call('DEL',KEYS[2]) end
return 1`;

export async function claimHandle(redis, accountId, next, previous = '') {
  const result = await redis(['EVAL', CLAIM, 2, handleKey(next), handleKey(previous || next), accountId]);
  return Number(result) === 1;
}

export async function handleOwner(redis, handle) {
  const owner = await redis(['GET', handleKey(handle)]);
  return typeof owner === 'string' && owner ? owner : null;
}

// Socials people can add with just their @name. Everything else is entered as a link in the dashboard.
export const QUICK_SOCIALS = ['x', 'instagram', 'youtube', 'tiktok', 'github'];
const NAME = /^@?[A-Za-z0-9_.-]{1,39}$/;

function quickLink(platform, value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if (platform === 'github') {
    if (/^@?[A-Za-z0-9-]{1,39}$/.test(text)) return 'https://github.com/' + text.replace(/^@/, '');
    const link = /^(?:https?:\/\/)?(?:www\.)?github\.com\/[A-Za-z0-9-]{1,39}\/?$/i.exec(text);
    return link ? 'https://github.com/' + text.replace(/^.*github\.com\//i, '').replace(/\/$/, '') : '';
  }
  return NAME.test(text) || /^(?:https?:\/\/)?[\w.-]+\.[a-z]{2,}\//i.test(text) ? profileLink(text, platform) : '';
}

/**
 * Apply the socials a person typed as @names on top of what their profile already holds.
 * Only the platforms present in `socials` change; an empty value removes that platform's link.
 * X is the primary social, the rest go in the extra links.
 */
export function mergeSocials(before = {}, socials = {}) {
  if (socials === null || typeof socials !== 'object' || Array.isArray(socials)) return { error: 'Check your socials.' };
  let social = String(before.social || '');
  let github = String(before.github || '');
  let links = Array.isArray(before.socialLinks) ? [...before.socialLinks] : [];
  for (const platform of QUICK_SOCIALS) {
    if (!Object.hasOwn(socials, platform)) continue;
    const link = quickLink(platform, socials[platform]);
    if (String(socials[platform] ?? '').trim() && !link) return { error: `Check your ${brandFor(`https://${platform}.com/`)?.name || platform} handle.` };
    if (platform === 'github') { github = link; continue; }
    const owns = href => brandFor(href)?.id === platform;
    links = links.filter(href => !owns(href));
    if (platform === 'x') {
      if (social && !owns(social) && !links.includes(social)) links.unshift(social);
      social = link;
    } else {
      if (owns(social)) social = '';
      if (link) links.push(link);
    }
  }
  links = [...new Set(links)].filter(href => href !== social);
  if (links.length > MAX_LINKS) return { error: 'Your profile has too many links. Remove one first.' };
  return { social, github, socialLinks: links };
}
