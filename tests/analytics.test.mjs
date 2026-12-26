import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';

const source = readFileSync(new URL('../public/analytics.js', import.meta.url), 'utf8');

function load(hostname, path = '/news?q=private#story', { consent = 'granted', gpc = false, referrer = 'https://search.example/results?q=private' } = {}) {
  const calls = [];
  const listeners = new Map();
  const head = { appendChild: node => { head.tag = node; } };
  const store = new Map(consent ? [['digivated:consent:analytics', consent]] : []);
  const buttons = {};
  const banner = { hidden: true, querySelector: selector => (buttons[selector] ??= { addEventListener: (type, callback) => { buttons[selector].click = callback; } }) };
  const document = {
    readyState: 'complete',
    referrer,
    querySelector: selector => selector === '[data-cookie-consent]' ? banner : null,
    createElement: () => ({ dataset: {} }),
    addEventListener: (type, callback) => listeners.set(type, callback),
    head,
  };
  const window = {
    location: { hostname, href: `https://${hostname}${path}` },
    gtag: (...args) => calls.push(args),
  };
  const localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  runInNewContext(source, { window, document, URL, Date, Element: class {}, localStorage, navigator: { globalPrivacyControl: gpc } });
  return { window, calls, listeners, head, banner, buttons, store };
}

test('analytics runs only on the production hostname and removes query data', () => {
  const preview = load('preview.digivated.com');
  assert.equal(preview.calls.length, 0);
  assert.equal(preview.head.tag, undefined);
  const prod = load('digivated.com');
  assert.equal(prod.calls[1][2].page_location, 'https://digivated.com/news');
  assert.equal(prod.calls[1][2].page_referrer, 'https://search.example/results');
  assert.equal(prod.head.tag.async, true);
});

test('product events discard private and unknown details', () => {
  const { window, calls } = load('digivated.com');
  window.digivatedTrack('membership_checkout', { email: 'private@example.com' });
  window.digivatedTrack('news_category_select', { news_category: 'markets', search_term: 'private' });
  window.digivatedTrack('project_open', { project_category: 'AI & Tech', project_id: 'private' });
  window.digivatedTrack('unknown', { email: 'private@example.com' });
  assert.deepEqual(calls.slice(2).map(call => JSON.parse(JSON.stringify([call[1], call[2]]))), [
    ['membership_checkout', {}],
    ['news_category_select', { news_category: 'markets' }],
    ['project_open', { project_category: 'AI & Tech' }],
  ]);
});


test('GA4 receives validated campaign tags without private queries, email or fragments', () => {
  const { calls } = load('digivated.com', '/discover?utm_source=invstr&utm_medium=referral&utm_campaign=weekly_launches&utm_content=partner_card&utm_term=private&email=maker@example.com#private');
  assert.equal(calls[1][2].page_location, 'https://digivated.com/discover?utm_source=invstr&utm_medium=referral&utm_campaign=weekly_launches&utm_content=partner_card');
  const dirty = load('digivated.com', '/?utm_source=private%40example.com&utm_campaign=%3Cscript%3E');
  assert.equal(dirty.calls[1][2].page_location, 'https://digivated.com/');
});

test('Google Analytics waits for consent and a choice is remembered', () => {
  const fresh = load('digivated.com', '/', { consent: '' });
  assert.equal(fresh.head.tag, undefined);
  assert.equal(fresh.calls.length, 0);
  assert.equal(fresh.banner.hidden, false);
  fresh.buttons['[data-consent-accept]'].click();
  assert.equal(fresh.store.get('digivated:consent:analytics'), 'granted');
  assert.equal(fresh.banner.hidden, true);
  assert.equal(fresh.head.tag.async, true);

  const declined = load('digivated.com', '/', { consent: '' });
  declined.buttons['[data-consent-decline]'].click();
  assert.equal(declined.store.get('digivated:consent:analytics'), 'denied');
  assert.equal(declined.head.tag, undefined);

  const denied = load('digivated.com', '/', { consent: 'denied' });
  assert.equal(denied.head.tag, undefined);
  assert.equal(denied.banner.hidden, true);
});

test('Global Privacy Control counts as a refusal without showing the banner', () => {
  const gpc = load('digivated.com', '/', { consent: '', gpc: true });
  assert.equal(gpc.head.tag, undefined);
  assert.equal(gpc.banner.hidden, true);
});

test('AI referrals are counted by source name only, after consent', () => {
  const ai = load('digivated.com', '/faq', { referrer: 'https://chatgpt.com/c/private-conversation' });
  const event = ai.calls.find(call => call[0] === 'event' && call[1] === 'ai_referral');
  assert.deepEqual(JSON.parse(JSON.stringify(event[2])), { ai_source: 'chatgpt' });
  const utm = load('digivated.com', '/?utm_source=perplexity');
  assert.ok(utm.calls.some(call => call[1] === 'ai_referral' && call[2].ai_source === 'perplexity'));
  const declined = load('digivated.com', '/', { consent: 'denied', referrer: 'https://claude.ai/chat/private' });
  assert.equal(declined.calls.length, 0);
});
