// Logos for new Floor listings are uploaded, never linked: the site only shows
// images from itself and its Supabase project (img-src), and an uploaded copy
// cannot change or disappear after review.
import { randomUUID } from 'node:crypto';
import { V2Error } from './v2-store.mjs';

export const LOGO_BUCKET = 'wall-logos';
export const LOGO_MAX_BYTES = 300_000;
// Room for a base64 logo at the size limit plus the listing's text fields.
export const LISTING_BODY_LIMIT = 460_000;

const DATA_URL = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const signature = {
  png: bytes => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  jpeg: bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  webp: bytes => bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
};

// Accepts a PNG, JPEG or WebP data URL and checks the bytes really are that format.
export function logoImage(data) {
  const match = typeof data === 'string' && data.length < LISTING_BODY_LIMIT && data.match(DATA_URL);
  if (!match) throw new V2Error(400, 'Add your logo as a PNG, JPG or WebP image.');
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length < 12 || !signature[match[1]](bytes)) throw new V2Error(400, 'That logo file isn’t a valid image.');
  if (bytes.length > LOGO_MAX_BYTES) throw new V2Error(413, 'Use a logo smaller than 300 KB.');
  return { bytes, type: 'image/' + match[1], ext: match[1] === 'jpeg' ? 'jpg' : match[1] };
}

// Stores the logo under a random name (no account id in the public URL) and returns its public URL.
export async function storeLogo(db, image) {
  const path = randomUUID() + '.' + image.ext;
  const bucket = db.storage.from(LOGO_BUCKET);
  const { error } = await bucket.upload(path, image.bytes, { contentType: image.type, upsert: false, cacheControl: '31536000' });
  if (error) {
    console.error('Digivated v2 logo upload failed', error.statusCode || error.name || '');
    throw new V2Error(503, 'Logo upload is unavailable. Try again shortly.');
  }
  return bucket.getPublicUrl(path).data.publicUrl;
}
