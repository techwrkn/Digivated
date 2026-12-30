import { markdownPath } from '../src/lib/markdown-pages.mjs';
import { escapeHtml } from '../src/lib/news-story.mjs';

export function trimText(value, limit = 160) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit - 1);
  return (cut.slice(0, cut.lastIndexOf(' ')) || cut).replace(/[\s,.;:–—-]+$/, '') + '…';
}

/** A short description gets the first ending that fits, so search results have a full line to show. */
export function fillDescription(value, endings, { min = 110, max = 160 } = {}) {
  const text = trimText(value, max);
  if (text.length >= min) return text;
  const start = /[\p{L}\p{N})"”’']$/u.test(text) ? `${text}.` : text;
  const ending = endings.find(line => `${start} ${line}`.trim().length <= max);
  return ending ? `${start} ${ending}`.trim() : text;
}

/** Writes the page’s own address, and next to it the Markdown version AI apps can read. A missing page has none. */
export function setAddress(html, canonical, readable = true) {
  const { origin, pathname } = new URL(canonical), markdown = readable && markdownPath(pathname);
  return html.replace(/<link\b[^>]*rel="canonical"[^>]*>(?:\s*<link\b[^>]*type="text\/markdown"[^>]*>)?/,
    () => `<link rel="canonical" href="${escapeHtml(canonical)}">` + (markdown ? `<link rel="alternate" type="text/markdown" href="${origin}${escapeHtml(markdown)}">` : ''));
}

// The pages are static templates the browser fills in. Filling the head and the
// first screen here gives search engines, AI crawlers and link previews the real page.
export function setHead(html, { title, description, canonical, schema, indexable }) {
  html = setAddress(html, canonical, indexable).replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace(/<meta\b[^>]*(?:name|property)="(description|og:description|twitter:description|og:title|twitter:title|og:url)"[^>]*>/g,
      (tag, key) => `<meta ${key.startsWith('og:') ? 'property' : 'name'}="${key}" content="${escapeHtml(key === 'og:url' ? canonical : key.endsWith('title') ? title : description)}">`)
    .replace(/<meta\b[^>]*name="robots"[^>]*>/g, '');
  if (schema) html = html.replace(/(<script type="application\/ld\+json">)[\s\S]*?(<\/script>)/, (_, start, end) => start + JSON.stringify(schema).replace(/</g, '\\u003c') + end);
  if (!indexable) html = html.replace('</head>', '<meta name="robots" content="noindex,follow"></head>');
  return html;
}
