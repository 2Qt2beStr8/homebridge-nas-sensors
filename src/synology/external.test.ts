import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INFO } from '../testing/fake-dsm.js';
import { toStatus } from './model.js';

const disk = (id: string, order: number, container: Record<string, unknown>) => ({ id, order, status: 'normal', container });

test('external USB and eSATA drives get no sensor, internal drives and drives in an expansion unit do', () => {
  const storage = {
    disks: [
      disk('sda', 1, { type: 'internal' }),
      disk('sdb', 2, { type: 'usb' }),
      disk('sdc', 3, { type: 'esata' }),
      disk('sdd', 4, { type: 'expansion', order: 2 }),
    ],
    volumes: [],
    storagePools: [],
  };
  const status = toStatus({ info: INFO, storage }, 'en');
  assert.deepEqual(status.drives?.map(({ key }) => key), ['drive-1', 'drive-2-4']);
});

test('the type of the container is not case sensitive, and a missing one counts as internal', () => {
  const storage = {
    disks: [disk('sda', 1, { type: 'USB' }), disk('sdb', 2, { type: 'eSATA' }), { id: 'sdc', order: 3, status: 'normal' }],
    volumes: [],
    storagePools: [],
  };
  assert.deepEqual(toStatus({ info: INFO, storage }, 'en').drives?.map(({ key }) => key), ['drive-3']);
});
