import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeUgos } from './testing/fake-ugos.js';
import { INFO, STORAGE } from './testing/fake-dsm.js';
import { DISKS_XML, SYSTEM_XML, VOLUMES_XML } from './testing/fake-qts.js';
import { find, parseXml, toObject } from './qnap/xml.js';
import type { XmlNode } from './qnap/xml.js';
import { toReport } from './report.js';

const nothing: XmlNode = { name: '', attributes: {}, text: '', children: [] };
const object = (xml: string): unknown => toObject(find(parseXml(xml), 'QDocRoot') ?? nothing);

test('a report has useful hardware values, but not personal data or free-form notes', async t => {
  const ugos = await FakeUgos.start();
  t.after(() => ugos.stop());
  const [machine, sensors, cooling, pools, drives] = Object.values(ugos.pages);
  const report = toReport({ machine, sensors, cooling, pools, drives, notes: ['Something'] }, '1.0.0');
  for (const personal of ['Anna', 'anna@', 'EC123456789', 'aa:bb', '192.168', 'WD-0001', 'S6-0001', 'Something']) {
    assert.ok(!report.includes(personal), personal);
  }
  for (const useful of ['DXP2800', '1.22.1.0022', 'volume1', 'sda', 'nvme0n1', 'Hard drive 1', 'Test SATA drive', '"fan_status": 0', '"temp": 58', '1.0.0']) {
    assert.ok(report.includes(useful), useful);
  }
});

test('long lists are cut', () => {
  const { values } = JSON.parse(toReport({ values: Array.from({ length: 60 }, (_, index) => index) }, '1.0.0')) as { values: unknown[] };
  assert.deepEqual([values.length, values.at(-1)], [13, '… 48 more']);
});

test('a report of a Synology NAS has model, version, states, temperatures, sizes and slots, but no serial number', () => {
  const report = toReport({ info: INFO, storage: STORAGE, notes: ['Something'] }, '1.0.0-beta.2', 'synology');
  for (const useful of ['DS918+', 'DSM 7.0-41222', '"temperature": 40', '"status": "normal"', 'Drive 1', 'SATA', '"temp": 39', '"order": 1', 'sda', 'btrfs', 'SHR-2', 'shr_with_2_disk_protect', '/volume1', 'reuse_1', '"total": "38378964738048"', '"used": "26724878606336"', 'internal', '1.0.0-beta.2', '"brand": "synology"']) {
    assert.ok(report.includes(useful), useful);
  }
  assert.ok(!report.includes('Something'));
  assert.ok(report.includes('(text, 9 characters)'));
  assert.ok(!report.includes('1920PDN001501'), 'serial number');
});

test('a report of a QNAP NAS has model, version, states, temperatures, sizes, slots and fans, but nothing personal', () => {
  const report = toReport({ system: object(SYSTEM_XML), disks: object(DISKS_XML), volumes: object(VOLUMES_XML), notes: [] }, '1.0.0-beta.2', 'qnap');
  for (const useful of ['TS-451', 'TS-X51', '"version": "4.2.2"', '"cpu_tempc": "39"', '"sys_tempc": "38"', '"sysfan1": "527"', '"cpu_usage": "2.3 %"', 'WD30EFRX-68EUZN0', '"HDNo": "0:1"', '"Health": "OK"', '2.73 TB', '"oC": "32"', 'raid5', '"volumeStatus": "0"', '"total_size": "5934928510976"', '"free_size": "865955594240"', '"brand": "qnap"']) {
    assert.ok(report.includes(useful), useful);
  }
  for (const personal of ['Q---', 'Apollo', 'Eastern Time', 'DataVol1', 'Multimedia', 'System Reserved']) {
    assert.ok(!report.includes(personal), personal);
  }
});

test('addresses, host and user names, serial numbers, session IDs, tokens and custom labels stay hidden', () => {
  const report = toReport({ page: { ip: '10.1.2.3', mac: 'aa:bb:cc:dd:ee:ff', hostname: 'nas-anna', username: 'anna', serial: '123456', serial_number: 'Q---1234', sid: 'abcdef0123456789', token: 'tok-123456789', server_name: 'Apollo', label: 'My private NAS', message: 'Anna is home', model: 'DS920+' } }, '1.0.0');
  for (const hidden of ['10.1.2.3', 'aa:bb', 'nas-anna', 'anna', '123456', 'Q---1234', 'abcdef0123456789', 'tok-123456789', 'Apollo', 'My private NAS', 'Anna is home']) {
    assert.ok(!report.includes(hidden), hidden);
  }
  assert.ok(report.includes('DS920+'));
});

test('free-form diagnostic notes are anonymized, including short numeric identifiers', () => {
  const report = toReport({ notes: ['NAS anna-nas at 192.168.1.20 failed; serial 123456'] }, '1.0.0');
  for (const hidden of ['anna-nas', '192.168.1.20', '123456']) {
    assert.ok(!report.includes(hidden), hidden);
  }
  const parsed = JSON.parse(report) as { notes: string[] };
  assert.match(parsed.notes[0] ?? '', /^\(text, \d+ characters\)$/);
});
