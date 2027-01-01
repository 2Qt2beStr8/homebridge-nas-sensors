import assert from 'node:assert/strict';
import * as hap from '@homebridge/hap-nodejs';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { AGAIN_MS } from './accessory.js';
import { OFFLINE_MS, READ_MS, REFUSED_MS, SILENT_MS } from './device.js';
import { NasError } from './nas.js';
import { FakeHomebridge } from './testing/fake-homebridge.js';

const settings = { id: 'a1', name: 'NAS', address: '192.168.1.20', username: 'homebridge', password: 'secret' };
const PROBLEM = 'Contact Sensor State';
const unreachable = new NasError('unreachable', 'The NAS does not answer (ECONNREFUSED).');

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 });
  const homebridge = new FakeHomebridge();
  t.after(() => homebridge.stop());
  const settle = async (): Promise<void> => {
    for (let count = 0; count < 5; count += 1) {
      await new Promise(resolve => setImmediate(resolve));
    }
  };
  /** Lets time pass, in steps as long as the pause between two readings. */
  const pass = async (ms: number): Promise<void> => {
    for (let left = ms; left > 0; left -= READ_MS) {
      t.mock.timers.tick(Math.min(left, READ_MS));
      await settle();
    }
  };
  return {
    homebridge,
    nas: homebridge.nas,
    pass,
    start: async (change: object = {}, extra: object = {}): Promise<void> => {
      homebridge.start({ devices: [{ ...settings, ...change }], ...extra });
      await settle();
    },
  };
}

test('a NAS appears with all its values', async t => {
  const { homebridge, start } = setup(t);
  await start();
  assert.deepEqual(homebridge.names(), ['NAS']);
  assert.deepEqual(homebridge.sensorNames(), ['NAS Problem', 'CPU', 'Drive 1', 'Drive 2', 'Volume 1']);
  assert.equal(homebridge.value('CPU', 'Current Temperature'), 45);
  assert.equal(homebridge.value('Drive 2', 'Current Temperature'), 37);
  assert.equal(homebridge.value('Volume 1', 'Current Relative Humidity'), 47);
  assert.equal(homebridge.value('NAS Problem', 'Fan speed'), 640);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 0);
  assert.equal(homebridge.value('Drive 1', 'Configured Name'), 'Drive 1');
  assert.deepEqual(homebridge.lines, ['info: NAS: DXP2800, version 1.22.1.0022: CPU 45 °C; Drive 1 36 °C, ok; Drive 2 37 °C, ok; Volume 1 47 % used, ok; Fan speed: 640 rpm.']);
});

test('M.2 SSD labels stay stable and a Home app custom name survives later readings', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  nas.status.drives = [{ key: 'm2-1', name: 'M.2 SSD 1', celsius: 40, state: 'ok' }];
  await start();
  assert.ok(homebridge.sensorNames().includes('M.2 SSD 1'));
  const service = homebridge.service('M.2 SSD 1');
  service.updateCharacteristic(hap.Characteristic.ConfiguredName, 'My own SSD name');
  nas.status.drives = [{ key: 'm2-1', name: 'M.2 SSD 1', celsius: 41, state: 'ok' }];
  await pass(READ_MS);
  assert.equal(homebridge.value('M.2 SSD 1', 'Configured Name'), 'My own SSD name');
  assert.equal(homebridge.value('M.2 SSD 1', 'Current Temperature'), 41);
});

test('the values follow the NAS', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  await start();
  nas.status.temperatures = [{ key: 'cpu', name: 'CPU', celsius: 51.46 }];
  nas.status.fanSpeed = 900;
  await pass(READ_MS);
  assert.equal(homebridge.value('CPU', 'Current Temperature'), 51.5);
  assert.equal(homebridge.value('NAS Problem', 'Fan speed'), 900);
  assert.equal(await homebridge.ask('CPU', 'Current Temperature'), 51.5);
});

test('other plugins see used space under its right name', async t => {
  const { homebridge, start } = setup(t);
  await start({}, { language: 'de' });
  const [value] = homebridge.service('Volume 1').characteristics.filter(({ displayName }) => displayName === 'Current Relative Humidity');
  assert.equal(value?.props.description, 'Belegter Speicher');
  assert.equal(homebridge.value('NAS Problem', 'Lüfterdrehzahl'), 640);
});

test('values can be left out, and come back', async t => {
  const { homebridge, start } = setup(t);
  await start();
  homebridge.stop();
  await start({ hide: ['drive:drive-1', 'volume:volume1'] });
  assert.deepEqual(homebridge.sensorNames(), ['NAS Problem', 'CPU', 'Drive 2']);
  homebridge.stop();
  await start();
  assert.deepEqual([...homebridge.sensorNames()].sort(), ['CPU', 'Drive 1', 'Drive 2', 'NAS Problem', 'Volume 1']);
});

test('reports a problem once, also after a restart, and when it is solved', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  await start();
  nas.status.drives = [{ key: 'drive-1', name: 'Drive 1', celsius: 36, state: 'warning' }];
  await pass(READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 0);
  await pass(READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 1);
  assert.ok(homebridge.lines.includes('warn: NAS: Problem: Drive 1: warning.'));
  homebridge.stop();
  homebridge.lines.length = 0;
  await start();
  await pass(3 * READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 1);
  assert.ok(!homebridge.lines.some(line => line.startsWith('warn')));
  nas.status.drives = [{ key: 'drive-1', name: 'Drive 1', celsius: 36, state: 'ok' }];
  await pass(READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 0);
  assert.ok(homebridge.lines.includes('info: NAS: Solved: Drive 1: warning.'));
});

