import { cardCredit } from '../lib/card-credit.mjs';
// Shared pieces for launch rows built in the browser (home board, directory, profiles),
// matching server/home-render.mjs: plan label and gold seal, category chip, domain, byline.
import { projectMarks, isGoldListing, isHunted } from '../lib/project-marks.mjs';
import { lineIconMarkup } from '../lib/line-icons.mjs';
import { categoryPath } from '../lib/public-slug.mjs';

const el = (tag, text, className) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (className) node.className = className; return node; };
export const svg = (name, size, className) => { const t = document.createElement('template'); t.innerHTML = lineIconMarkup(name, size, className); return t.content.firstElementChild; };
export const domainOf = value => { try { return new URL(value).hostname.replace(/^www\./, ''); } catch { return ''; } };

export function markBadge(key) {
  if (key === 'member' || key === 'starter') {
    const badge = el('span', key === 'member' ? 'Pro' : 'Starter', `dg-badge dg-badge-${key}`);
    badge.title = key === 'member' ? 'Digivated Pro' : 'Digivated Starter';
    return badge;
  }
  const rising = key === 'rising';
  return el('span', rising ? '↗ Rising' : key === 'fresh' ? 'New this week' : 'Spot', rising ? 'dg-badge dg-badge-boost' : 'dg-badge');
}
export function appendMarks(title, project) {
  if (isGoldListing(project)) {
    const seal = el('span', null, 'dg-verified'); seal.title = 'Verified paid launch';
    seal.innerHTML = lineIconMarkup('check-seal', 18); seal.append(el('span', 'Verified paid launch', 'sr-only'));
    title.append(seal);
  }
  for (const key of projectMarks(project)) title.append(markBadge(key));
}
export const rowClass = (base, project) => base + (isGoldListing(project) ? ' is-gold' : '');
export function categoryChip(category, link = true) {
  const chip = el(link ? 'a' : 'span', null, 'dg-chip');
  if (link) chip.href = categoryPath(category || 'Project');
  chip.append(svg('tag', 12), category || 'Project');
  return chip;
}
export function domainPart(url) {
  const domain = domainOf(url);
  if (!domain) return null;
  const site = el('span', null, 'dg-meta-site'); site.append(svg('globe', 13), domain);
  return site;
}
export function byline(project) {
  const { name, href, photo } = cardCredit(project);
  if (!name) return null;
  const hunted = isHunted(project);
  const by = el(href ? 'a' : 'span', null, 'dg-meta-by' + (hunted ? ' is-hunted' : ''));
  const mini = el('span', name.slice(0, 1).toUpperCase(), 'mini-avatar'); mini.setAttribute('aria-hidden', 'true');
  if (href) by.href = href;
  if (photo) {
    const image = el('img');
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('error', () => image.remove(), {once:true});
    image.src = photo;
    mini.append(image);
  }
  by.append(mini, `${hunted ? 'Submitted by' : 'By'} ${name}`);
  return by;
}
export function commentsPart(project, href) {
  const count = Number(project?.comments) || 0;
  if (!count) return null;
  const talk = el('a', null, 'dg-meta-comments'); talk.href = href;
  talk.setAttribute('aria-label', `Discussion for ${project.name}, ${count} comment${count === 1 ? '' : 's'}`);
  talk.append(svg('comment', 13), String(count));
  return talk;
}
