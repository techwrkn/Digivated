// Readable public URLs derived from names. No stored slug column: the same
// name and id always produce the same path, and a short id suffix keeps collisions apart.

const RESERVED = new Set(['listing', 'new', 'api', 'id']);

export function nameSlug(value, max = 48) {
  const base = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
  return base || 'item';
}

export function slugSuffix(id) {
  const compact = String(id || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return compact.slice(0, 6) || 'item';
}

// Stable unique slug used when a full directory is not in hand, and as the
// collision form when another record already owns the bare name.
export function fallbackSlug(name, id) {
  const base = nameSlug(name);
  const suffix = slugSuffix(id);
  const slug = `${base}-${suffix}`.replace(/-+/g, '-').replace(/-+$/g, '').slice(0, 80);
  if (RESERVED.has(slug) || RESERVED.has(base)) return `item-${suffix}`;
  return slug;
}

// Earlier ids keep the bare name. Later ids with the same name get a suffix.
// Sorting by id (not by date) keeps a URL from moving when a timestamp changes.
export function assignSlugs(items) {
  const sorted = [...items].filter(item => item && item.id).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const used = new Set(RESERVED);
  const map = new Map();
  for (const item of sorted) {
    const base = nameSlug(item.name);
    let slug = RESERVED.has(base) ? '' : base;
    if (!slug || used.has(slug)) {
      slug = fallbackSlug(item.name, item.id);
      let n = 2;
      while (used.has(slug)) {
        slug = `${fallbackSlug(item.name, item.id)}-${n}`;
        n += 1;
      }
    }
    used.add(slug);
    map.set(String(item.id), slug);
  }
  return map;
}

export function projectSlugFor(record, slugs) {
  const id = String(record?.id || '');
  const chosen = slugs?.get?.(id);
  return chosen || fallbackSlug(record?.name, id);
}

export function projectPathFor(record, slugs) {
  return `/projects/${projectSlugFor(record, slugs)}`;
}

export function creatorSlugFor(record, slugs) {
  const id = String(record?.id || '');
  const chosen = slugs?.get?.(id);
  return chosen || fallbackSlug(record?.name || 'creator', id);
}

export function creatorPath(record, slugs) {
  return `/creator/${creatorSlugFor(record, slugs)}`;
}

export function categorySlug(name) {
  return nameSlug(name, 80);
}

export function categoryPath(name) {
  return `/categories/${categorySlug(name)}`;
}

// Search snippets cut on a word boundary. No ellipsis character: a clipped
// description should end on a whole word.
// Words that read badly at the end of a cut title or description.
const DANGLING = new Set('a an and as at about after before by can for from in into is are be it its of on or our over per so than that the their to under up via we with within without you your'.split(' '));

// Like clipText, but keeps whole sentences when they fit and never ends on a dangling word,
// so titles and descriptions read as finished phrases.
export function clipPhrase(value, max = 155) {
  const plain = String(value || '').replace(/\s+/g, ' ').trim();
  if (plain.length <= max) return plain;
  let whole = '';
  for (const sentence of plain.match(/[^.!?]+[.!?]+(?=\s|$)/g) || []) {
    const next = `${whole} ${sentence.trim()}`.trim();
    if (next.length > max) break;
    whole = next;
  }
  if (whole.length >= Math.min(40, Math.floor(max * 0.4))) return whole;
  const words = clipText(plain, max).split(' ');
  while (words.length > 2 && DANGLING.has(words.at(-1).toLowerCase().replace(/[^a-z]/g, ''))) words.pop();
  return words.join(' ').replace(/[\s,;:.|/\\-]+$/g, '');
}

export function clipText(value, max = 155) {
  const plain = String(value || '').replace(/\s+/g, ' ').trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  const space = cut.lastIndexOf(' ');
  const base = (space >= Math.min(40, Math.floor(max * 0.5)) ? cut.slice(0, space) : cut);
  return base.replace(/[\s,;:.|/\\-]+$/g, '');
}
