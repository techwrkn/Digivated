// Both the retired directory query and the older category paths used these names.
export const categoryAliases = {
  ai: 'ai-tools', other: 'other-products', 'ai-agents': 'ai-tools',
  'design-creative': 'design', 'marketing-seo': 'marketing',
  'business-operations': 'business', apps: 'productivity',
};

const topics = new Set(['ai-tools', 'developer-tools', 'productivity', 'design', 'marketing', 'business', 'other-products']);

export function categoryDestination(params) {
  const key = (params.get('category') || '').trim().toLowerCase().replace(/[\s&]+/g, '-');
  const topic = Object.hasOwn(categoryAliases, key) ? categoryAliases[key] : key;
  if (!topics.has(topic)) return '';
  const rest = new URLSearchParams(params);
  rest.delete('category');
  rest.delete('part');
  return '/categories/' + topic + (rest.size ? '?' + rest : '');
}
