import { categoryPath, clipText } from '../src/lib/public-slug.mjs';
import { thumbSrc } from '../src/lib/project-thumb.mjs';
import { isGoldListing, isHunted, projectMarks, PROJECT_MARK_LABEL } from '../src/lib/project-marks.mjs';
import { lineIconMarkup } from '../src/lib/line-icons.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function directoryRows(projects, { limit = 48, offset = 0 } = {}) {
  return projects.slice(offset, offset + limit).map((project, index) => {
    const eager = index < 4;
    const name = esc(project.name);
    const page = esc(project.pageUrl);
    const description = esc(clipText(project.description, 140));
    const category = project.category ? `<a class="dg-chip" href="${esc(categoryPath(project.category))}">${lineIconMarkup('tag', 12)}${esc(project.category)}</a>` : '';
    let domain = ''; try { domain = new URL(project.url).hostname.replace(/^www\./, ''); } catch {}
    const maker = String(project.creator || '').trim();
    const by = maker ? `<span class="dg-meta-by${isHunted(project) ? ' is-hunted' : ''}"><span class="mini-avatar" aria-hidden="true">${esc(maker.slice(0, 1).toUpperCase())}</span>${isHunted(project) ? 'Submitted by' : 'By'} ${esc(maker)}</span>` : '';
    const gold = isGoldListing(project);
    const marks = (gold ? `<span class="dg-verified" title="Verified paid launch">${lineIconMarkup('check-seal', 18)}</span>` : '') + projectMarks(project).filter(key => key === 'member' || key === 'starter').map(key => `<span class="dg-badge dg-badge-${key}">${PROJECT_MARK_LABEL[key]}</span>`).join('');
    const src = thumbSrc(project.image || '');
    const logo = src
      ? `<img alt="${name}" width="44" height="44" loading="${eager ? 'eager' : 'lazy'}" decoding="async" src="${esc(src)}">`
      : `<span class="dg-monogram">${esc(String(project.name || '?').slice(0, 2).toUpperCase())}</span>`;
    return `<li class="dg-row dg-dir-row dg-dir-static dg-project-tile${gold ? ' is-gold' : ''}"><span class="dg-logo-link" aria-hidden="true"><span class="dg-logo dg-project-art">${logo}</span></span><div class="dg-main"><h3><a href="${page}">${name}</a>${marks}</h3>${description ? `<p class="dg-tagline">${description}</p>` : ''}<p class="dg-meta">${category}${domain ? `<span class="dg-meta-site">${lineIconMarkup('globe', 13)}${esc(domain)}</span>` : ''}${by}</p></div></li>`;
  }).join('');
}

function categoryMark(project) {
  const src = thumbSrc(project?.image || '');
  if (!src.startsWith('/')) return '<span class="category-logo" aria-hidden="true"></span>';
  return `<span class="category-logo dg-project-art" aria-hidden="true"><img alt="" width="40" height="40" loading="lazy" decoding="async" src="${esc(src)}"></span>`;
}
export function categoryLinks(groups) {
  return groups.map(([name, items]) => {
    const sample = items.slice(0, 3).map(item => item.name).join(', ');
    return `<li><a href="${esc(categoryPath(name))}">${categoryMark(items[0])}<span><strong>${esc(name)}</strong>${sample ? `<small>${esc(sample)}</small>` : ''}</span><span aria-label="${items.length} products">${items.length}</span></a></li>`;
  }).join('');
}
