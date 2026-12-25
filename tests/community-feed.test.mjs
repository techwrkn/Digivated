import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayOrder, mixFeed, splitPost, titleRepeats } from '../src/lib/community-feed.mjs';
import { THREAD_TITLE_MAX } from '../src/data/forums.mjs';

test('one box becomes a title and details', () => {
  assert.deepEqual(splitPost('Just shipped dark mode'), { title: 'Just shipped dark mode', body: '' });
  assert.deepEqual(splitPost('What would you change?\n\nThe page is https://example.com'), { title: 'What would you change?', body: 'The page is https://example.com' });
  // A second line too short to stand alone joins the first.
  assert.deepEqual(splitPost('What would you change?\nThanks'), { title: 'What would you change? Thanks', body: '' });
  assert.ok(splitPost('Hi').problem);
  assert.ok(splitPost('   ').problem);
  assert.ok(splitPost('a'.repeat(4001)).problem);
});

test('a long opening is cut at a word, keeps every word in the body, and is not shown twice', () => {
  const text = 'I have been working on this product for almost a year and I still cannot tell whether the first screen explains what it does to someone new.';
  const { title, body } = splitPost(text);
  assert.ok(title.length <= THREAD_TITLE_MAX && title.endsWith('…'));
  assert.equal(body, text);
  assert.equal(titleRepeats(title, body), true);
  assert.equal(titleRepeats('What would you change?', 'The page is live.'), false);
});

const thread = (id, at, extra = {}) => ({ id, createdAt: at, votes: 0, comments: 0, ...extra });
test('a conversation outranks launches for a week, and pinned threads lead', () => {
  const threads = [thread('old', '2026-12-01T00:00:00Z', { pinned: true }), thread('talk', '2026-12-20T00:00:00Z'), thread('quiet', '2026-12-10T00:00:00Z')];
  const launches = [{ id: 'new', created_at: '2026-12-22T00:00:00Z' }, { id: 'later', created_at: '2026-12-24T00:00:00Z' }];
  assert.deepEqual(mixFeed({ threads, launches }).map(item => item.id), ['t-old', 't-talk', 'l-later', 'l-new', 't-quiet']);
});

test('people to meet are spread through the feed and never repeat', () => {
  const launches = Array.from({ length: 12 }, (_, i) => ({ id: i, created_at: new Date(Date.UTC(2026, 11, 20 - i)).toISOString() }));
  const mixed = mixFeed({ launches, asks: [{ id: 'x' }, { id: 'y' }] });
  assert.deepEqual(mixed.map((item, index) => item.kind === 'ask' ? index : -1).filter(index => index >= 0), [2, 8]);
  assert.equal(mixed.length, 14);
  assert.deepEqual(mixFeed({ asks: [{ id: 'x' }] }), []);
});

test('a busy day keeps its two strongest launches and shelves the others once', () => {
  const launches = Array.from({ length: 7 }, (_, i) => ({ id: i, created_at: `2026-12-21T0${i}:00:00Z`, total_points: i === 3 ? 90 : i === 0 ? 50 : 1 }));
  const mixed = mixFeed({ launches: [...launches, { id: 'eve', created_at: '2026-12-20T00:00:00Z' }] });
  assert.deepEqual(mixed.map(item => item.id), ['l-3', 'l-0', 's-2026-12-21', 'l-eve']);
  assert.deepEqual(mixed[2].products.map(product => product.id).sort(), [1, 2, 4, 5, 6]);
});

test('the introductions change once a day', () => {
  const people = Array.from({ length: 20 }, (_, i) => ({ id: 'p' + i })), noon = Date.UTC(2026, 11, 25, 12);
  assert.deepEqual(dayOrder(people, noon), dayOrder([...people].reverse(), noon + 3_600_000));
  assert.notDeepEqual(dayOrder(people, noon), dayOrder(people, noon + 86_400_000));
});
