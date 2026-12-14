// JSON-LD for a published project page. Keeps the site-wide Organization and WebSite nodes
// from the page template so the WebPage's isPartOf/publisher references resolve.
const SITE = 'https://digivated.com';
const validDate = value => {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : '';
};
const httpUrl = value => /^https?:\/\//i.test(value || '') ? value : '';

function sharedNodes(templateSchema) {
  try {
    const graph = JSON.parse(templateSchema)['@graph'];
    const nodes = graph.filter(node => node && ['Organization', 'WebSite'].includes(node['@type']));
    if (nodes.length === 2) return nodes;
  } catch { /* Fall back to minimal site nodes below. */ }
  return [
    { '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'Digivated', url: `${SITE}/` },
    { '@type': 'WebSite', '@id': `${SITE}/#website`, name: 'Digivated', url: `${SITE}/`, publisher: { '@id': `${SITE}/#organization` }, inLanguage: 'en' },
  ];
}

export function launchSchemaGraph({ item, canonical, description, templateSchema = '', category = null, image = '', author = null }) {
  const published = validDate(item.publishedAt || item.date);
  const website = httpUrl(item.website || item.ctaUrl);
  const picture = httpUrl(image);
  const maker = author?.name ? { '@type': 'Person', name: String(author.name).slice(0, 80), ...(httpUrl(author.url) ? { url: author.url } : {}) } : null;
  // The breadcrumb matches the visible one: Projects, then the category, then the project.
  const crumbs = [
    { name: 'Home', item: `${SITE}/` },
    { name: 'Projects', item: `${SITE}/discover` },
    ...(category?.name && httpUrl(category.url) ? [{ name: category.name, item: category.url }] : []),
    { name: item.name, item: canonical },
  ];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      ...sharedNodes(templateSchema),
      {
        '@type': 'WebPage', '@id': `${canonical}#webpage`, name: item.name, description, url: canonical,
        isPartOf: { '@id': `${SITE}/#website` }, publisher: { '@id': `${SITE}/#organization` },
        breadcrumb: { '@id': `${canonical}#breadcrumb` }, mainEntity: { '@id': `${canonical}#project` },
        inLanguage: 'en', isAccessibleForFree: true, ...(published ? { datePublished: published } : {}),
      },
      {
        // SoftwareApplication covers the launched product. Product is added only when the
        // maker marked it Free, because that is the one case with a real price to publish.
        '@type': item.pricing === 'Free' ? ['SoftwareApplication', 'Product'] : 'SoftwareApplication',
        '@id': `${canonical}#project`, name: item.name, description, mainEntityOfPage: { '@id': `${canonical}#webpage` },
        ...(item.category ? { applicationCategory: item.category } : {}),
        ...(website ? { url: website } : {}),
        ...(picture ? { image: picture } : {}),
        ...(maker ? { author: maker } : {}),
        ...(item.pricing === 'Free' ? { offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } } : {}),
        ...(published ? { datePublished: published } : {}),
      },
      {
        '@type': 'BreadcrumbList', '@id': `${canonical}#breadcrumb`,
        itemListElement: crumbs.map((crumb, index) => ({ '@type': 'ListItem', position: index + 1, ...crumb })),
      },
    ],
  };
}

export function launchSchemaScript(args) {
  return `<script type="application/ld+json">${JSON.stringify(launchSchemaGraph(args)).replace(/</g, '\\u003c')}</script>`;
}
