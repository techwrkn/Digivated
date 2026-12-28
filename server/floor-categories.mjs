// The Floor's categories: the address, the stored key, the label, and the words used inside a sentence.
export const floorCategories = {
  'ai-tools': { slug: 'ai', label: 'AI tools', noun: 'AI tools' },
  'developer-tools': { slug: 'developer-tools', label: 'Developer tools', noun: 'developer tools' },
  productivity: { slug: 'productivity', label: 'Productivity', noun: 'productivity products' },
  design: { slug: 'design', label: 'Design', noun: 'design products' },
  marketing: { slug: 'marketing', label: 'Marketing', noun: 'marketing products' },
  business: { slug: 'business', label: 'Business', noun: 'business products' },
  'other-products': { slug: 'other', label: 'Other products', noun: 'other products' },
};
export const categoryLabels = Object.fromEntries(Object.values(floorCategories).map(({ slug, label }) => [slug, label]));
/** A listing without a known category is filed under Other products. */
export const categoryKey = slug => Object.hasOwn(categoryLabels, slug) ? slug : 'other';
export const floorCategoryPath = slug => {
  const key = categoryKey(slug);
  return `/categories/${Object.keys(floorCategories).find(name => floorCategories[name].slug === key)}`;
};
