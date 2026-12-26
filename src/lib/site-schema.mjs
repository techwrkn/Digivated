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
  '/dashboard': 'Dashboard',
  '/submit': 'Submit a product',
  '/daily': 'Daily Archive',
  '/login': 'Log in',
  '/promote': 'Pro',
  '/about': 'About',
  '/faq': 'FAQ',
  '/how-to-launch': 'How to launch',
  '/product-hunt-alternatives': 'Product Hunt alternatives',
  '/where-to-launch-an-indie-product': 'Where to launch',
  '/digivated-vs-product-hunt': 'Digivated vs Product Hunt',
  '/how-to-get-first-users': 'First users',
  '/how-to-launch-an-ai-tool': 'Launch an AI tool',
  '/tool-directory': 'Tool directory',
  '/how-the-floor-works': 'How The Floor works',
  '/launch-platforms-no-long-queue': 'No long free queue',
  '/indie-launch-data': 'Indie launch data',
  '/is-digivated-legit': 'Is Digivated legit',
  '/where-to-launch-a-saas': 'Launch a SaaS',
  '/where-to-launch-a-side-project': 'Launch a side project',
  '/get-feedback-before-product-hunt': 'Feedback before Product Hunt',
  '/ranking-integrity': 'Ranking integrity',
  '/sponsor-digivated': 'Sponsor Digivated',
  '/launch-readiness-checklist': 'Launch readiness',
  '/digivated-vs-uneed': 'Digivated vs Uneed',
  '/digivated-vs-fazier': 'Digivated vs Fazier',
  '/digivated-vs-peerlist': 'Digivated vs Peerlist',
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
  if (path.startsWith('/threads/') && path !== '/threads') items.push({ name: 'Community', item: `${SITE}/community` });
  if (path.startsWith('/daily/')) items.push({ name: 'Daily Archive', item: `${SITE}/daily` });
  if (path.startsWith('/p/')) items.push({ name: 'The Floor', item: `${SITE}/` });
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
      description: 'Digivated runs The Floor, an open leaderboard for indie products where every place is earned or paid for in the open at $0.10 a point.',
      email: contactEmail,
      founder: { '@type': 'Person', '@id': 'https://digivated.com/about#about-why', name: 'Langston McCovery', url: 'https://digivated.com/about#about-why' },
      sameAs: [...socialProfiles, 'https://www.producthunt.com/products/digivated', 'https://www.crunchbase.com/organization/digivated'],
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
      description: 'The indie leaderboard: launch free or for $1, rise at $0.10 a point, or earn points free.',
      publisher: { '@type': 'Organization', '@id': ORG_ID },
      inLanguage: 'en',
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
