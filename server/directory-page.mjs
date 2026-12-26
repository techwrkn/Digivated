import { escapeHtml, newsStoryPath } from '../src/lib/news-story.mjs';
import { UNLISTED_FROM_PEOPLE } from './creator-profile.mjs';

const categories = new Map([
  ['ai', 'AI tools'], ['developer-tools', 'Developer tools'], ['productivity', 'Productivity'],
  ['design', 'Design'], ['marketing', 'Marketing'], ['business', 'Business'], ['other', 'Other products'],
]);

// Use the same eligibility checks and canonical paths as the XML sitemap.
export function renderDirectory(template, entries, sources) {
  const allowed = new Set(entries.map(({ loc }) => loc));
  const visited = new Set();
  const parts = [];
  function section(label, items, id = '', href = '') {
    const rows = [];
    for (const [path, name, detail] of items) {
      if (!name || !allowed.has('https://digivated.com' + path) || visited.has(path)) continue;
      visited.add(path);
      rows.push(`<li><a href="${escapeHtml(path)}">${escapeHtml(name)}</a>${detail ? '<small>' + escapeHtml(detail) + '</small>' : ''}</li>`);
    }
    if (rows.length) parts.push(`<section${id ? ` id="${id}"` : ''}><h2>${href ? `<a href="${href}">${label}</a>` : label}</h2><ul>${rows.join('')}</ul></section>`);
  }
  const products = sources.wallListings || [];
  for (const [key, label] of categories) {
    section(label, products.filter(item => (categories.has(item.category_slug) ? item.category_slug : 'other') === key)
      .map(item => ['/p/' + item.slug, item.name, item.tagline]), key, '/categories/' + ({ ai: 'ai-tools', other: 'other-products' }[key] || key));
  }
  section('Makers', (sources.creators || []).filter(c => !UNLISTED_FROM_PEOPLE.has(c.id))
    .map(c => [c.path, c.name]).sort((a, b) => a[1].localeCompare(b[1])));
  section('Daily rankings', (sources.wallDays || []).map(d => ['/daily/' + d.snapshot_date, d.snapshot_date]));
  section('Discussions', (sources.threads || []).map(t => ['/threads/' + t.slug, t.title || t.slug.replaceAll('-', ' ')]));
  section('News', (sources.newsStories || []).map(s => [newsStoryPath(s), s.headline]));
  return template.replace('<div id="directory-entries"></div>', () => '<div id="directory-entries">' + parts.join('') + '</div>');
}
