// A completeness checklist, not a prediction of traffic or rank.
export function readiness(item) {
  const checks = [
    ['Add a product name', item.name?.trim()],
    ['Add a website', item.url || item.website],
    ['Write a tagline', item.tagline?.trim()],
    ['Choose a category', item.category],
    ['Describe the product', item.description?.trim()],
    ['Add a logo', item.has_logo],
  ];
  const missing = checks.filter(([, ok]) => !ok).map(([label]) => label);
  return { score: Math.round(100 * (1 - missing.length / checks.length)), missing };
}
