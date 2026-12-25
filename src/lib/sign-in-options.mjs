// Accounts people can sign in with. A button appears once its keys are saved in Supabase
// (Authentication, Sign In / Providers); nothing else has to change. See docs/sign-in-options.md.
// Only providers that report whether the email address is verified belong here: the server insists on it.
export const SIGN_IN_OPTIONS = [
  { id: 'google', name: 'Google' },
  { id: 'github', name: 'GitHub' },
  { id: 'twitter', name: 'X' },
  { id: 'linkedin_oidc', name: 'LinkedIn' },
  { id: 'discord', name: 'Discord' },
];

const PHOTO_HOSTS = /^(?:lh\d+\.googleusercontent\.com|avatars\.githubusercontent\.com|pbs\.twimg\.com|media\.licdn\.com|cdn\.discordapp\.com)$/;

/** The picture someone already has where they signed in, at a useful size. Empty unless it comes from one of those places. */
export function providerPhoto(metadata) {
  let url;
  try { url = new URL(String(metadata?.avatar_url || metadata?.picture || '')); } catch { return ''; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || !PHOTO_HOSTS.test(url.hostname)) return '';
  if (url.hostname.endsWith('.googleusercontent.com')) url.pathname = url.pathname.replace(/=s\d+(-c)?$/, '=s256-c');
  if (url.hostname === 'pbs.twimg.com') url.pathname = url.pathname.replace(/_normal(\.\w+)$/, '_400x400$1');
  return url.href;
}
