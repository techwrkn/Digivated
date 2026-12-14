import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEdit } from '../server/admin-store.mjs';
import { launchFields } from '../server/launch-pages.mjs';
import { allowsListingEdit, buildOwnerEdit, editScheduledDescription } from '../server/listing-edit.mjs';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFJkAAAAASUVORK5CYII=';
const row = {
  id: 'project-one', revision: 2, name: 'Same name', creator: 'Creator', email: 'owner@example.com',
  description: 'An independent project to help creators build.', url: 'https://example.com', category: 'Apps',
  status: 'approved', consent: true, date: '2026-11-01T00:00:00.000Z', image: png, pick: true,
  pagePublished: true,
  page: { bio: 'Bio', alt: '', ctaLabel: 'Visit project', ctaUrl: 'https://example.com', consent: true, gallery: [{ image: png, alt: 'Settings screen' }] },
};

test('an owner edit cannot rename, unpublish, or change status', () => {
  const edit = buildOwnerEdit(row, { description: 'A clearer tagline for the same launch.', status: 'featured', name: 'Hacked', gallery: [{ keep: 0, alt: 'Settings screen' }, { image: png, alt: 'Second shot' }] });
  assert.equal(edit.name, 'Same name');
  assert.equal(edit.status, 'approved');
  assert.equal(edit.preservePublication, true);
  const saved = validateEdit('submission', edit, row);
  assert.equal(saved.pagePublished, true);
  assert.equal(saved.description, 'A clearer tagline for the same launch.');
  assert.equal(saved.page.gallery.length, 2);
  assert.equal(saved.name, 'Same name');
  assert.equal(saved.status, 'approved');
  assert.equal(saved.pick, true);
});

test('a page save without the owner flag still unpublishes when it is not explicitly published', () => {
  const edit = buildOwnerEdit(row, { description: row.description, gallery: [{ keep: 0 }] });
  const fields = launchFields({ ...edit, preservePublication: false }, row);
  assert.equal(fields.pagePublished, false);
  assert.equal(launchFields({ page: edit.page, url: row.url, status: row.status }, row).pagePublished, false);
});

test('listing edits stay on the same site', () => {
  const headers = { 'content-type': 'application/json', origin: 'https://digivated.com' };
  assert.equal(allowsListingEdit({ headers }, {}), true);
  assert.equal(allowsListingEdit({ headers: { ...headers, 'sec-fetch-site': 'cross-site' } }, {}), false);
  assert.equal(allowsListingEdit({ headers: { ...headers, origin: 'https://evil.example' } }, { VERCEL: '1', VERCEL_ENV: 'production' }), false);
  assert.equal(allowsListingEdit({ headers: { ...headers, origin: 'http://127.0.0.1:4321' } }, { VERCEL: '0' }), true);
});

test('scheduled owner copy edit updates only description and revision, not the badge or date', async () => {
  const scheduled = {
    ...row, accountId: 'maker-one', status: 'pending', pagePublished: false,
    launch: { kind: 'free', scheduledAt: '2026-12-14T14:00:00.000Z', badgeVerifiedAt: '2026-12-13T04:35:00.000Z' },
  };
  const description = 'Discover indie startups in head-to-head matchups.';
  const redis = async args => {
    assert.deepEqual(args.slice(2,5), [1,'digivated:submission:project-one',2]);
    assert.deepEqual(JSON.parse(args[5]), { ...scheduled, description, revision: 3 });
    return 1;
  };
  assert.equal(await editScheduledDescription(redis, scheduled, 'maker-one', description), description);
  await assert.rejects(() => editScheduledDescription(redis, scheduled, 'another-maker', description), {status:404});
  await assert.rejects(() => editScheduledDescription(redis, {...scheduled,status:'approved'}, 'maker-one', description), {status:404});
  await assert.rejects(() => editScheduledDescription(redis, scheduled, 'maker-one', 'Too short'), {status:400});
  await assert.rejects(() => editScheduledDescription(async () => 0, scheduled, 'maker-one', description), {status:409});
});

test('an owner can change category, pricing, social link and logo, but not the name or link', () => {
  const edit = buildOwnerEdit(row, { description: row.description, category: 'Productivity', pricing: 'Freemium', socialUrl: 'https://x.com/maker', logo: png, url: 'https://elsewhere.example', name: 'Renamed' });
  const saved = validateEdit('submission', edit, row);
  assert.equal(saved.category, 'Productivity');
  assert.equal(saved.pricing, 'Freemium');
  assert.equal(saved.socialUrl, 'https://x.com/maker');
  assert.equal(saved.image, png);
  assert.equal(saved.name, 'Same name');
  assert.equal(new URL(saved.url).hostname, 'example.com');
  assert.equal(saved.status, 'approved');
  assert.equal(saved.pagePublished, true);
});

test('owner edits reject unknown categories, pricing, bad links and non-image logos', () => {
  assert.throws(() => buildOwnerEdit(row, { category: 'Apps' }), { status: 400 });
  assert.throws(() => buildOwnerEdit(row, { category: 'Made up' }), { status: 400 });
  assert.throws(() => buildOwnerEdit(row, { pricing: 'Expensive' }), { status: 400 });
  assert.throws(() => buildOwnerEdit(row, { socialUrl: 'javascript:alert(1)' }), { status: 400 });
  assert.throws(() => buildOwnerEdit(row, { logo: 'data:image/svg+xml;base64,PHN2Zz4=' }), { status: 400 });
});

test('clearing pricing or the social link removes them; leaving them out keeps them', () => {
  const priced = { ...row, pricing: 'Paid', socialUrl: 'https://x.com/old' };
  const kept = validateEdit('submission', buildOwnerEdit(priced, { description: row.description }), priced);
  assert.equal(kept.pricing, 'Paid');
  assert.equal(kept.socialUrl, 'https://x.com/old');
  const cleared = validateEdit('submission', buildOwnerEdit(priced, { pricing: '', socialUrl: '' }), priced);
  assert.equal(cleared.pricing, undefined);
  assert.equal(cleared.socialUrl, '');
});

test('admin saves without a pricing field keep the stored pricing', () => {
  const priced = { ...row, pricing: 'Open source' };
  const saved = validateEdit('submission', { ...priced, revision: priced.revision, pick: true }, priced);
  assert.equal(saved.pricing, 'Open source');
});
