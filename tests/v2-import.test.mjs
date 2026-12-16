import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleImport } from '../server/v2-api.mjs';

async function call(handler, url, authorization) {
  let raw = '';
  const res = { statusCode: 0, writableEnded: false, setHeader() {}, end(value) { raw = value; this.writableEnded = true; } };
  await handler({ method: 'GET', url, headers: authorization ? { authorization } : {} }, res);
  return { status: res.statusCode, json: JSON.parse(raw) };
}

test('the legacy import needs the cron secret and only writes when asked', async () => {
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'cron-fixture-secret';
  try {
    const runs = [];
    const handler = handleImport({ importLegacy: async options => { runs.push(options.write); return { imported: 3 }; } });
    assert.equal((await call(handler, '/api/cron/import-legacy')).status, 401);
    assert.equal((await call(handler, '/api/cron/import-legacy', 'Bearer wrong')).status, 401);
    const dry = await call(handler, '/api/cron/import-legacy', 'Bearer cron-fixture-secret');
    assert.deepEqual(dry, { status: 200, json: { write: false, imported: 3 } });
    const real = await call(handler, '/api/cron/import-legacy?apply=1', 'Bearer cron-fixture-secret');
    assert.equal(real.json.write, true);
    assert.deepEqual(runs, [false, true]);
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = previous;
  }
});
