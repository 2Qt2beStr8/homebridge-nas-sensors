import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toStatus } from './model.js';

test('maps drive and volume status and usage', () => {
  const status = toStatus({ info: { model: 'DS923+', version: '7.2', serial: 'ABC' }, disks: { disks: [{ id: '1', name: 'Drive 1', status: 'normal', temp: 32 }] }, volumes: { volumes: [{ name: 'volume_1', size: 1000, used_size: 250, status: 'normal' }] } }, 'en');
  assert.equal(status.model, 'DS923+');
  assert.equal(status.drives?.[0]?.key, 'drive-1');
  assert.equal(status.drives?.[0]?.celsius, 32);
  assert.equal(status.drives?.[0]?.state, 'ok');
  assert.equal(status.volumes?.[0]?.percent, 25);
});
test('unknown states remain unknown and are noted', () => {
  const status = toStatus({ disks: { disks: [{ id: '2', status: 'new_state' }] } }, 'de');
  assert.equal(status.drives?.[0]?.state, 'unknown');
  assert.match(status.notes[0] ?? '', /new_state/);
});
test('unread pages remain undefined', () => {
  assert.equal(toStatus({}, 'en').drives, undefined);
});
