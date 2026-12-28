// One line of our own Markdown as HTML: **bold**, `code` and [links](…). Everything else is shown as written.
const SAFE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const inline = text => text.replace(/[&<>"]/g, sign => SAFE[sign])
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
  .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+|\/[^)\s]*)\)/g, (_, label, href) => /^https:\/\/(?!digivated\.com)/.test(href) ? `<a href="${href}" target="_blank" rel="noopener">${label}</a>` : `<a href="${href.replace('https://digivated.com', '')}">${label}</a>`);
/** The same line with the marks taken off. */
export const plain = text => text.replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
