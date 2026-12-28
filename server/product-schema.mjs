// One product as schema.org data. The product page, the data feed and the answers to questions all use it, so they never disagree.
import { categoryKey, categoryLabels } from './floor-categories.mjs';
import { trimText } from './page-head.mjs';

const origin = 'https://digivated.com';

/** maker is { name, url }, with the address of the profile on this site. */
export function productNode(product, maker) {
  const page = `${origin}/p/${product.slug}`, category = categoryKey(product.category_slug);
  return {
    '@type': 'SoftwareApplication',
    '@id': page + '#product',
    name: product.name,
    description: trimText(product.description || product.tagline, 500),
    url: product.url,
    ...(category !== 'other' ? { applicationCategory: categoryLabels[category] } : {}),
    ...(maker?.url && maker.name ? { creator: { '@type': 'Person', name: maker.name, url: origin + maker.url } } : {}),
    ...(product.logo_url ? { image: new URL(product.logo_url, origin).href } : {}),
    ...(product.launched_at ? { datePublished: product.launched_at } : {}),
    ...(product.rating_count > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(product.rating_avg), ratingCount: Number(product.rating_count), bestRating: 5, worstRating: 1 } } : {}),
    mainEntityOfPage: { '@id': page + '#webpage' },
  };
}
