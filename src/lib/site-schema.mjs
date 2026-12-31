import { brandImageSchema } from '../data/brand-assets.mjs';
import { contactEmail } from './contact.mjs';
import { guideDates } from '../data/guide-dates.mjs';
export const SITE = 'https://digivated.com';
const ORG_ID = `${SITE}/#organization`;
const SITE_ID = `${SITE}/#website`;
const brandImageObject = brandImageSchema('logo');

export const sectionNames = {
  '/threads': 'Threads',
  '/threads/new': 'Start a thread',
  '/tools': 'Tools',
  '/products': 'Products',
  '/launch': 'Submit launch',
  '/pricing': 'Pricing',
  '/points': 'Points',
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
  '/brand': 'Logo and brand',
  '/contact': 'Contact',
  '/developers': 'Developers',
  '/developers/mcp': 'MCP',
  '/developers/api': 'API reference',
};

export function breadcrumbItems(path, currentName, canonicalUrl) {
  const items = [{ name: 'Home', item: `${SITE}/` }];
  if (path === '/') return items;
  if (path.startsWith('/projects/') || path === '/launch-template') items.push({ name: 'Products', item: `${SITE}/products` });
  if (path === '/products' || path.startsWith('/categories/') || path === '/category-template') items.push({ name: 'Categories', item: `${SITE}/categories` });
  if (path.startsWith('/tools/') && path !== '/tools') items.push({ name: 'Tools', item: `${SITE}/tools` });
  if (path.startsWith('/resources/')) items.push({ name: 'Tools', item: `${SITE}/tools` });
  if (path.startsWith('/threads/') && path !== '/threads') items.push({ name: 'Community', item: `${SITE}/community` });
  if (path.startsWith('/directories/')) items.push({ name: 'Startup directories', item: `${SITE}/directories` });
  if (path.startsWith('/daily/')) items.push({ name: 'Daily Archive', item: `${SITE}/daily` });
  if (path.startsWith('/p/')) items.push({ name: 'Products', item: `${SITE}/products` });
  if (path.startsWith('/developers/')) items.push({ name: 'Developers', item: `${SITE}/developers` });
  items.push({ name: path === '/categories' ? 'Categories' : currentName, item: canonicalUrl });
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
    ...(accessible ? { isAccessibleForFree: true, speakable: { '@type': 'SpeakableSpecification', cssSelector: ['main h1'] } } : {}),
    ...(path === '/' || path === '/brand' ? { primaryImageOfPage: brandImageObject } : {}),
    ...(['/brand', '/about', '/contact'].includes(path) ? { about: { '@id': ORG_ID } } : {}),
    ...(crumbs.length > 1 ? { breadcrumb: { '@id': `${canonicalUrl}#breadcrumb` } } : {}),
    ...(faq.length ? { mainEntity: { '@id': faqId } } : {}),
  };
  const graph = [
    {
      '@type': 'Organization',
      '@id': ORG_ID,
      name: 'Digivated',
      alternateName: ['Digivated.com', 'Digivated The Floor'],
      url: `${SITE}/`,
      logo: brandImageObject,
      image: brandImageObject,
      description: 'Digivated is an online indie product launch platform at digivated.com. It runs The Floor, an open leaderboard where makers list apps, AI tools and side projects free in a daily queue with up to ten launches a day, one per maker per day, or go live today for $1, and every place is earned or paid for in the open at $0.10 a point.',
      disambiguatingDescription: 'Digivated is the indie launch leaderboard at digivated.com. It is not Digivate, a London digital agency, and it is not a residential apartment complex. It has no public street address; it operates online.',
      email: contactEmail,
      founder: { '@type': 'Person', '@id': 'https://digivated.com/about#about-why', name: 'Langston McCovery', url: 'https://digivated.com/about#about-why' },
      sameAs: [...socialProfiles, 'https://www.crunchbase.com/organization/digivated', 'https://github.com/techwrkn/Digivated', 'https://twelve.tools/digivated'],
      contactPoint: [{
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: contactEmail,
        url: `${SITE}/contact`,
      }],
    },
    {
      '@type': 'WebSite',
      '@id': SITE_ID,
      name: 'Digivated',
      alternateName: 'Digivated.com',
      url: `${SITE}/`,
      description: 'The indie leaderboard: launch free or for $1, rise at $0.10 a point, or earn points free.',
      disambiguatingDescription: 'The official website of Digivated, the indie product launch leaderboard. Not Digivate agency and not an apartment complex.',
      publisher: { '@type': 'Organization', '@id': ORG_ID },
      inLanguage: 'en',
    },
    ...(path === '/' ? [{
      '@type': 'SoftwareApplication',
      '@id': `${SITE}/#app`,
      name: 'Digivated',
      alternateName: 'Digivated The Floor',
      url: `${SITE}/`,
      applicationCategory: 'WebApplication',
      operatingSystem: 'Web',
      description: 'Indie product launch platform and public points leaderboard. Free daily queue, up to ten launches a day, one per maker per day, no badge required, or Instant Launch live today for $1.',
      disambiguatingDescription: 'Online launch leaderboard software at digivated.com, not Digivate agency and not an apartment complex.',
      publisher: { '@id': ORG_ID },
      offers: [
        { '@type': 'Offer', name: 'Free daily queue, up to ten launches a day, one per maker per day', price: '0', priceCurrency: 'USD', url: `${SITE}/launch` },
        { '@type': 'Offer', name: 'Instant Launch', price: '1', priceCurrency: 'USD', url: `${SITE}/launch` },
      ],
    }] : []),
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
  const dates = guideDates[path];
  if (dates) {
    graph.push({
      '@type': 'Article',
      '@id': `${canonicalUrl}#article`,
      headline: title.replace(/\s*\|\s*Digivated$/, ''),
      description,
      datePublished: dates[0],
      dateModified: dates[1],
      image: `${SITE}/digivated-x-card-old-dec30.png`,
      author: { '@type': 'Organization', '@id': ORG_ID, name: 'Digivated', url: `${SITE}/` },
      publisher: { '@id': ORG_ID },
      mainEntityOfPage: { '@id': `${canonicalUrl}#webpage` },
      inLanguage: 'en',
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
