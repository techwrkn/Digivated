import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { priceLabel, priceOffers, readPrice } from '../src/lib/listing-price.mjs';
import { editListing, submitListing } from '../server/v2-api.mjs';
import { renderProductPage } from '../server/wall-page.mjs';

const ID = '11111111-1111-4111-8111-111111111111';
const paid = { price_model: 'paid', price_cents: 999, price_period: 'month' };

test('a price is checked before it is saved', () => {
  assert.deepEqual(readPrice({ pricing: 'paid', priceAmount: '$9.99', pricePeriod: 'month' }).price, paid);
  assert.deepEqual(readPrice({ pricing: 'free', priceAmount: '9', pricePeriod: 'month' }).price, { price_model: 'free', price_cents: null, price_period: null });
  assert.deepEqual(readPrice({ pricing: '' }).price, { price_model: null, price_cents: null, price_period: null });
  assert.equal(readPrice({ pricing: 'paid', priceAmount: '1,200', pricePeriod: 'once' }).price.price_cents, 120000);
  for (const bad of [{ pricing: 'cheap' }, { pricing: 'paid' }, { pricing: 'paid', priceAmount: '0', pricePeriod: 'once' }, { pricing: 'paid', priceAmount: '-5', pricePeriod: 'once' }, { pricing: 'paid', priceAmount: '9.999', pricePeriod: 'once' }, { pricing: 'paid', priceAmount: '100001', pricePeriod: 'once' }, { pricing: 'paid', priceAmount: '9', pricePeriod: 'week' }]) assert.ok(readPrice(bad).error, JSON.stringify(bad));
});

test('words and offers say the same thing, and an unknown price says nothing', () => {
  assert.equal(priceLabel(paid), 'From $9.99 a month');
  assert.equal(priceLabel({ price_model: 'freemium', price_cents: 900, price_period: 'year' }), 'Free, with paid plans from $9 a year');
  assert.equal(priceOffers({ price_model: 'free' })[0].price, '0.00');
  assert.deepEqual(priceOffers({ price_model: 'freemium', price_cents: 900, price_period: 'year' }).map(offer => offer.price), ['0.00', '9.00']);
  for (const item of [{}, null, { price_model: null }, { price_model: 'paid' }]) { assert.equal(priceLabel(item), ''); assert.deepEqual(priceOffers(item), []); }
});

test('the product page shows the price and carries it in its data only when there is one', async () => {
  const source = (await readFile(new URL('../src/pages/wall-product.astro', import.meta.url), 'utf8')).split('noindex>')[1];
  const template = `<html><head><title>x</title><script type="application/ld+json">{}</script></head>${source}`;
  const page = price => renderProductPage(template, { slug: 'kit', name: 'Kit', tagline: 'A kit', category_slug: 'other', url: 'https://kit.example', ...price });
  const node = html => JSON.parse(/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1])['@graph'].find(item => item['@type'] === 'SoftwareApplication');
  assert.match(page(paid), /data-product-price>From \$9\.99 a month<\/p>/);
  assert.equal(node(page(paid)).offers[0].price, '9.99');
  assert.match(page({}), /data-product-price hidden><\/p>/);
  assert.equal(node(page({})).offers, undefined);
});

function table(fail) {
  const log = [];
  const query = {
    select: () => query, in: () => query, eq: () => query,
    update: changes => { log.push(changes); return query; },
    maybeSingle: async () => ({ data: { id: ID, slug: 'kit', name: 'Kit', url: 'https://kit.example/', status: 'active', ...log.at(-1) } }),
    then: done => done(fail ? { data: null, error: { code: '42703', message: 'no column' } } : { data: [] }),
  };
  return { log, from: () => query, rpc: async () => ({ data: { id: ID, status: 'queued', name: 'Kit' }, error: null }) };
}

test('an edit without a price leaves the saved price alone', async () => {
  const db = table();
  await editListing(db, { id: 'maker' }, { edit: ID, tagline: 'Kit', category: 'other' });
  assert.ok(!('price_model' in db.log[0]));
  await editListing(db, { id: 'maker' }, { edit: ID, tagline: 'Kit', category: 'other', pricing: 'paid', priceAmount: '9.99', pricePeriod: 'month' });
  assert.equal(db.log[1].price_cents, 999);
  await assert.rejects(editListing(db, { id: 'maker' }, { edit: ID, tagline: 'Kit', pricing: 'paid' }), error => error.status === 400);
});

test('a price that cannot be saved never undoes a launch', async () => {
  const quiet = console.error; console.error = () => {};
  try {
    const options = { store: async () => null, notify: async () => {} };
    assert.equal((await submitListing(table(true), { id: 'maker' }, {}, null, { ...options, price: paid })).id, ID);
    const db = table();
    await submitListing(db, { id: 'maker' }, {}, null, { ...options, price: paid });
    assert.deepEqual(db.log, [paid]);
  } finally { console.error = quiet; }
});

test('the database refuses half a price', async () => {
  const db = new PGlite();
  await db.exec('CREATE TABLE public.listings (id int)');
  await db.exec("INSERT INTO public.listings VALUES (0)");
  await db.exec(await readFile(new URL('../supabase/migrations/20261230062140_listing_price.sql', import.meta.url), 'utf8'));
  const add = (...row) => db.query('INSERT INTO public.listings VALUES (1,$1,$2,$3)', row);
  for (const row of [[null, null, null], ['free', null, null], ['freemium', null, null], ['freemium', 900, 'year'], ['paid', 999, 'month']]) await add(...row);
  for (const row of [['paid', null, null], ['paid', 999, null], ['free', 999, 'month'], [null, 999, 'month'], ['cheap', null, null], ['paid', 0, 'month']]) await assert.rejects(add(...row), JSON.stringify(row));
  await db.close();
});
