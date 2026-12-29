import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INFO, STORAGE } from '../testing/fake-dsm.js';
import { toStatus } from './model.js';

const disk = (extra: Record<string, unknown> = {}) => ({ id: 'sda', order: 1, status: 'normal', temp: 30, diskType: 'SATA', ...extra });
const volume = (extra: Record<string, unknown> = {}) => ({ id: 'volume_1', vol_path: '/volume1', num_id: 1, pool_path: 'reuse_1', status: 'normal', size: { total: '1000', used: '250' }, ...extra });
const pool = (extra: Record<string, unknown> = {}) => ({ id: 'reuse_1', status: 'normal', ...extra });

test('maps the sample answers', () => {
  const status = toStatus({ info: INFO, storage: STORAGE }, 'en');
  assert.equal(status.model, 'DS918+');
  assert.equal(status.drives?.length, 4);
  assert.deepEqual(status.volumes, [{ key: 'volume1', name: 'Volume 1', percent: 69.6, state: 'ok' }]);
  assert.deepEqual(status.faults, []);
  assert.equal(status.fanSpeed, undefined);
});

test('the key is the slot, an M.2 drive has its own numbering', () => {
  // There is no sample answer with an NVMe drive, so this one is made up.
  const status = toStatus({ info: {}, storage: { disks: [disk({ id: 'sdb', order: 2 }), disk({ id: 'nvme0n1', order: 1, diskType: 'NVMe' })] } }, 'en');
  assert.deepEqual(status.drives?.map(({ key, name }) => [key, name]), [['drive-2', 'Drive 2'], ['m2-1', 'M.2 drive 1']]);
  assert.deepEqual(toStatus({ info: {}, storage: { disks: [disk({ id: 'nvme0n1', diskType: 'NVMe' })] } }, 'de').drives?.map(({ name }) => name), ['M.2-Festplatte 1']);
});

test('an unknown state is unknown and noted, never a problem', () => {
  const status = toStatus({ info: {}, storage: { disks: [disk({ status: 'weird' }), disk({ status: 'constructor' })], volumes: [volume({ status: 'new' })], storagePools: [pool()] } }, 'en');
  assert.deepEqual(status.drives?.map(({ state }) => state), ['unknown', 'unknown']);
  assert.equal(status.volumes?.[0]?.state, 'unknown');
  assert.deepEqual(status.notes, ['Drive 1 has the unknown state "weird".', 'Drive 1 has the unknown state "constructor".', 'Volume 1 has the unknown state "new".']);
});

test('a volume gets the worse state of the volume and its pool', () => {
  const bad = toStatus({ info: {}, storage: { volumes: [volume()], storagePools: [pool({ status: 'degraded' })] } }, 'en');
  assert.equal(bad.volumes?.[0]?.state, 'warning');
  const other = toStatus({ info: {}, storage: { volumes: [volume({ status: 'degraded' })], storagePools: [pool()] } }, 'en');
  assert.equal(other.volumes?.[0]?.state, 'warning');
});

test('a part that is missing stays undefined', () => {
  const status = toStatus({ info: {} }, 'en');
  assert.equal(status.drives, undefined);
  assert.equal(status.volumes, undefined);
  assert.deepEqual(status.temperatures, []);
  assert.equal(toStatus({ info: {}, storage: { volumes: [volume({ size: { total: '0', used: '0' } })] } }, 'en').volumes?.[0]?.percent, undefined);
});

test('the temperature warning of the NAS is a cooling fault', () => {
  const status = toStatus({ info: { temperature: 80, temperature_warn: true } }, 'en');
  assert.deepEqual(status.faults, [{ key: 'cooling', text: 'The NAS reports a problem with the temperature' }]);
  assert.deepEqual(status.temperatures, [{ key: 'nas', name: 'NAS', celsius: 80 }]);
});
