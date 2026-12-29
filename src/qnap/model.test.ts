import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toStatus } from './model.js';
import { parseXml } from './xml.js';

test('maps disk and volume data', () => {
  const status = toStatus({ system: { model: 'TS-464', version: '5.2', serial: 'Q123' }, disks: [{ port: '1', model: 'Disk A', temperature: 33, status: 'Ready' }], volumes: [{ name: 'DataVol1', total: 1000, used: 400, status: 'Ready' }] }, 'en');
  assert.equal(status.model, 'TS-464'); assert.equal(status.drives?.[0]?.celsius, 33); assert.equal(status.drives?.[0]?.state, 'ok'); assert.equal(status.volumes?.[0]?.percent, 40);
});
test('parses QTS XML and entity values', () => {
  const xml = parseXml('<?xml version="1.0"?><Root><Disk><port>2</port><model>Disk &amp; SSD</model></Disk></Root>');
  assert.equal(toStatus({ disks: xml }, 'en').drives?.[0]?.name, 'Disk & SSD');
});
test('unknown statuses are harmless and noted', () => {
  const status = toStatus({ disks: [{ port: '1', status: 'future-state' }] }, 'de');
  assert.equal(status.drives?.[0]?.state, 'unknown'); assert.match(status.notes[0] ?? '', /future-state/);
});
