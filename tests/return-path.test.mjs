import test from 'node:test';
import assert from 'node:assert/strict';
import { returnPath } from '../src/lib/return-path.mjs';

test('signing in from a product page leads back to it, and nowhere off the site', () => {
  assert.equal(returnPath('/p/indiepvp').path, '/p/indiepvp');
  assert.equal(returnPath('/p/indiepvp#badge').path, '/p/indiepvp#badge', 'badge emails lead to the badge');
  for (const bad of ['/p/indiepvp#other', '/p/', '/p/a/b', '/p/../admin', '//evil.example', '/p/x?next=//evil.example', 'https://evil.example/p/x']) assert.equal(returnPath(bad).path, '', bad);
});

test('signing in from the approval page of an AI app leads back to that request only', () => {
  const page = '/oauth/consent?request=' + 'a'.repeat(32);
  assert.deepEqual(returnPath(page), { path: page, submit: false, community: false, connect: true });
  for (const bad of ['/oauth/consent', '/oauth/consent?request=', page + '&next=//evil.example', '/oauth/authorize?client_id=x', '/oauth/consent?request=<script>aaaaaaaaaaaaaaaaaaaa']) assert.equal(returnPath(bad).path, '', bad);
});
