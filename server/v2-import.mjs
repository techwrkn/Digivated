// Copies Digivated's published projects onto The Floor. Safe to run more than
// once: each project is keyed by its legacy id, and existing paid makers are
// grandfathered as Founding Makers with 15 permanent points.
import { projectPublic } from './admin-store.mjs';
import { stripePlanFor } from './stripe-billing.mjs';
import { redisClient } from './submissions.mjs';
import { guestLinkKey } from './guest-makers.mjs';
import { action, listingFields, UUID, v2db } from './v2-store.mjs';

// A description longer than a tagline is cut at a word and marked with an ellipsis.
export function shortTagline(text) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= 130) return clean;
  return clean.slice(0, 129).replace(/\s+\S*$/, '').replace(/[\s,;:.\u2013\u2014-]+$/, '') + '\u2026';
}
import { nameSlug } from '../src/lib/public-slug.mjs';

function category(item) {
  const name = item.category?.toLowerCase() || '';
  if (item.ai || /\bai\b/.test(name)) return 'ai';
  return ['developer-tools','productivity','design','marketing','business'].find(
    key => name.includes(key.split('-')[0])) || 'other';
}

export async function importLegacy({ write = false, redis = redisClient(), db = write ? v2db() : null } = {}) {
  const paid = new Set();
  const known = new Map();
  const report = { published: 0, imported: 0, withoutOwner: 0, foundingMakers: 0, invalid: 0 };
  const paidAccount = async id => {
    if (!known.has(id)) known.set(id, stripePlanFor(redis, id));
    return (await known.get(id)) !== 'free';
  };

  let cursor = '0';
  do {
    const page = await redis(['SCAN', cursor, 'MATCH', 'digivated:stripe:account:*', 'COUNT', '200']);
    if (!Array.isArray(page) || !Array.isArray(page[1])) throw new Error('Cannot read Stripe account index.');
    cursor = String(page[0]);
    for (const key of page[1]) {
      const id = key.split(':').at(-1);
      if (UUID.test(id) && await paidAccount(id)) paid.add(id);
    }
  } while (cursor !== '0');

  for (const id of paid) {
    if (write) await action(db, 'grandfather', id);
    report.foundingMakers++;
  }

  for (let offset = 0; ; offset += 100) {
    const ids = await redis(['ZRANGE', 'digivated:public:submissions', offset, offset + 99]);
    if (!Array.isArray(ids)) throw new Error('Cannot read the public project index.');
    if (!ids.length) break;
    const [records, owners] = await Promise.all([
      redis(['MGET', ...ids.map(id => 'digivated:submission:' + id)]),
      redis(['MGET', ...ids.map(id => 'digivated:submission:maker:' + id)]),
    ]);
    if (!Array.isArray(records) || !Array.isArray(owners)) throw new Error('Cannot read public projects.');
    for (const [i, raw] of records.entries()) {
      const record = JSON.parse(raw || 'null');
      if (!record) continue;
      const item = projectPublic(record);
      if (!item) continue;
      report.published++;
      // A maker without an account owns the launch through its automatic guest profile.
      const actor = record.accountId || owners[i] || String(await redis(['GET', guestLinkKey(record.id)]) || '');
      if (!UUID.test(actor || '')) {
        report.withoutOwner++;
        continue;
      }
      const time = [record.createdAt, item.publishedAt, item.date].map(Date.parse).find(Number.isFinite);
      let fields;
      try {
        fields = listingFields({
          // Older directory slugs end in the record's UUID; the Floor uses the plain name.
          slug: nameSlug(String(record.slug || item.name).replace(/-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, ''), 64),
          name: item.name.slice(0, 70),
          tagline: shortTagline(String(item.description || item.name)),
          description: String(item.description || '').slice(0, 4000), category: category(item),
          url: item.url, logo: item.image ? new URL(item.image, 'https://digivated.com').href : null,
        });
        // Directory logos are served by Digivated itself. A site-relative path loads on
        // every domain the site runs on, which the img-src 'self' policy requires.
        if (fields.logo?.startsWith('https://digivated.com/')) fields.logo = fields.logo.slice('https://digivated.com'.length);
      } catch {
        report.invalid++;
        continue;
      }
      if (write) await action(db, 'import', actor, {
        ...fields, legacyRef: item.id, dofollow: paid.has(actor) || await paidAccount(actor),
        createdAt: new Date(time ?? 0).toISOString(),
      });
      report.imported++;
    }
  }
  return report;
}
