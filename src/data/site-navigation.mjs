// Shared by the desktop rail and the phone drawer.
export const primaryLinks = [
  ['/', 'Home'],
  ['/discover', 'Directory'],
  ['/news', 'News'],
  ['/threads', 'Threads'],
  ['/community', 'Community'],
];
export const workspaceLinks = [
  ['/dashboard', 'Dashboard'],
  ['/saved', 'Saved items'],
  ['/points', 'Feedback Points'],
];
export const moreLinks = [
  ['/tools', 'Tools'],
  ['/how-to-launch', 'How to launch'],
  ['/pricing', 'Pricing'],
  ['/faq', 'FAQ'],
];
export function isNavigationCurrent(path, href) {
  return !href.includes('?') && (
    path === href || (href !== '/' && path.startsWith(href + '/')) ||
    (href === '/discover' && (path === '/categories' || path.startsWith('/categories/') || path === '/projects' || path === '/launch-template' || path.startsWith('/projects/'))) ||
    (href === '/tools' && path.startsWith('/tools/')) ||
    (href === '/pricing' && ['/membership', '/products', '/promote', '/founding-members'].includes(path))
  );
}
// Essential footer shortcuts.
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
