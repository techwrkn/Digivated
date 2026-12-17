// Public @handles. One per account, lowercase letters, numbers and underscores.
// Shared by the sign-up form, the dashboard and the server so every place applies the same rule.
export const HANDLE_PATTERN = /^[a-z0-9_]{3,20}$/;

// Names that would collide with site pages or read as official accounts.
export const RESERVED_HANDLES = new Set([
  'admin', 'administrator', 'digivated', 'techwrk', 'support', 'help', 'staff', 'team', 'official', 'root', 'system',
  'api', 'app', 'www', 'mail', 'email', 'login', 'logout', 'signin', 'signup', 'account', 'dashboard', 'settings',
  'creator', 'creators', 'maker', 'makers', 'profile', 'people', 'community', 'threads', 'news', 'tools', 'daily',
  'wall', 'pricing', 'submit', 'launch', 'badges', 'about', 'faq', 'privacy', 'terms', 'null', 'undefined', 'anonymous',
  'everyone', 'here', 'me', 'you',
]);

export const normalizeHandle = value => String(value ?? '').trim().replace(/^@+/, '').toLowerCase();

/** The reason a handle cannot be used, or an empty string when its shape is fine. */
export function handleProblem(handle) {
  if (!handle) return 'Choose a handle.';
  if (handle.length < 3) return 'Use at least 3 characters.';
  if (handle.length > 20) return 'Use 20 characters or fewer.';
  if (!HANDLE_PATTERN.test(handle)) return 'Use letters, numbers and underscores only.';
  if (RESERVED_HANDLES.has(handle) || /^maker_?[0-9a-f]{8}$/.test(handle)) return 'That handle is reserved.';
  return '';
}