test('a second problem sends a new notification', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  await start({ show: 'leak' });
  nas.status.faults = [{ key: 'fan', text: 'Fan' }];
  await pass(2 * READ_MS);
  assert.equal(homebridge.value('NAS Problem', 'Leak Detected'), 1);
  nas.status.volumes = [{ key: 'volume1', name: 'Volume 1', percent: 95, state: 'ok' }];
  await pass(2 * READ_MS);
  assert.equal(homebridge.value('NAS Problem', 'Leak Detected'), 0);
  await pass(AGAIN_MS);
  assert.equal(homebridge.value('NAS Problem', 'Leak Detected'), 1);
});

test('the kind of the problem sensor can be changed', async t => {
  const { homebridge, start } = setup(t);
  await start();
  homebridge.stop();
  await start({ show: 'leak' });
  assert.equal(homebridge.value('NAS Problem', PROBLEM), undefined);
  assert.equal(homebridge.value('NAS Problem', 'Leak Detected'), 0);
  assert.equal(homebridge.value('NAS Problem', 'Fan speed'), 640);
});

test('a drive that sleeps keeps its last temperature', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  await start();
  nas.status.drives = [{ key: 'drive-1', name: 'Drive 1', celsius: undefined, state: 'ok' }];
  await pass(READ_MS);
  assert.equal(homebridge.value('Drive 1', 'Current Temperature'), 36);
  assert.equal(homebridge.value('Drive 1', 'Status Active'), false);
});

test('a drive that is gone only disappears with a restart, but not if the list could not be read', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  await start();
  const drives = nas.status.drives ?? [];
  nas.status.drives = drives.slice(0, 1);
  await pass(READ_MS);
  assert.ok(homebridge.sensorNames().includes('Drive 2'));
  assert.equal(homebridge.value('Drive 2', 'Status Active'), false);
  homebridge.stop();
  nas.status.drives = undefined;
  await start();
  assert.ok(homebridge.sensorNames().includes('Drive 2'));
  homebridge.stop();
  nas.status.drives = drives.slice(0, 1);
  await start();
  assert.ok(!homebridge.sensorNames().includes('Drive 2'));
});

test('a short break is no reason for a message, a long one makes the values unknown', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  await start();
  homebridge.lines.length = 0;
  nas.error = unreachable;
  await pass(SILENT_MS);
  assert.equal(await homebridge.ask('CPU', 'Current Temperature'), 45);
  await pass(READ_MS);
  await assert.rejects(homebridge.ask('CPU', 'Current Temperature'));
  assert.equal(await homebridge.ask('NAS Problem', PROBLEM), 0);
  await pass(OFFLINE_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 0);
  assert.deepEqual(homebridge.lines, ['warn: NAS: The NAS does not answer (ECONNREFUSED).']);
  nas.error = undefined;
  await pass(READ_MS);
  assert.equal(await homebridge.ask('CPU', 'Current Temperature'), 45);
  assert.equal(homebridge.value('CPU', 'Status Active'), true);
  assert.equal(homebridge.lines.at(-1), 'info: NAS: The NAS answers again.');
});

test('reports a NAS that does not answer, if that is wanted', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  await start({ offline: true });
  nas.error = unreachable;
  await pass(OFFLINE_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 0);
  await pass(READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 1);
  nas.error = undefined;
  await pass(READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 0);
});

test('a wrong password is not tried again and again', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  nas.error = new NasError('refused', 'The NAS refused the user name or password (code 1002).');
  await start();
  await pass(REFUSED_MS - READ_MS);
  assert.equal(nas.readings, 1);
  assert.ok(homebridge.lines[0]?.startsWith('warn: NAS: The NAS refused the user name or password (code 1002). Correct it in the plugin settings'));
});

test('the values are there right after a restart, also without the NAS', async t => {
  const { homebridge, nas, start } = setup(t);
  await start();
  homebridge.stop();
  nas.error = unreachable;
  await start({ name: 'My NAS' });
  assert.deepEqual(homebridge.names(), ['My NAS']);
  assert.equal(await homebridge.ask('Drive 1', 'Current Temperature'), 36);
});

test('a NAS that was deleted disappears, but not because of a typing error', async t => {
  const { homebridge, start } = setup(t);
  await start();
  homebridge.stop();
  await start({ address: 'ftp://x' });
  assert.deepEqual(homebridge.names(), ['NAS']);
  homebridge.stop();
  homebridge.start({ devices: [] });
  assert.deepEqual(homebridge.names(), []);
  assert.deepEqual(homebridge.lines.slice(-2), ['info: Removed from HomeKit: NAS.', 'info: There is no NAS yet. Open the plugin settings and add the first one.']);
});

test('without settings, the log says what to do', t => {
  const { homebridge } = setup(t);
  homebridge.start({});
  assert.deepEqual(homebridge.lines, ['info: There is no NAS yet. Open the plugin settings and add the first one.']);
});

test('stops with Homebridge', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  await start();
  homebridge.stop();
  await pass(5 * READ_MS);
  assert.equal(nas.readings, 1);
  assert.equal(nas.isClosed, true);
});

test('with several NAS, the names of the sensors start with the name of theirs', async t => {
  const { homebridge, start } = setup(t);
  await start({ name: 'DXP2800' }, { devices: [{ ...settings, name: 'DXP2800' }, { ...settings, id: 'b2', name: 'DS213' }] });
  assert.deepEqual(homebridge.sensorNames(), ['DXP2800 Problem', 'DXP2800 CPU', 'DXP2800 Drive 1', 'DXP2800 Drive 2', 'DXP2800 Volume 1']);
  assert.equal(homebridge.value('DXP2800 Drive 1', 'Configured Name'), 'DXP2800 Drive 1');
});
