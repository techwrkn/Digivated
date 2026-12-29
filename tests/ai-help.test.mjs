import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { findDocs, docs, readDoc } from '../server/mcp/docs.mjs';
import { findHelp, help, mainTopics } from '../server/mcp/help.mjs';
import { makeContext, searchAll } from '../server/mcp/data.mjs';
import { faq } from '../src/data/public-answers.mjs';

// What people type, and the answer they should get first.
const ASKED = {
  price: 'price', pricing: 'price', 'how much does it cost': 'price', 'is it free': 'free-place', 'free launch': 'free-place', refund: 'refunds', 'can I get my money back': 'refunds', 'cancel subscription': 'refunds',
  backlinks: 'backlink', 'dofollow backlink': 'backlink', 'how do I verify my badge': 'badge', 'how does ranking work': 'how-ranked', 'earn points for free': 'earn-points', 'when will my product go live': 'when', 'how do I launch': 'launch-steps', 'how to launch a product': 'launch-steps',
  'edit my listing': 'edit-listing', 'delete my account': 'delete-account', password: 'sign-in', 'log in problems': 'sign-in', support: 'contact', 'how long does my listing stay': 'how-long', advertise: 'guide-sponsor-fit',
  'is digivated legit': 'guide-legit-real', 'is it safe': 'guide-legit-real', 'who runs digivated': 'guide-legit-contact-faq', 'product hunt alternative': 'indie-platform', privacy: 'privacy', 'do you sell my data': 'privacy',
  'api key': 'api-need-a-key', 'rate limits': 'api-limits', 'what is mcp': 'ai-what-is-mcp', 'what is digivated': 'what-is', 'how does it work': 'what-is', 'verified reviews': 'guide-feedback-reviews', 'can I vote for my own product': 'guide-integrity-own-vote',
};

test('a plain question finds the answer a person would point to', () => {
  for (const [question, id] of Object.entries(ASKED)) assert.equal(findHelp(question)[0]?.item.id, id, question);
});

test('a question Digivated has not answered finds nothing', () => {
  for (const question of ['what will the weather be tomorrow', 'recipe for banana bread', '', '   ', '???']) assert.deepEqual(findHelp(question), [], question);
});

test('every published answer is there once, with a page that exists', () => {
  assert.equal(new Set(help.map(item => item.id)).size, help.length);
  assert.deepEqual(faq.filter(item => !help.some(entry => entry.id === item.id && entry.text === item.answer)), []);
  assert.deepEqual(mainTopics.map(item => item.id), [...faq.map(item => item.id), 'launch-steps']);
  for (const { id, title, text, path } of help) {
    assert.match(id, /^[a-z0-9-]{2,60}$/);
    assert.ok(title.length > 8 && text.length > 30, id);
    const page = path.split('#')[0].slice(1), file = [`src/pages/${page}.astro`, `src/pages/${page}/index.astro`].find(existsSync);
    assert.ok(file, `${id} points to a page that is not there: ${path}`);
    // The page prints the list this answer comes from, and every answer carries its id.
    if (path.includes('#') && !path.startsWith('/developers/api')) assert.match(readFileSync(file, 'utf8'), /<Answer [^>]*id=\{(?:item|same)\.id\}/, id);
  }
});

test('next to products, only an answer that covers the question is shown', async () => {
  // Without a database only help and the tool list answer, and the others are named as missing.
  const ctx = makeContext({});
  const price = await searchAll(ctx, { query: 'price' });
  assert.equal(price.results[0].id, 'help:price');
  const app = await searchAll(ctx, { query: 'calendar app for remote teams' });
  assert.deepEqual(app.results.filter(item => item.type === 'help'), []);
});

test('the documentation finds pages by what they are about', () => {
  assert.equal(new Set(docs().map(item => item.id)).size, docs().length);
  const first = query => findDocs({ query }).results[0]?.id;
  assert.equal(first('price'), 'pricing');
  assert.equal(first('how do I connect claude'), 'connect-claude');
  assert.equal(first('vs code'), 'connect-vscode');
  assert.equal(first('authentication'), 'auth');
  assert.equal(first('rate limit'), 'api-limits');
  assert.equal(first('pagination'), 'api-paging');
  assert.equal(first('retry'), 'api-retries');
  for (const words of ['sandbox', 'test mode', 'test key', 'staging']) assert.equal(first(words), 'api-sandbox', words);
  assert.equal(first('launch links'), 'api-launch-link');
  assert.equal(first('how to launch'), 'launch-steps');
  assert.equal(first('get badge code'), 'get_badge');
  assert.equal(first('create checkout'), 'create_checkout');
  assert.equal(first('how does it work'), 'guide');
  for (const { id } of docs()) assert.ok(readDoc(id).text.length > 40, id);
});
