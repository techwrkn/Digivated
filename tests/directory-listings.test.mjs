import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyDirectoryListingEvent, badgeSnippets, createDirectoryCheckout,
  autofillDirectory, createDirectoryListing, directoryAutofillFromHtml, inspectDirectoryBadge, listActiveDirectoryListings,
  setDirectoryVisibility, recheckDirectoryBadges, validateDirectoryListing, verifyDirectoryBadge,
} from '../server/directory-listings.mjs';

function fakeRedis() {
  const kv = new Map(), sets = new Map(), lists = new Map();
  const set = k => sets.get(k) || sets.set(k, new Set()).get(k);
  return async ([cmd, ...args]) => {
    switch (cmd) {
      case 'GET': return kv.get(args[0]) ?? null;
      case 'SET': kv.set(args[0], args[1]); return 'OK';
      case 'DEL': return Number(kv.delete(args[0]));
      case 'SADD': set(args[0]).add(args[1]); return 1;
      case 'SREM': set(args[0]).delete(args[1]); return 1;
      case 'SMEMBERS': return [...set(args[0])];
      case 'MGET': return args.map(k => kv.get(k) ?? null);
      case 'RPUSH': (lists.get(args[0]) || lists.set(args[0], []).get(args[0])).push(args[1]); return 1;
      case 'LTRIM': return 'OK';
      case 'INCR': { const n = Number(kv.get(args[0]) || 0) + 1; kv.set(args[0], String(n)); return n; }
      case 'EXPIRE': return 1;
      case 'EVAL': {
        const [, , record, domain, slug, all, json, id] = args;
        if (kv.has(domain)) return 'domain';
        if (kv.has(slug)) return 'slug';
        kv.set(record, json); kv.set(domain, id); kv.set(slug, id); set(all).add(id);
        return 'ok';
      }
      default: throw new Error('unexpected ' + cmd);
    }
  };
}
const body = {
  name: 'Example Launch', url: 'https://example-launch.com', submitUrl: 'https://example-launch.com/submit',
  badgeUrl: 'https://example-launch.com', description: 'A launch directory for indie makers shipping small products.',
  category: 'Launch', plan: 'free_badge', email: 'owner@example-launch.com',
};

test('validation rejects editorial duplicates, cross-domain badge pages and spam', () => {
  assert.throws(() => validateDirectoryListing({ ...body, url: 'https://uneed.best', submitUrl: 'https://uneed.best/submit', badgeUrl: 'https://uneed.best' }), /already/);
  assert.throws(() => validateDirectoryListing({ ...body, badgeUrl: 'https://other.example.com' }), /same domain/);
  assert.throws(() => validateDirectoryListing({ ...body, description: 'Buy backlinks fast from our backlink farm today please now.' }), /cannot be listed/);
  assert.throws(() => validateDirectoryListing({ ...body, company: 'x' }), /listing form/);
});

test('badge inspection requires a visible followed official badge', async () => {
  const redis = fakeRedis();
  const { listing, snippets } = await createDirectoryListing(redis, body);
  assert.equal(inspectDirectoryBadge(snippets.light, listing).ok, true);
  assert.equal(inspectDirectoryBadge(snippets.text.replace('Listed', 'Listed'), listing).ok, true);
  const nofollow = snippets.light.replace('data-digivated', 'rel="nofollow ugc" data-digivated');
  assert.match(inspectDirectoryBadge(nofollow, listing).problem, /nofollow/);
  const sponsored = snippets.dark.replace('data-digivated', 'rel="sponsored" data-digivated');
  assert.equal(inspectDirectoryBadge(sponsored, listing).ok, false);
  const hidden = snippets.text.replace('<a ', '<a style="display:none" ');
  assert.match(inspectDirectoryBadge(hidden, listing).problem, /hidden/);
  await assert.rejects(createDirectoryListing(redis, body), /already exists/);
});

test('free badge flow activates, recheck suspends after three failures', async () => {
  const redis = fakeRedis();
  const { listing, token, snippets } = await createDirectoryListing(redis, body);
  const good = async () => ({ html: snippets.light });
  const verified = await verifyDirectoryBadge(redis, listing.id, token, { readSite: good });
  assert.equal(verified.ok, true);
  assert.equal((await listActiveDirectoryListings(redis)).length, 1);
  const bad = async () => ({ html: '<html><body>gone</body></html>' });
  await recheckDirectoryBadges(redis, { readSite: bad });
  await recheckDirectoryBadges(redis, { readSite: bad });
  assert.equal((await listActiveDirectoryListings(redis)).length, 1);
  const third = await recheckDirectoryBadges(redis, { readSite: bad });
  assert.equal(third.suspended, 1);
  assert.equal((await listActiveDirectoryListings(redis)).length, 0);
});

