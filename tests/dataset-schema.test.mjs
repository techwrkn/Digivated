import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('launch dataset uses a data catalog and visible reuse license', async () => {
  const page = await readFile(new URL('../src/pages/indie-launch-data.astro', import.meta.url), 'utf8');
  assert.match(page, /'@type':'DataCatalog'/);
  assert.match(page, /includedInDataCatalog:\{'@type':'DataCatalog'/);
  assert.match(page, /isPartOf:\{'@type':'DataCatalog','@id':'https:\/\/digivated\.com\/indie-launch-data#data-catalog'\}/);
  assert.doesNotMatch(page, /isPartOf:\{'@id':'https:\/\/digivated\.com\/indie-launch-data#webpage'\}/);
  assert.match(page, /license:'https:\/\/digivated\.com\/indie-launch-data#data-reuse'/);
  assert.match(page, /<h3 id="data-reuse">Reuse and license<\/h3>/);
  assert.match(page, /attribution to Digivated, the observation date and method/);
  assert.doesNotMatch(page, /creativecommons\.org|CC BY|CC0/);
});
