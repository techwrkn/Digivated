import test from 'node:test';
import assert from 'node:assert/strict';
import { editListing } from '../server/v2-api.mjs';

const ID = '11111111-1111-4111-8111-111111111111';
const PNG = 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(16)]).toString('base64');
const stored = { id: ID, slug: 'fieldnotes', name: 'Fieldnotes', url: 'https://fieldnotes.app/', status: 'active' };

// Records every filter and change, and answers like the listings table does.
function table(owner = 'maker-1') {
  const log = { filters: [], changes: null };
  const query = {
    select: () => query, in: () => query,
    eq: (column, value) => { log.filters.push([column, value]); return query; },
    update: changes => { log.changes = changes; return query; },
    maybeSingle: async () => ({ data: log.filters.some(([column, value]) => column === 'user_id' && value !== owner) ? null : { ...stored, ...log.changes } }),
  };
  return { log, from: () => query };
}

test('an owner changes the words and logo, and nothing else', async () => {
  const db = table();
  const { listing } = await editListing(db, { id: 'maker-1' }, {
    edit: ID, tagline: 'Notes that stay put.', description: 'Longer.', category: 'productivity', logoImage: PNG,
    name: 'Someone else', url: 'https://evil.example', slug: 'other', total_points: 999, status: 'active', is_dofollow: true,
  }, async () => 'https://x.supabase.co/logo.png');
  assert.deepEqual(db.log.changes, { tagline: 'Notes that stay put.', description: 'Longer.', category_slug: 'productivity', logo_url: 'https://x.supabase.co/logo.png' });
  assert.equal(listing.name, 'Fieldnotes');
  assert.ok(db.log.filters.filter(([column]) => column === 'user_id').length === 2, 'both the read and the write are limited to the owner');
});

test('the logo stays when no new one is sent', async () => {
  const db = table();
  await editListing(db, { id: 'maker-1' }, { edit: ID, tagline: 'Same logo.', category: 'nope' }, async () => assert.fail('nothing to store'));
  assert.deepEqual(db.log.changes, { tagline: 'Same logo.', description: '', category_slug: 'other' });
});

test('other people’s listings and bad input are refused before anything is written', async () => {
  const db = table();
  await assert.rejects(editListing(db, { id: 'someone-else' }, { edit: ID, tagline: 'Mine now' }), error => error.status === 404);
  await assert.rejects(editListing(table(), { id: 'maker-1' }, { edit: 'x', tagline: 'a' }), error => error.status === 400);
  await assert.rejects(editListing(table(), { id: 'maker-1' }, { edit: ID, tagline: '' }), error => error.status === 400);
  await assert.rejects(editListing(table(), { id: 'maker-1' }, { edit: ID, tagline: 'ok', logoImage: 'data:image/png;base64,AAAAAAAAAAAAAAAAAAAA' }), error => error.status === 400);
  assert.equal(db.log.changes, null);
});
