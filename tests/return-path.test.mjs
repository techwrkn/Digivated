import test from 'node:test';
import assert from 'node:assert/strict';
import { returnPath } from '../src/lib/return-path.mjs';

test('signing in from a product page leads back to it, and nowhere off the site', () => {
  assert.equal(returnPath('/p/indiepvp').path, '/p/indiepvp');
  assert.equal(returnPath('/p/indiepvp#badge').path, '/p/indiepvp#badge', 'badge emails lead to the badge');
  for (const bad of ['/p/indiepvp#other', '/p/', '/p/a/b', '/p/../admin', '//evil.example', '/p/x?next=//evil.example', 'https://evil.example/p/x']) assert.equal(returnPath(bad).path, '', bad);
});
