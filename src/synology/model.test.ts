import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { State } from '../nas.js';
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
  assert.deepEqual(status.notes, []);
});

const WORDS: [string, State][] = [
  ['normal', 'ok'],
  ['warning', 'warning'], ['attention', 'warning'],
  ['degraded', 'failed'], ['crashed', 'failed'], ['abnormal', 'failed'], ['broken', 'failed'], ['failing', 'failed'], ['critical', 'failed'], ['damage', 'failed'],
];
for (const [word, state] of WORDS) {
  test(`the word "${word}" is ${state} for a drive, a volume and a storage pool`, () => {
    const status = toStatus({ info: {}, storage: { disks: [disk({ status: word })], volumes: [volume({ status: word })], storagePools: [pool()] } }, 'en');
    assert.equal(status.drives?.[0]?.state, state);
    assert.equal(status.volumes?.[0]?.state, state);
    const inPool = toStatus({ info: {}, storage: { volumes: [volume()], storagePools: [pool({ status: word.toUpperCase() })] } }, 'en');
    assert.equal(inPool.volumes?.[0]?.state, state);
    assert.deepEqual(inPool.notes, []);
  });
}

test('the key is the slot, an M.2 drive has its own numbering', () => {
  // There is no sample answer with an NVMe drive, so this one is made up.
  const status = toStatus({ info: {}, storage: { disks: [disk({ id: 'sdb', order: 2 }), disk({ id: 'nvme0n1', order: 1, diskType: 'NVMe' })] } }, 'en');
  assert.deepEqual(status.drives?.map(({ key, name }) => [key, name]), [['drive-2', 'Drive 2'], ['m2-1', 'M.2 drive 1']]);
  assert.deepEqual(toStatus({ info: {}, storage: { disks: [disk({ id: 'nvme0n1', diskType: 'NVMe' })] } }, 'de').drives?.map(({ name }) => name), ['M.2-Festplatte 1']);
});

test('a drive in an expansion unit has the number of the unit in its key and name', () => {
  // The sample answers have no expansion unit, so the type of its container is made up.
  const inside = { type: 'internal', order: 0 };
  const outside = { type: 'ebox', order: 1 };
  const status = toStatus({ info: {}, storage: { disks: [disk({ id: 'sda', order: 2, container: inside }), disk({ id: 'sdq', order: 2, container: outside }), disk({ id: 'sdr', order: 3, container: { type: 'ebox' } })] } }, 'de');
  assert.deepEqual(status.drives?.map(({ key, name }) => [key, name]), [['drive-2', 'Festplatte 2'], ['drive-1-2', 'Festplatte 1-2'], ['drive-0-3', 'Festplatte 0-3']]);
});

test('no key is used twice', () => {
  const status = toStatus({ info: {}, storage: { disks: [disk(), disk({ id: 'sdb' }), disk({ id: 'sdc' })], volumes: [volume(), volume({ id: 'volume_2' })] } }, 'en');
  assert.deepEqual(status.drives?.map(({ key }) => key), ['drive-1', 'drive-1-2', 'drive-1-3']);
  assert.deepEqual(status.volumes?.map(({ key }) => key), ['volume1', 'volume1-2']);
  assert.deepEqual(status.notes, [
    'The key "drive-1" was there already, so one drive has "drive-1-2".',
    'The key "drive-1" was there already, so one drive has "drive-1-3".',
    'The key "volume1" was there already, so one volume has "volume1-2".',
  ]);
  const sample = toStatus({ info: INFO, storage: STORAGE }, 'en');
  assert.equal(new Set(sample.drives?.map(({ key }) => key)).size, sample.drives?.length);
});

test('an unknown state is unknown and noted, never a problem', () => {
  const status = toStatus({ info: {}, storage: { disks: [disk({ status: 'weird' }), disk({ status: 'constructor', order: 2 })], volumes: [volume({ status: 'repairing' })], storagePools: [pool()] } }, 'en');
  assert.deepEqual(status.drives?.map(({ state }) => state), ['unknown', 'unknown']);
  assert.equal(status.volumes?.[0]?.state, 'unknown');
  assert.deepEqual(status.notes, ['Drive 1 has the unknown state "weird".', 'Drive 2 has the unknown state "constructor".', 'Volume 1 has the unknown state "repairing".']);
});

test('a volume gets the worse state of the volume and its pool', () => {
  const bad = toStatus({ info: {}, storage: { volumes: [volume()], storagePools: [pool({ status: 'degraded' })] } }, 'en');
  assert.equal(bad.volumes?.[0]?.state, 'failed');
  const other = toStatus({ info: {}, storage: { volumes: [volume({ status: 'warning' })], storagePools: [pool({ status: 'degraded' })] } }, 'en');
  assert.equal(other.volumes?.[0]?.state, 'failed');
  const mild = toStatus({ info: {}, storage: { volumes: [volume({ status: 'degraded' })], storagePools: [pool({ status: 'attention' })] } }, 'en');
  assert.equal(mild.volumes?.[0]?.state, 'failed');
});

test('a temperature is only taken if it is above 0 and below 150', () => {
  const temps = [0, -5, 150, 200, 1, 149, '40', 'warm'];
  const status = toStatus({ info: {}, storage: { disks: temps.map((temp, index) => disk({ id: `sd${index}`, order: index + 1, temp })) } }, 'en');
  assert.deepEqual(status.drives?.map(({ celsius }) => celsius), [undefined, undefined, undefined, undefined, 1, 149, 40, undefined]);
  assert.deepEqual(toStatus({ info: { temperature: 40 } }, 'en').temperatures, [{ key: 'nas', name: 'NAS', celsius: 40 }]);
  for (const bad of [0, -1, 150, 255, 'hot']) {
    assert.deepEqual(toStatus({ info: { temperature: bad } }, 'en').temperatures, []);
  }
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


test('ignores external USB and eSATA disks but keeps internal and expansion-unit disks', () => {
  const storage = {
    disks: [
      { id: 'sda', order: 1, status: 'normal', container: { type: 'internal' } },
      { id: 'sdb', order: 2, status: 'normal', container: { type: 'usb' } },
      { id: 'sdc', order: 3, status: 'normal', container: { type: 'esata' } },
      { id: 'sdd', order: 4, status: 'normal', container: { type: 'expansion', order: 2 } },
    ],
    volumes: [],
    storagePools: [],
  };
  const status = toStatus({ info: INFO, storage }, 'en');
  assert.deepEqual(status.drives?.map(({ key }) => key), ['drive-1', 'drive-2-4']);
});
