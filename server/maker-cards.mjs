import { HANDLE_PATTERN } from '../src/lib/creator-handle.mjs';
import { isPublicProfile } from './profile-visibility.mjs';
import { redisClient } from './submissions.mjs';

// Who made a product and who wrote a review, as every public page shows them.
// A failed lookup only hides the name, never the product or the review.

/** Public maker cards by account id. */
export async function profileMap(ids, redis = redisClient) {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  try {
    const records = await redis()(['MGET', ...unique.map(id => 'digivated:creator:profile:' + id)]);
    return new Map(records.flatMap((record, index) => {
      try {
        const profile = JSON.parse(record);
        if (!isPublicProfile(profile)) return [];
        const id = unique[index];
        const claimed = typeof profile.handle === 'string' && HANDLE_PATTERN.test(profile.handle) ? profile.handle : '';
        const handle = claimed || profile.slug || profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        return [[id, {
          handle: handle || 'maker-' + id.slice(0,8), name: profile.name, bio: profile.bio || '',
          // A claimed handle opens digivated.com/@handle; older profiles open by id.
          url: claimed ? '/@' + claimed : '/creator?id=' + id,
          ...(profile.hasLogo ? { logo_url: '/api/creator-profile?logo=' + id } : {}),
        }]];
      } catch { return []; }
    }));
  } catch { return new Map(); }
}

// Reviews carry their author's name only when the author posted them under it. Older ones stay unnamed.
export const namedKey = (listing, author) => `digivated:review:named:${listing}:${author}`;
export async function reviewAuthors(reviews, redis = redisClient) {
  if (!reviews.length) return new Map();
  try {
    const marks = await redis()(['MGET', ...reviews.map(review => namedKey(review.target_listing_id, review.reviewer_user_id))]);
    const named = reviews.filter((_, index) => marks[index]);
    const people = await profileMap(named.map(review => review.reviewer_user_id), redis);
    return new Map(named.flatMap(review => {
      const author = people.get(review.reviewer_user_id);
      return author ? [[review.id, { name: author.name, url: author.url, logo_url: author.logo_url || '' }]] : [];
    }));
  } catch { return new Map(); }
}
