import { categoryLabels, floorCategoryPath } from '../../server/floor-categories.mjs';
import { collections } from '../../server/browse-categories.mjs';
import { priceLabel } from './listing-price.mjs';

// Use only public listing fields. Missing details are omitted.
export function overview(item) {
  const topics = Object.entries(collections).filter(([, group]) => !group.legacy && group.products.includes(item.slug))
    .map(([key, group]) => [group.label, '/categories/' + key]);
  if (Object.hasOwn(categoryLabels, item.category_slug)) topics.push([categoryLabels[item.category_slug], floorCategoryPath(item.category_slug)]);
  let domain = '';
  try { domain = new URL(item.url).hostname.replace(/^www\./, ''); } catch {}
  const date = Date.parse(item.launched_at || '');
  return [
    ['Category', topics],
    ['Pricing', priceLabel(item)],
    ['Website', domain],
    ['Launched', Number.isFinite(date) ? new Date(date).toLocaleDateString('en-US', { dateStyle:'medium', timeZone:'UTC' }) : ''],
  ].filter(([, value]) => value.length);
}
