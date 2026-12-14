import { contactEmail } from './contact.mjs';
export const SITE = 'https://digivated.com';
const ORG_ID = `${SITE}/#organization`;
const SITE_ID = `${SITE}/#website`;
const brandImage = `${SITE}/digivated-logo-transparent.png`;

export const sectionNames = {
  '/threads': 'Threads',
  '/threads/new': 'Start a thread',
  '/discover': 'Directory',
  '/tools': 'Tools',
  '/products': 'Pro',
  '/launch': 'Submit launch',
  '/pricing': 'Pricing',
  '/points': 'Feedback Points',
  '/dashboard': 'My launches',
  '/login': 'Log in',
  '/promote': 'Pro',
  '/about': 'About',
  '/faq': 'FAQ',
  '/how-to-launch': 'How to launch',
  '/privacy': 'Privacy & Data',
  '/terms': 'Terms of Use',
};

export function breadcrumbItems(path, currentName, canonicalUrl) {
  const items = [{ name: 'Home', item: `${SITE}/` }];
  if (path === '/') return items;
  if (path.startsWith('/projects/') || path === '/launch-template') items.push({ name: 'Projects', item: `${SITE}/discover` });
  if (path.startsWith('/categories/') || path === '/category-template') items.push({ name: 'Categories', item: `${SITE}/categories` });
  if (path.startsWith('/tools/') && path !== '/tools') items.push({ name: 'Tools', item: `${SITE}/tools` });
  if (path.startsWith('/resources/')) items.push({ name: 'Tools', item: `${SITE}/tools` });
  if (path.startsWith('/threads/') && path !== '/threads') items.push({ name: 'Threads', item: `${SITE}/threads` });
  items.push({ name: currentName, item: canonicalUrl });
  return items;
}

// Sitewide JSON-LD. FAQ text must be the same sentences shown on the page.
export function siteSchema({
  path = '/',
  title = 'Digivated',
  description = '',
  canonicalUrl = `${SITE}/`,
  pageType = 'WebPage',
  breadcrumb = title,
  showBreadcrumb = false,
  faq = [],
  socialProfiles = [],
  accessible = true,
} = {}) {
  const crumbs = showBreadcrumb ? breadcrumbItems(path, breadcrumb, canonicalUrl) : [];
  const faqId = `${canonicalUrl}#faq`;
  const webpage = {
    '@type': pageType,
    '@id': `${canonicalUrl}#webpage`,
    name: title,
    url: canonicalUrl,
    description,
    isPartOf: { '@type': 'WebSite', '@id': SITE_ID },
    publisher: { '@type': 'Organization', '@id': ORG_ID },
    author: { '@type': 'Organization', '@id': ORG_ID },
    inLanguage: 'en',
    ...(accessible ? { isAccessibleForFree: true } : {}),
    ...(path === '/' ? { primaryImageOfPage: { '@type': 'ImageObject', contentUrl: brandImage, width: 1254, height: 1254 } } : {}),
    ...(crumbs.length > 1 ? { breadcrumb: { '@id': `${canonicalUrl}#breadcrumb` } } : {}),
    ...(faq.length ? { mainEntity: { '@id': faqId } } : {}),
  };
  const graph = [
    {
      '@type': 'Organization',
      '@id': ORG_ID,
      name: 'Digivated',
      alternateName: ['Digivated.com', 'digivated'],
      url: `${SITE}/`,
      logo: brandImage,
      description: 'Digivated is a launch site and directory for products from independent makers, with instant and scheduled launches on every plan.',
      email: contactEmail,
      sameAs: [...socialProfiles, 'https://www.producthunt.com/products/digivated'],
      contactPoint: [{
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: contactEmail,
        url: `${SITE}/about#about-contact`,
      }],
    },
    {
      '@type': 'WebSite',
      '@id': SITE_ID,
      name: 'Digivated',
      alternateName: 'Digivated.com',
      url: `${SITE}/`,
      description: 'Discover independent projects, give feedback, and share what you are building.',
      publisher: { '@type': 'Organization', '@id': ORG_ID },
      inLanguage: 'en',
      potentialAction: {
        '@type': 'SearchAction',
        target: { '@type': 'EntryPoint', urlTemplate: `${SITE}/discover?q={search_term_string}` },
        'query-input': 'required name=search_term_string',
      },
    },
    webpage,
  ];
  if (crumbs.length > 1) {
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': `${canonicalUrl}#breadcrumb`,
      itemListElement: crumbs.map((crumb, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: crumb.name,
        item: crumb.item,
      })),
    });
  }
  if (faq.length) {
    graph.push({
      '@type': 'FAQPage',
      '@id': faqId,
      url: canonicalUrl,
      isPartOf: { '@id': SITE_ID },
      mainEntity: faq.map(item => ({
        '@type': 'Question',
        '@id': `${canonicalUrl}#${item.id}`,
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: item.answer },
      })),
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}
