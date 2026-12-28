// A built page as Markdown: its words, links, lists and tables, without the menus, forms and pictures around them.
import { parse } from 'parse5';

const SITE = 'https://digivated.com';
const SKIP = new Set(['nav', 'script', 'style', 'template', 'noscript', 'svg', 'form', 'fieldset', 'button', 'input', 'select', 'textarea', 'iframe', 'video', 'audio', 'canvas', 'object', 'dialog', 'progress', 'meter', 'map']);
const BLOCK = new Set(['address', 'article', 'aside', 'blockquote', 'details', 'div', 'dl', 'figure', 'figcaption', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'ol', 'p', 'pre', 'section', 'table', 'ul']);
const attr = (node, name) => node.attrs?.find(item => item.name === name)?.value;
// A label belongs to a field, except next to a checkbox, where it is the text itself. `data-loading` holds no numbers yet.
const field = node => node.nodeName === 'label' && !(node.childNodes || []).some(child => child.nodeName === 'input' && attr(child, 'type') === 'checkbox');
const skipped = node => SKIP.has(node.nodeName) || field(node) || attr(node, 'aria-hidden') === 'true' || attr(node, 'role') === 'status' || ['hidden', 'data-loading'].some(name => attr(node, name) !== undefined);
const kids = node => (node.childNodes || []).filter(child => child.nodeName !== '#comment' && !skipped(child));
const blocky = node => BLOCK.has(node.nodeName) || kids(node).some(blocky);
const find = (node, test) => { for (const child of node.childNodes || []) { if (test(child)) return child; const inner = find(child, test); if (inner) return inner; } return null; };
const raw = node => node.nodeName === '#text' ? node.value : (node.childNodes || []).map(raw).join('');
const tidy = text => text.replace(/[ \t\n\r\f]+/g, ' ');
const around = (mark, text) => text.trim() ? text.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, before, inner, after) => before + mark + inner + mark + after) : text;
let base = SITE + '/';
const address = href => { try { const url = new URL(href, base); return /^(?:https?|mailto):$/.test(url.protocol) ? url.href : null; } catch { return null; } };
const bold = node => node.nodeName === 'b' || node.nodeName === 'strong';
/** Two pieces that touch in the code stand apart on the page, so they need something between them here. */
const between = (before, node) => !before || before.nodeName === '#text' || (node.nodeName === '#text' && !(bold(before) && /^[A-Z]/.test(node.value))) ? '' : bold(before) && node.nodeName !== 'a' && !/[:.?!]$/.test(raw(before).trim()) ? ': ' : ' ';
/** A link or heading often wraps its words in one more element. */
const core = node => { const inner = kids(node).filter(child => child.nodeName !== '#text' || child.value.trim()); return inner.length === 1 && /^(?:span|div)$/.test(inner[0].nodeName) ? core(inner[0]) : inner; };

/** Words in a line, with links, bold and code kept. */
function line(node) {
  if (node.nodeName === '#text') return tidy(node.value);
  const text = () => kids(node).reduce((all, child, index, list) => { const words = line(child); return words ? all + (all ? between(list[index - 1], child) : '') + words : all; }, '');
  switch (node.nodeName) {
    case 'br': return '\n';
    case 'b': case 'strong': return around('**', text());
    case 'em': case 'i': return around('*', text());
    case 'code': case 'kbd': return raw(node).trim() ? '`' + tidy(raw(node)).trim() + '`' : '';
    case 'img': { const alt = attr(node, 'alt')?.trim(), src = address(attr(node, 'src') || ''); return alt && src && !/^data:/.test(attr(node, 'src')) ? `![${alt}](${src})` : ''; }
    case 'a': {
      const href = attr(node, 'href') && address(attr(node, 'href')), parts = core(node).filter(child => line(child).trim());
      const name = parts.length > 1 && /^(?:b|strong|h[2-6])$/.test(parts[0].nodeName) ? tidy(raw(parts[0])).trim() : '';
      const words = tidy(text()).trim().replace(/\s*[→↗↓←]$/, '');
      if (!href || !words) return words;
      return name ? `[${name}](${href}): ${tidy(parts.slice(1).map(line).join(' ')).trim()}` : `[${words.replace(/\*\*/g, '')}](${href})`;
    }
    default: return text();
  }
}
const cell = node => line(node).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|').trim();
const rowsOf = node => node.nodeName === 'tr' ? [node] : kids(node).flatMap(rowsOf);
const cellsOf = row => kids(row).filter(child => child.nodeName === 'td' || child.nodeName === 'th').map(cell);
function table(node) {
  const [head = [], ...rows] = rowsOf(node).map(cellsOf).filter(row => row.length);
  return [head, head.map(() => '---'), ...rows].map(row => `| ${row.join(' | ')} |`).join('\n');
}
const indent = (text, by) => text.replace(/\n(?=[^\n])/g, '\n' + ' '.repeat(by));
const terms = node => kids(node).flatMap(child => child.nodeName === 'dt' || child.nodeName === 'dd' ? [child] : terms(child));

