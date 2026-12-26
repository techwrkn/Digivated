import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCampaignUrl, normalizeCampaignValue } from '../src/scripts/campaign-link.js';

test('campaign values normalize to lowercase underscores', () => {
  assert.equal(normalizeCampaignValue(' Weekly Launches 2026-12 '), 'weekly_launches_2026_12');
  assert.equal(normalizeCampaignValue('Partner.Name'), 'partner.name');
  assert.equal(normalizeCampaignValue('maker@example.com'), '');
  assert.equal(normalizeCampaignValue('<script>'), '');
  assert.equal(normalizeCampaignValue(''), '');
});

test('campaign builder requires safe source medium and campaign', () => {
  assert.equal(buildCampaignUrl({
    destination: '/submit',
    source: 'X',
    medium: 'Social',
    campaign: 'Weekly Launches 2026-12',
    content: 'Monday Post',
  }), 'https://digivated.com/submit?utm_source=x&utm_medium=social&utm_campaign=weekly_launches_2026_12&utm_content=monday_post');

  assert.equal(buildCampaignUrl({ destination: '/submit', source: 'x', medium: 'paid', campaign: 'launch' }), '');
  assert.equal(buildCampaignUrl({ destination: '/submit', source: '', medium: 'social', campaign: 'launch' }), '');
  assert.equal(buildCampaignUrl({ destination: '/submit', source: 'x', medium: 'social', campaign: '' }), '');
  assert.equal(buildCampaignUrl({
    destination: '/submit', source: 'maker@example.com', medium: 'email', campaign: 'launch',
  }), '');
});

test('campaign builder preserves destination path and non campaign query only', () => {
  assert.equal(buildCampaignUrl({
    destination: '/news?category=indie-building&utm_source=old&email=private@example.com#private',
    source: 'Maker Newsletter',
    medium: 'newsletter',
    campaign: 'weekly_launches',
    content: 'launch guide',
  }), 'https://digivated.com/news?category=indie-building&utm_source=maker_newsletter&utm_medium=newsletter&utm_campaign=weekly_launches&utm_content=launch_guide');
  assert.equal(buildCampaignUrl({
    destination: 'https://example.com/submit', source: 'x', medium: 'social', campaign: 'launch',
  }), '');
});
