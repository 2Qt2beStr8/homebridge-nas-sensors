import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { READ_MS } from './device.js';
import { NasError } from './nas.js';
import type { Drive } from './nas.js';
import { FakeHomebridge } from './testing/fake-homebridge.js';

const settings = { id: 'a1', name: 'NAS', address: '192.168.1.20', username: 'homebridge', password: 'secret' };
const PROBLEM = 'Contact Sensor State';
const unreachable = new NasError('unreachable', 'The NAS does not answer (ECONNREFUSED).');
const drive = (celsius: number | undefined): Drive => ({ key: 'drive-1', name: 'Drive 1', celsius, state: 'ok' });

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 });
  const homebridge = new FakeHomebridge();
  t.after(() => homebridge.stop());
  const settle = async (): Promise<void> => {
    for (let count = 0; count < 5; count += 1) {
      await new Promise(resolve => setImmediate(resolve));
    }
  };
  /** Lets time pass, one reading after the other. */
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
    start: async (change: object = {}): Promise<void> => {
      homebridge.start({ devices: [{ ...settings, ...change }] });
      await settle();
    },
  };
}

test('a temperature that stays too high for ten minutes is a problem, also if its value is hidden', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  await start({ hotCpu: 90, hide: ['temperature:cpu'] });
  nas.status.temperatures = [{ key: 'cpu', name: 'CPU', celsius: 92 }];
  await pass(11 * READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 0);
  await pass(READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 1);
  assert.ok(homebridge.lines.includes('warn: NAS: Problem: CPU: 92 °C, too hot.'));
  assert.ok(!homebridge.sensorNames().includes('CPU'));
});

test('a short peak sends nothing', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  await start({ hotDrive: 55 });
  nas.status.drives = [drive(57)];
  await pass(9 * READ_MS);
  nas.status.drives = [drive(50)];
  await pass(READ_MS);
  nas.status.drives = [drive(57)];
  await pass(9 * READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 0);
  assert.ok(!homebridge.lines.some(line => line.startsWith('warn')));
});

test('the problem survives a restart without a new message, and ends 3 degrees below the limit', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  await start({ hotDrive: 55 });
  nas.status.drives = [drive(57)];
  await pass(12 * READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 1);
  assert.ok(homebridge.lines.includes('warn: NAS: Problem: Drive 1: 57 °C, too hot.'));
  homebridge.stop();
  homebridge.lines.length = 0;
  await start({ hotDrive: 55 });
  await pass(3 * READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 1);
  assert.ok(!homebridge.lines.some(line => line.startsWith('warn')));
  nas.status.drives = [drive(53)];
  await pass(READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 1);
  nas.status.drives = [drive(52)];
  await pass(READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 0);
  // The text of a problem follows the readings, so the message names the last temperature that was too high.
  assert.ok(homebridge.lines.includes('info: NAS: Solved: Drive 1: 53 °C, too hot.'));
});

test('a sleeping drive leaves the problem as it was', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  await start({ hotDrive: 55 });
  nas.status.drives = [drive(57)];
  await pass(12 * READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 1);
  nas.status.drives = [drive(undefined)];
  await pass(3 * READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 1);
  assert.ok(!homebridge.lines.some(line => line.includes('Solved')));
});

test('settings from before, without the fields, never report a temperature', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  await start();
  nas.status.temperatures = [{ key: 'cpu', name: 'CPU', celsius: 99 }];
  nas.status.drives = [drive(99)];
  await pass(30 * READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 0);
  assert.ok(!homebridge.lines.some(line => line.startsWith('warn')));
  homebridge.stop();
  await start({ hotCpu: 0, hotDrive: '', hotM2: undefined });
  await pass(30 * READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 0);
});

test('a break in the connection starts the ten minutes again', async t => {
  const { homebridge, nas, start, pass } = setup(t);
  await start({ hotCpu: 90 });
  nas.status.temperatures = [{ key: 'cpu', name: 'CPU', celsius: 92 }];
  await pass(8 * READ_MS);
  nas.error = unreachable;
  await pass(5 * READ_MS);
  nas.error = undefined;
  await pass(3 * READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 0);
  await pass(14 * READ_MS);
  assert.equal(homebridge.value('NAS Problem', PROBLEM), 1);
});