test('$10 checkout and webhook activation are idempotent, refunds suspend', async () => {
  const redis = fakeRedis();
  const { listing, token } = await createDirectoryListing(redis, body);
  const env = { STRIPE_PRICE_DIRECTORY_LISTING: 'price_12345678', STRIPE_SECRET_KEY: 'sk_test_1234567890abcdef', STRIPE_WEBHOOK_SECRET: 'whsec_1234567890abcdef' };
  let form;
  const request = async (config, path, options) => {
    form = options.form;
    return { id: 'cs_test_123', url: 'https://checkout.stripe.com/c/pay/cs_test_123' };
  };
  const checkout = await createDirectoryCheckout(redis, listing.id, token, { env, request });
  assert.equal(checkout.amountCents, 1000);
  assert.equal(form['line_items[0][price]'], 'price_12345678');
  assert.equal(form['metadata[kind]'], 'directory_listing');
  const event = {
    type: 'checkout.session.completed',
    data: { object: {
      id: 'cs_test_123', object: 'checkout.session', mode: 'payment', payment_status: 'paid',
      currency: 'usd', amount_total: 1000, client_reference_id: listing.id,
      payment_intent: 'pi_123', customer: 'cus_123',
      metadata: { site: 'digivated', kind: 'directory_listing', directory_listing_id: listing.id },
    } },
  };
  assert.equal((await applyDirectoryListingEvent(event, redis)).granted, true);
  assert.equal((await applyDirectoryListingEvent(event, redis)).duplicate, true);
  const active = await listActiveDirectoryListings(redis);
  assert.equal(active[0].paid, true);
  assert.equal(active[0].dr, null);
  const wrongAmount = structuredClone(event);
  wrongAmount.data.object.amount_total = 900;
  wrongAmount.data.object.id = 'cs_test_999';
  assert.equal((await applyDirectoryListingEvent(wrongAmount, redis)).handled, false);
  const refund = { type: 'charge.refunded', data: { object: { payment_intent: 'pi_123', refunded: true, amount_refunded: 1000 } } };
  assert.equal((await applyDirectoryListingEvent(refund, redis)).handled, true);
  assert.equal((await listActiveDirectoryListings(redis)).length, 0);
  const indiepvp = structuredClone(event);
  indiepvp.data.object.metadata.site = 'indiepvp';
  assert.equal((await applyDirectoryListingEvent(indiepvp, redis)).handled, false);
});

test('autofill reads metadata, submit page, category and logo safely', async () => {
  const html = '<title>Example Launch | Indie launches</title><meta name="description" content="A launch directory for indie makers. Submit small products for review."><link rel="icon" href="/icon.png"><a href="/submit">Submit a product</a>';
  const found = directoryAutofillFromHtml(html, 'https://example-launch.com/');
  assert.equal(found.name, 'Example Launch');
  assert.equal(found.submitUrl, 'https://example-launch.com/submit');
  assert.equal(found.category, 'Launch');
  const filled = await autofillDirectory('https://example-launch.com', {
    readSite: async () => ({ html, url: 'https://example-launch.com/' }),
    readImage: async () => ({ type: 'image/png', data: 'aGVsbG8=' }),
  });
  assert.match(filled.logo, /^data:image\/png;base64,/);
});

test('plan choice and uploaded logo replace entry price and logo URL', async () => {
  const redis = fakeRedis();
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  let stored;
  const { listing } = await createDirectoryListing(redis, { ...body, plan: 'paid', logoImage: png }, {
    db: {}, store: async (db, image) => { stored = image; return 'https://example.supabase.co/storage/v1/object/public/wall-logos/test.png'; },
  });
  assert.equal(listing.plan, 'paid');
  assert.equal(listing.status, 'pending_payment');
  assert.equal(stored.type, 'image/png');
  assert.match(listing.logo, /wall-logos/);
  await assert.rejects(createDirectoryListing(fakeRedis(), { ...body, logoImage: 'data:image/png;base64,AAAA' }, { db: {} }), /valid image/);
});

test('owner visibility survives status updates and cannot activate a pending directory', async () => {
  const redis = fakeRedis();
  const { listing } = await createDirectoryListing(redis, body);
  const key = 'digivated:directory-listing:' + listing.id;
  await setDirectoryVisibility(redis, listing.id, true);
  await redis(['SET', key, JSON.stringify({ ...listing, status: 'active_paid' })]);
  await redis(['SADD', 'digivated:directory-listing:active', listing.id]);
  assert.equal((await listActiveDirectoryListings(redis)).length, 0);
  await setDirectoryVisibility(redis, listing.id, false);
  assert.equal((await listActiveDirectoryListings(redis))[0].status, 'active_paid');
  await redis(['SET', key, JSON.stringify(listing)]);
  assert.equal((await listActiveDirectoryListings(redis)).length, 0);
});
