import { categoryDirectory } from './browse-categories.mjs';
import { escapeHtml } from '../src/lib/news-story.mjs';
import { lineIcons } from '../src/lib/line-icons.mjs';

const number = new Intl.NumberFormat('en-US');
const topicIcons = {
  video: '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 10 6-3v10l-6-3"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16"/>',
  game: '<path d="M8 6h8a4 4 0 0 1 4 3l1.5 5.5a2.6 2.6 0 0 1-4.4 2.7L15 15H9l-2.1 2.2a2.6 2.6 0 0 1-4.4-2.7L4 9a4 4 0 0 1 4-3Z"/><path d="M7 11h4m-2-2v4m7-3h.01m2 2h.01"/>',
  pulse: '<path d="M20.5 13.2 12 21l-8.5-7.8A5.3 5.3 0 0 1 12 7a5.3 5.3 0 0 1 8.5 6.2Z"/><path d="M3 12h5l2-3 3 6 2-3h6"/>',
};

export function categoryTrail(label = '') {
  const categoryStep = label
    ? '<a href="/categories">Categories</a>'
    : '<span aria-current="page">Categories</span>';
  return '<nav class="category-trail" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li>'
    + '<li>' + categoryStep + '</li>'
    + (label ? '<li><span aria-current="page">' + escapeHtml(label) + '</span></li>' : '')
    + '</ol></nav>';
}

export function categoryRows(listings) {
  return categoryDirectory(listings).map(({ key, label, icon, count, products }) => {
    if (!listings && products) return '';
    const symbol = topicIcons[icon] || lineIcons[icon] || lineIcons.grid;
    return `<li class="category-browse-row"><a href="/categories/${key}">`
      + `<span class="category-browse-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${symbol}</svg></span>`
      + `<span class="category-browse-name">${escapeHtml(label)}</span>`
      + (count === null ? '' : `<span class="category-browse-count" aria-label="${count} ${count === 1 ? 'product' : 'products'}">${number.format(count)}</span>`)
      + `<svg class="category-browse-arrow" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg></a></li>`;
  }).join('');
}

export function renderCategoryDirectory(template, listings) {
  return template.replace(/<!--CATEGORY_INDEX-->[\s\S]*?<!--\/CATEGORY_INDEX-->/, () => categoryRows(listings));
}
