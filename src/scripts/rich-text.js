// Turns an answer's light markdown into elements. Text always goes in as text, never as HTML, and only
// https and same-site links become links.
import { el } from './v2-common.js';

const safe = href => /^https:\/\/[^\s]+$/.test(href) || /^\/(?!\/)[^\s]*$/.test(href);
const link = (href, label) => el('a', href.startsWith('/') ? { href } : { href, target: '_blank', rel: 'noopener noreferrer' }, label);
const INLINE = /\*\*(.+?)\*\*|`([^`\n]+)`|\[([^\]\n]+)\]\(([^)\s]+)\)|(https:\/\/[^\s<>()]+[^\s<>().,;:!?'"’”])|(?<![\w*])\*([^*\s][^*\n]*?)\*(?![\w*])/g;

function inline(text) {
  const out = [];
  let from = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > from) out.push(text.slice(from, match.index));
    const [all, bold, code, label, href, bare, soft] = match;
    if (bold) out.push(el('strong', {}, inline(bold)));
    else if (code) out.push(el('code', {}, code));
    else if (label) out.push(safe(href) ? link(href, label) : label);
    else if (bare) out.push(link(bare, bare.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')));
    else if (soft) out.push(el('em', {}, soft));
    else out.push(all);
    from = match.index + all.length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}

const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
const BULLET = /^\s*[-*•] +/, NUMBER = /^\s*(\d+)[.)] +/, HEAD = /^#{1,4} +/;

export function richText(source) {
  const lines = String(source).replace(/\r/g, '').split('\n'), out = [];
  for (let at = 0; at < lines.length;) {
    const line = lines[at];
    if (!line.trim()) { at++; continue; }
    if (/^\s*```/.test(line)) {
      const code = [];
      for (at++; at < lines.length && !/^\s*```/.test(lines[at]); at++) code.push(lines[at]);
      at++;
      out.push(el('pre', {}, el('code', {}, code.join('\n'))));
      continue;
    }
    if (HEAD.test(line)) { out.push(el('h3', {}, inline(line.replace(HEAD, '').replace(/\*\*/g, '')))); at++; continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { at++; continue; }
    if (line.includes('|') && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[at + 1] || '')) {
      const head = cells(line), body = [];
      for (at += 2; at < lines.length && lines[at].includes('|'); at++) body.push(cells(lines[at]));
      out.push(el('div', { class: 'pilot-table', tabindex: '0' }, el('table', {}, el('thead', {}, el('tr', {}, head.map(cell => el('th', {}, inline(cell))))), el('tbody', {}, body.map(row => el('tr', {}, row.map(cell => el('td', {}, inline(cell)))))))));
      continue;
    }
    const kind = NUMBER.test(line) ? NUMBER : BULLET.test(line) ? BULLET : null;
    if (kind) {
      const items = [], start = kind === NUMBER ? Number(line.match(NUMBER)[1]) : 0;
      while (at < lines.length) {
        if (kind.test(lines[at])) items.push(lines[at++].replace(kind, ''));
        // A wrapped or indented line belongs to the point above it, and so does a blank line between two points.
        else if (/^\s{2,}\S/.test(lines[at]) && items.length) items[items.length - 1] += '\n' + lines[at++].trim().replace(BULLET, '– ');
        else if (!lines[at].trim() && kind.test(lines[at + 1] || '')) at++;
        else break;
      }
      out.push(kind === NUMBER ? el('ol', { class: 'pilot-steps', start }, items.map(item => el('li', {}, el('span', {}, inline(item))))) : el('ul', { class: 'pilot-points' }, items.map(item => el('li', {}, inline(item)))));
      continue;
    }
    const part = [];
    while (at < lines.length && lines[at].trim() && !HEAD.test(lines[at]) && !NUMBER.test(lines[at]) && !BULLET.test(lines[at]) && !/^\s*```/.test(lines[at])) part.push(lines[at++]);
    if (!part.length) part.push(lines[at++]);
    out.push(el('p', {}, inline(part.join('\n'))));
  }
  return out;
}