/** Everything inside a node as Markdown blocks. `level` is the heading the words stand under. */
function blocks(node, state) {
  const out = [];
  let loose = '';
  const close = () => { if (loose.trim()) out.push(loose.replace(/ *\n */g, '\n').trim()); loose = ''; };
  let before = null;
  for (const child of kids(node)) {
    if (!blocky(child)) { const words = line(child); if (words) { loose += (loose ? between(before, child) : '') + words; before = child; } continue; }
    before = null;
    close();
    if (child.nodeName === 'a') { out.push(line(child).replace(/\s+/g, ' ')); continue; }
    const heading = /^h([1-6])$/.exec(child.nodeName);
    if (heading) { const text = line(child).replace(/\s+/g, ' ').replace(/\*\*/g, '').trim(); if (text) { if (state.list) out.push(`**${text}**`); else { state.level = Number(heading[1]); out.push('#'.repeat(state.level) + ' ' + text); } } }
    else if (child.nodeName === 'p' && !kids(child).some(blocky)) { const text = line(child).replace(/ *\n */g, '\n').trim(); if (text) out.push(text); }
    else if (child.nodeName === 'ul' || child.nodeName === 'ol') {
      const items = kids(child).map(item => blocks(item, { level: 6, list: true }).join('\n\n')).filter(Boolean);
      if (items.length) out.push(items.map((item, index) => child.nodeName === 'ol' ? `${index + 1}. ${indent(item, 3)}` : `- ${indent(item, 2)}`).join(items.some(item => item.includes('\n\n')) ? '\n\n' : '\n'));
    } else if (child.nodeName === 'dl') {
      const rows = [];
      for (const item of terms(child)) { const text = blocks(item, { level: 6 }).join(' ').replace(/\s+/g, ' ').trim(); if (item.nodeName === 'dt') rows.push(`- **${text.replace(/\*\*/g, '')}**`); else if (rows.length && text) rows[rows.length - 1] += (/: /.test(rows.at(-1)) ? ' ' : ': ') + text; }
      if (rows.length) out.push(rows.join('\n'));
    } else if (child.nodeName === 'table') out.push(table(child));
    else if (child.nodeName === 'pre') { const text = raw(child).replace(/^\n+|\s+$/g, ''); if (text) out.push('```\n' + text + '\n```'); }
    else if (child.nodeName === 'blockquote') { const text = blocks(child, { level: 6 }).join('\n\n'); if (text) out.push(text.replace(/^/gm, '> ').replace(/^> $/gm, '>')); }
    else if (child.nodeName === 'details') {
      const summary = kids(child).find(item => item.nodeName === 'summary'), name = summary ? line(summary).replace(/\s+/g, ' ').replace(/\*\*/g, '').trim() : '', inner = blocks({ childNodes: kids(child).filter(item => item !== summary) }, { level: 6 });
      if (name && inner.length) out.push(state.level < 6 ? `${'#'.repeat(state.level + 1)} ${name}` : `**${name}**`, ...inner);
    } else if (child.nodeName !== 'hr') out.push(...blocks(child, state));
  }
  close();
  return out;
}

/** The whole page: its title, its address and everything in its main part. Null when the page has nothing to read. */
export function pageMarkdown(html, path) {
  const main = find(parse(html), node => node.nodeName === 'main');
  if (!main) return null;
  base = SITE + path;
  const parts = blocks(main, { level: 1 }), at = parts.findIndex(part => part.startsWith('# '));
  // What stands above the title only names the section.
  return at < 0 ? null : [parts[at], `Page: ${base}`, ...parts.slice(at + 1)].join('\n\n').replace(/\n{3,}/g, '\n\n') + '\n';
}
