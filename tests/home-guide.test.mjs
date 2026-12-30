import test from 'node:test';
import assert from 'node:assert/strict';
import { busyPage, homeGuide } from '../src/lib/home-guide.mjs';

const iphone = tail => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;
const android = tail => `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) ${tail}`;

test('each phone browser gets its own guide', () => {
  for (const [agent, id] of [
    [iphone('Version/27.1 Mobile/15E148 Safari/604.1'), 'safari-lines'],
    [iphone('Version/26.0 Mobile/15E148 Safari/604.1'), 'safari-dots'],
    [iphone('Version/17.4 Mobile/15E148 Safari/604.1'), 'safari-share'],
    [iphone('CriOS/148.0 Mobile/15E148 Safari/604.1'), 'chrome-ios'],
    [iphone('FxiOS/140.0 Mobile/15E148 Safari/605.1.15'), 'other-ios'],
    [android('Chrome/148.0.0.0 Mobile Safari/537.36'), 'chrome-android'],
    [android('SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36'), 'other-android'],
  ]) assert.equal(homeGuide(agent)?.id, id, agent);
});

test('computers, in-app browsers and crawlers get none', () => {
  for (const agent of [
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15',
    iphone('Mobile/15E148 Twitter for iPhone/11.0'), iphone('Mobile/15E148'),
    'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/148.0.0.0 Mobile Safari/537.36',
    android('Chrome/148.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'),
  ]) assert.equal(homeGuide(agent), null, agent);
});

test('it keeps off pages where someone is busy', () => {
  assert.ok(busyPage('/submit') && busyPage('/checkout/success') && !busyPage('/') && !busyPage('/products'));
});
