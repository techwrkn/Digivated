import { escapeHtml } from '../src/lib/news-story.mjs';

export function trimText(value, limit = 160) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit - 1);
  return (cut.slice(0, cut.lastIndexOf(' ')) || cut).replace(/[\s,.;:–—-]+$/, '') + '…';
}

// The pages are static templates the browser fills in. Filling the head and the
// first screen here gives search engines, AI crawlers and link previews the real page.
export function setHead(html, { title, description, canonical, schema, indexable }) {
  html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace(/<link\b[^>]*rel="canonical"[^>]*>/, () => `<link rel="canonical" href="${escapeHtml(canonical)}">`)
    .replace(/<meta\b[^>]*(?:name|property)="(description|og:description|twitter:description|og:title|twitter:title|og:url)"[^>]*>/g,
      (tag, key) => `<meta ${key.startsWith('og:') ? 'property' : 'name'}="${key}" content="${escapeHtml(key === 'og:url' ? canonical : key.endsWith('title') ? title : description)}">`)
    .replace(/<meta\b[^>]*name="robots"[^>]*>/g, '');
  if (schema) html = html.replace(/(<script type="application\/ld\+json">)[\s\S]*?(<\/script>)/, (_, start, end) => start + JSON.stringify(schema).replace(/</g, '\\u003c') + end);
  if (!indexable) html = html.replace('</head>', '<meta name="robots" content="noindex,follow"></head>');
  return html;
}
