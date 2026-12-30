import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toStatus } from './model.js';

const drive = (values: object) => ({ slot: 1, type: 0, status: 1, temperature: 30, ...values });

test('knows a drive by its place, so a new drive takes over the sensor', () => {
  const [before] = toStatus({ drives: { result: [drive({ serial: 'A', label: 'Hard drive 1' })] } }, 'en').drives ?? [];
  const [after] = toStatus({ drives: { result: [drive({ serial: 'B', label: 'Hard drive 1' })] } }, 'en').drives ?? [];
  assert.equal(before?.key, after?.key);
});

test('makes names and keys when UGOS does not send any', () => {
  const { drives, volumes } = toStatus({ drives: [drive({}), drive({}), drive({ slot: undefined, type: 2 })], pools: { result: [{ volumes: [{}, {}] }] } }, 'de');
  assert.deepEqual(drives?.map(({ key, name }) => [key, name]), [['drive-1', 'Festplatte 1'], ['drive-1-2', 'Festplatte 1'], ['m2-3', 'M.2 SSD 1']]);
  assert.deepEqual(volumes?.map(({ key, name, percent }) => [key, name, percent]), [['1', 'Volume 1', undefined], ['2', 'Volume 2', undefined]]);
});

test('uses stable M.2 SSD names in both languages and ignores a NAS-provided label without changing keys', () => {
  const drives = [drive({ type: 2, slot: 1, label: 'Vendor NVMe name' }), drive({ type: 2, slot: 2, label: 'Another vendor name' })];
  for (const language of ['en', 'de'] as const) {
    const status = toStatus({ drives }, language);
    assert.deepEqual(status.drives?.map(({ key, name }) => [key, name]), [['m2-1', 'M.2 SSD 1'], ['m2-2', 'M.2 SSD 2']]);
  }
});

test('leaves out external drives', () => {
  assert.deepEqual(toStatus({ drives: { result: [drive({ type: 3 }), drive({ type: 5 }), drive({ slot: 2, type: 1 })] } }, 'en').drives?.map(({ key }) => key), ['drive-2']);
});

test('a drive that sleeps has no temperature', () => {
  assert.equal(toStatus({ drives: { result: [drive({ temperature: 0 })] } }, 'en').drives?.[0]?.celsius, undefined);
});

test('the state of a volume includes its pool, and work in progress is no problem', () => {
  const state = (pool: number, volume: number) => toStatus({ pools: { result: [{ status: pool, volumes: [{ name: 'volume1', status: volume }] }] } }, 'en').volumes?.[0]?.state;
  assert.equal(state(0, 0), 'ok');
  assert.equal(state(1, 0), 'busy');
  assert.equal(state(3, 0), 'failed');
  assert.equal(state(9, 0), 'warning');
  assert.equal(state(0, 1), 'warning');
  assert.equal(state(1, 2), 'failed');
});

test('an unknown state is noted, but is no problem', () => {
  const status = toStatus({ drives: { result: [drive({ label: 'Drive 1', status: 42 })] } }, 'en');
  assert.equal(status.drives?.[0]?.state, 'unknown');
  assert.deepEqual(status.notes, ['Drive 1 has the unknown state 42.']);
});

test('reads the fan, the cooling and the UPS', () => {
  const status = toStatus({
    machine: { hardware: { ups: [{ model: 'Back-UPS', vendor: 'APC', power_free: '97%' }] } },
    sensors: { overview: { cpu_fan: { speed: 1200 }, device_fan: [{ speed: '800' }, { speed: 900 }] } },
    cooling: { fan_status: 1, cpu_status: 0, status: 1 },
  }, 'en');
  assert.equal(status.fanSpeed, 800);
  assert.deepEqual(status.ups, { name: 'UPS', percent: 97 });
  assert.deepEqual(status.faults?.map(({ key }) => key), ['fan']);
  assert.deepEqual(toStatus({ cooling: { cpu_status: 2 } }, 'en').faults?.map(({ key }) => key), ['cooling']);
});

test('takes the temperature and the fan from wherever they are', () => {
  const status = toStatus({ machine: { hardware: { cpu: [{ temperature: 41 }] } }, cooling: { cpu_temperature: 43, fan_speed: 590 } }, 'en');
  assert.equal(status.temperatures[0]?.celsius, 43);
  assert.equal(status.fanSpeed, 590);
});

test('matches the anonymized DXP2800 field readings observed on UGOS Pro 1.22.1.0022', () => {
  const status = toStatus({
    machine: { common: { model: 'DXP2800', system_version: '1.22.1.0022' } },
    sensors: { overview: { cpu: [{ temp: 58 }], device_fan: [{ speed: 865 }] } },
    cooling: { cpu_temperature: 58, fan_speed: 865, fan_status: 0, cpu_status: 0, status: 0 },
    drives: { result: [
      { slot: 1, type: 0, status: 1, temperature: 49, label: 'Festplatte 1' },
      { slot: 2, type: 0, status: 1, temperature: 47, label: 'Festplatte 2' },
      { slot: 1, type: 2, status: 1, temperature: 39, label: 'M.2-Festplatte 1' },
      { slot: 2, type: 2, status: 1, temperature: 39, label: 'M.2-Festplatte 2' },
    ] },
    pools: { result: [
      { status: 0, volumes: [{ name: 'volume1', label: 'Volume 1', status: 0, total: 1000, used: 420 }] },
      { status: 0, volumes: [{ name: 'volume2', label: 'Volume 2', status: 0, total: 1000, used: 270 }] },
    ] },
  }, 'de');

  assert.equal(status.model, 'DXP2800');
  assert.equal(status.version, '1.22.1.0022');
  assert.deepEqual(status.temperatures.map(({ celsius }) => celsius), [58]);
  assert.deepEqual(status.drives?.map(({ name, celsius, state }) => [name, celsius, state]), [
    ['Festplatte 1', 49, 'ok'],
    ['Festplatte 2', 47, 'ok'],
    ['M.2 SSD 1', 39, 'ok'],
    ['M.2 SSD 2', 39, 'ok'],
  ]);
  assert.deepEqual(status.volumes?.map(({ key, percent, state }) => [key, percent, state]), [
    ['volume1', 42, 'ok'],
    ['volume2', 27, 'ok'],
  ]);
  assert.equal(status.fanSpeed, 865);
  assert.deepEqual(status.faults, []);
  assert.deepEqual(status.notes, []);
});

test('survives answers that make no sense', () => {
  for (const nonsense of [undefined, null, 5, 'text', [], [null], { result: null }, { result: [null, 5] }, { overview: 7 }]) {
    const status = toStatus({ machine: nonsense, sensors: nonsense, cooling: nonsense, pools: nonsense, drives: nonsense }, 'en');
    assert.equal(status.model, 'UGREEN NAS');
  }
});
