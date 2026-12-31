import { categoryDirectory } from './browse-categories.mjs';
import { escapeHtml } from '../src/lib/news-story.mjs';
import { lineIcons } from '../src/lib/line-icons.mjs';

const number = new Intl.NumberFormat('en-US');

export function categoryRows(listings) {
  return categoryDirectory(listings).map(({ key, label, icon, count, products }) => {
    if (!listings && products) return '';
    const symbol = lineIcons[icon] || lineIcons.grid;
    return `<li class="category-browse-row"><a href="/categories/${key}">`
      + `<span class="category-browse-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${symbol}</svg></span>`
      + `<span class="category-browse-name">${escapeHtml(label)}</span>`
      + (count === null ? '' : `<span class="category-browse-count" aria-label="${count} ${count === 1 ? 'product' : 'products'}">${number.format(count)}</span>`)
      + `<svg class="category-browse-arrow" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg></a></li>`;
  }).join('');
}

export function renderCategoryDirectory(template, listings) {
  return template.replace(/<!--CATEGORY_INDEX-->[\s\S]*?<!--\/CATEGORY_INDEX-->/, () => categoryRows(listings));
}
