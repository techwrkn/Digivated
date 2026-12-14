// One navigation, shared by the desktop sidebar and the phone drawer.
// Each entry: [href, label, icon] (icons from src/lib/line-icons.mjs).
export const primaryLinks = [
  ['/', 'Launches', 'launches'],
  ['/discover', 'Directory', 'grid'],
  ['/categories', 'Categories', 'tag'],
  ['/news', 'News', 'news'],
  ['/threads', 'Threads', 'threads'],
  ['/community', 'Community', 'community'],
  ['/tools', 'Tools', 'tools'],
];
export const workspaceLinks = [
  ['/launch', 'Submit launch', 'plus-circle'],
  ['/dashboard', 'My launches', 'folder'],
  ['/saved', 'Saved', 'bookmark'],
  ['/points', 'Feedback Points', 'award'],
];
export const moreLinks = [
  ['/how-to-launch', 'How to launch', 'rocket'],
  ['/pricing', 'Pricing', 'pricing'],
  ['/faq', 'FAQ', 'help'],
  ['/about', 'About', 'about'],
];
// Sections of the maker dashboard, shown under "My launches" while you are in it.
export const dashboardSections = [
  { href: '/dashboard', label: 'Overview', icon: 'dashboard', tab: 'projects' },
  { href: '/dashboard?tab=analytics', label: 'Analytics', icon: 'chart', tab: 'analytics' },
  { href: '/dashboard?tab=profile', label: 'Profile', icon: 'user', tab: 'profile' },
  { href: '/dashboard?tab=settings', label: 'Settings', icon: 'settings', tab: 'settings' },
];
export function isNavigationCurrent(path, href) {
  return !href.includes('?') && (
    path === href || (href !== '/' && path.startsWith(href + '/')) ||
    (href === '/discover' && (path === '/projects' || path === '/launch-template' || path.startsWith('/projects/'))) ||
    (href === '/tools' && (path.startsWith('/tools/') || path.startsWith('/resources/'))) ||
    (href === '/pricing' && ['/membership', '/products', '/promote', '/founding-members', '/checkout/success', '/checkout/canceled'].includes(path))
  );
}
// Footer shortcuts (kept short: the sidebar already lists every section).
export const footerGroups = [
  { title: 'Explore', links: [['/categories', 'Categories'], ['/projects', 'All projects'], ['/community', 'Community'], ['/pricing', 'Pricing']] },
  { title: 'Makers', links: [['/launch', 'Submit a product'], ['/how-to-launch', 'How to launch'], ['/badges', 'Embed badges'], ['/dashboard?tab=settings', 'Email settings']] },
  { title: 'Company', links: [['/about', 'About'], ['/faq', 'FAQ'], ['/about#about-contact', 'Contact'], ['/about#editorial-policy', 'Editorial policy'], ['/privacy', 'Privacy'], ['/terms', 'Terms']] },
];

// Digivated's own accounts, shown as icon-only links in the footer (brand id, link, accessible name).
export const footerSocial = [
  ['x', 'https://x.com/digivatedx', 'Digivated on X'],
  ['pinterest', 'https://www.pinterest.com/digivated/', 'Digivated on Pinterest'],
  ['producthunt', 'https://www.producthunt.com/products/digivated', 'Digivated on Product Hunt'],
];

export const socialProfiles = [
  'https://x.com/digivatedx',
  'https://www.pinterest.com/digivated/',
];
