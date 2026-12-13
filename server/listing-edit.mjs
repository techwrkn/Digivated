import { AdminError } from './admin-auth.mjs';
import { isDigivatedPick, saveRecord } from './admin-store.mjs';

// Same-site only. Production stays on the configured origin. Preview and local
// dev can save from their own origin so makers can edit without opening production.
export function allowsListingEdit(req, env = process.env) {
  if (req.headers?.['sec-fetch-site'] === 'cross-site') return false;
  if (!/^application\/json(?:;|$)/i.test(req.headers?.['content-type'] || '')) return false;
  const origin = req.headers?.origin || '';
  const allowed = env.SUBMISSIONS_ORIGIN || 'https://digivated.com';
  if (origin === allowed) return true;
  if (env.VERCEL === '1' && env.VERCEL_ENV && env.VERCEL_ENV !== 'production' && env.VERCEL_URL && origin === `https://${env.VERCEL_URL}`) return true;
  if (env.VERCEL !== '1' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  return false;
}

export function ownerGallery(items, previousGallery = []) {
  if (!Array.isArray(items) || items.length > 3) throw new AdminError(400, 'Use up to three gallery screenshots.');
  return items.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new AdminError(400, `Check screenshot ${index + 1}.`);
    if (Number.isInteger(item.keep)) {
      const prior = previousGallery[item.keep];
      if (!prior?.image) throw new AdminError(400, 'That screenshot is no longer on the page. Reload and try again.');
      const alt = typeof item.alt === 'string' && item.alt.trim() ? item.alt.trim() : prior.alt;
      return { image: prior.image, alt };
    }
    if (typeof item.image !== 'string' || !item.image.startsWith('data:image/')) throw new AdminError(400, 'Use a JPG, PNG, or WebP screenshot.');
    const alt = typeof item.alt === 'string' && item.alt.trim() ? item.alt.trim().slice(0, 240) : 'Screenshot';
    return { image: item.image, alt };
  });
}

// Copies the stored record and changes only the tagline and gallery.
// Name, URL, status, and picks stay as they are, so this cannot feature or rename a project.
export function buildOwnerEdit(row, patch = {}) {
  if (!row?.id) throw new AdminError(404, 'That project is not in your account.');
  const description = (typeof patch.description === 'string' ? patch.description : row.description || '').trim();
  if (description.length < 20 || description.length > 600) throw new AdminError(400, 'Use a tagline of 20 to 600 characters.');
  const edit = {
    id: row.id,
    revision: Number.isInteger(row.revision) ? row.revision : 0,
    name: row.name,
    creator: row.creator,
    url: row.url,
    description,
    category: row.category,
    status: row.status,
    socialUrl: row.socialUrl || '',
    reviewFeedback: row.reviewFeedback || '',
    pick: isDigivatedPick(row),
  };
  if (Object.prototype.hasOwnProperty.call(patch, 'gallery')) {
    edit.page = {
      bio: row.page?.bio || '',
      alt: row.page?.alt || '',
      ctaLabel: row.page?.ctaLabel || 'Visit project',
      ctaUrl: row.page?.ctaUrl || row.url,
      consent: row.page?.consent === true,
      gallery: ownerGallery(patch.gallery, row.page?.gallery || []),
    };
    edit.preservePublication = true;
  }
  return edit;
}

export async function editOwnedListing(redis, row, patch) {
  return saveRecord(redis, 'submission', buildOwnerEdit(row, patch));
}

export function canEditScheduledDescription(row, accountId) {
  return !!accountId && row?.accountId === accountId && row.consent === true &&
    row.status === 'pending' && row.launch?.kind === 'free' &&
    Boolean(row.launch.badgeVerifiedAt || row.launch.ownerApprovedAt);
}

export async function editScheduledDescription(redis, row, accountId, value) {
  if (!canEditScheduledDescription(row, accountId)) throw new AdminError(404, 'That scheduled launch is not editable from this account.');
  const description = typeof value === 'string' ? value.trim() : '';
  if (description.length < 20 || description.length > 600) throw new AdminError(400, 'Use a description of 20 to 600 characters.');
  const revision = row.revision || 0;
  // Change only the private record. The queue, badge, URL and public indexes stay as-is.
  const saved = await redis(['EVAL', `
    local raw=redis.call('GET',KEYS[1])
    if not raw or (cjson.decode(raw).revision or 0)~=tonumber(ARGV[1]) then return 0 end
    redis.call('SET',KEYS[1],ARGV[2])
    return 1`, 1, `digivated:submission:${row.id}`, revision, JSON.stringify({ ...row, description, revision: revision + 1 })]);
  if (saved !== 1) throw new AdminError(409, 'The launch changed while you were editing. Reload before saving.');
  return description;
}
