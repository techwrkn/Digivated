// Products shared by someone who didn't make them ("hunters", like on Product Hunt).
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSubmission } from '../server/submissions.mjs';
import { projectPublic } from '../server/admin-store.mjs';
import { byline } from '../server/home-render.mjs';
import { isHunted, isGoldListing } from '../src/lib/project-marks.mjs';
import { projectStage, badgeLater, nextStepCopy } from '../src/scripts/launch-tracker.js';

const valid = { creator: 'Sam Rivera', email: 'sam@example.com', name: 'Excalidraw', url: 'https://excalidraw.com', description: 'A virtual whiteboard for sketching hand-drawn diagrams with a team.', category: 'Apps', consent: true, image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFJkAAAAASUVORK5CYII=' };

test('makers are the default and stay unmarked', () => {
  const record = validateSubmission(valid);
  assert.equal('submitterRole' in record, false);
  assert.equal('submitterRole' in validateSubmission({ ...valid, submitterRole: 'maker' }), false);
});

test('a shared product is stored as a hunter submission without a social handle', () => {
  const record = validateSubmission({ ...valid, submitterRole: 'hunter', social: '@sam' });
  assert.equal(record.submitterRole, 'hunter');
  assert.equal(record.social, '');
  assert.equal(record.status, 'pending');
});

test('an unknown submitter role is refused', () => {
  assert.throws(() => validateSubmission({ ...valid, submitterRole: 'owner' }), /made this product/i);
});

test('the public project says it was shared, never who made it', () => {
  const base = { ...validateSubmission(valid), id: 'p1', date: '2026-12-14', status: 'approved' };
  assert.equal(projectPublic(base, new Map())?.hunted, undefined);
  const shared = projectPublic({ ...base, submitterRole: 'hunter' }, new Map());
  assert.equal(shared.hunted, true);
  assert.equal(isHunted(shared), true);
  assert.match(byline(shared), /Submitted by Sam Rivera/);
  assert.doesNotMatch(byline(shared), />By /);
  assert.match(byline({ creator: 'Sam Rivera' }), /By Sam Rivera/);
});

test('paid plans get the gold verified listing, free launches do not', () => {
  assert.equal(isGoldListing({ member: true }), true);
  assert.equal(isGoldListing({ starter: true }), true);
  assert.equal(isGoldListing({ hunted: true }), false);
  assert.equal(isGoldListing({}), false);
});

test('a free shared product waits for review instead of asking for a badge', () => {
  const item = { shared: true, status: 'pending', date: '2026-12-14T12:00:00Z', launch: { kind: 'free', scheduledAt: '2026-12-21T14:00:00Z' } };
  const stage = projectStage(item, Date.parse('2026-12-14T13:00:00Z'));
  assert.equal(stage.key, 'review');
  assert.equal(stage.steps[1].label, 'In review');
  assert.equal(badgeLater(item, stage), null);
  assert.match(nextStepCopy(stage, item), /quick look at shared products/);
  const maker = projectStage({ ...item, shared: undefined }, Date.parse('2026-12-14T13:00:00Z'));
  assert.equal(maker.key, 'badge');
});

async function invoke(body, redis = async () => 1) {
  const { makeSubmissionHandler } = await import('../server/submissions.mjs');
  const req = { method: 'POST', headers: { origin: 'https://digivated.com', 'content-type': 'application/json', 'x-real-ip': '127.0.0.1', authorization: 'Bearer fixture' }, body };
  let data; const res = { setHeader() {}, end: value => { data = JSON.parse(value); } };
  await makeSubmissionHandler({ redis, verifyAccount: async () => ({ id: 'account-fixture', email: valid.email }) })(req, res);
  return { status: res.statusCode, data };
}

test('a shared product cannot claim a badge on a site the sharer does not own', async () => {
  const result = await invoke({ ...valid, submitterRole: 'hunter', verifyBadge: true });
  assert.equal(result.status, 400);
  assert.match(result.data.error, /badges are for makers/i);
});

test('saving a free shared product says it will be reviewed and sends no badge code', async () => {
  let saved;
  const result = await invoke({ ...valid, submitterRole: 'hunter' }, async command => { if (command[7]) saved = JSON.parse(command[7]); return 1; });
  assert.equal(result.status, 201);
  assert.equal(saved.submitterRole, 'hunter');
  assert.equal(result.data.review, true);
  assert.equal(result.data.launch?.badge, undefined);
});
