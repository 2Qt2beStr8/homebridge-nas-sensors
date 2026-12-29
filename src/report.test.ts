import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeUgos } from './testing/fake-ugos.js';
import { toReport } from './report.js';

test('a report has the numbers and states, but nothing personal', async t => {
  const ugos = await FakeUgos.start();
  t.after(() => ugos.stop());
  const [machine, sensors, cooling, pools, drives] = Object.values(ugos.pages);
  const report = toReport({ machine, sensors, cooling, pools, drives, notes: ['Something'] }, '1.0.0');
  for (const personal of ['Anna', 'anna@', 'EC123456789', 'aa:bb', '192.168', 'WD-0001', 'S6-0001']) {
    assert.ok(!report.includes(personal), personal);
  }
  for (const useful of ['DXP2800', '1.22.1.0022', 'volume1', 'sda', 'nvme0n1', 'Hard drive 1', 'WDC WD40EFPX', '"fan_status": 0', '"temp": 45', 'Something', '1.0.0']) {
    assert.ok(report.includes(useful), useful);
  }
});

test('long lists are cut', () => {
  const { values } = JSON.parse(toReport({ values: Array.from({ length: 60 }, (_, index) => index) }, '1.0.0')) as { values: unknown[] };
  assert.deepEqual([values.length, values.at(-1)], [13, '… 48 more']);
});
