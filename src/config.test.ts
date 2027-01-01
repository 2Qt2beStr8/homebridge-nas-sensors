import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Brand } from './brand.js';
import { homeName, readAddress, readLogin, readSettings } from './config.js';

const nas = { id: 'a1', name: 'NAS', address: '192.168.1.20', username: 'homebridge', password: 'secret' };

test('completes the address', () => {
  assert.equal(readAddress('192.168.1.20'), 'http://192.168.1.20:9999');
  assert.equal(readAddress(' nas.local '), 'http://nas.local:9999');
  assert.equal(readAddress('192.168.1.20:5000'), 'http://192.168.1.20:5000');
  assert.equal(readAddress('https://nas.local'), 'https://nas.local:9443');
  assert.equal(readAddress('https://nas.local:9443/desktop/#/'), 'https://nas.local:9443');
  assert.equal(readAddress('https://nas.example.com:443'), 'https://nas.example.com');
  assert.equal(readAddress('http://nas.local:80/'), 'http://nas.local');
  assert.equal(readAddress('[fd00::5]'), 'http://[fd00::5]:9999');
  assert.equal(readAddress('[fd00::5]:80'), 'http://[fd00::5]');
  for (const wrong of ['', '   ', 'ftp://nas', 'http://', 'not an address', '192.168.1.20:99999', undefined, null, {}]) {
    assert.equal(readAddress(wrong), undefined, String(wrong));
  }
});

const PORTS: [Brand, string, string][] = [['ugreen', '9999', '9443'], ['synology', '5000', '5001'], ['qnap', '8080', '443']];

test('every brand has its usual ports, and a port that was typed wins', () => {
  for (const [brand, http, https] of PORTS) {
    assert.equal(readAddress('nas.local', brand), `http://nas.local:${http}`, brand);
    assert.equal(readAddress('https://nas.local', brand), https === '443' ? 'https://nas.local' : `https://nas.local:${https}`, brand);
    assert.equal(readAddress('nas.local:1234', brand), 'http://nas.local:1234', brand);
    assert.equal(readAddress('https://nas.local:8443', brand), 'https://nas.local:8443', brand);
    assert.equal(readAddress('nas.local:9999', brand), 'http://nas.local:9999', brand);
  }
  assert.equal(readAddress('https://nas.local:443', 'qnap'), 'https://nas.local');
  assert.equal(readAddress('nas.local:5000', 'qnap'), 'http://nas.local:5000');
});

test('the login uses the ports of its brand', () => {
  const login = (brand: string | undefined) => readLogin({ ...nas, brand }, 'en');
  assert.deepEqual(login('synology'), { address: 'http://192.168.1.20:5000', username: 'homebridge', password: 'secret', language: 'en' });
  assert.deepEqual(login('qnap'), { address: 'http://192.168.1.20:8080', username: 'homebridge', password: 'secret', language: 'en' });
  assert.deepEqual(login(undefined), { address: 'http://192.168.1.20:9999', username: 'homebridge', password: 'secret', language: 'en' });
});

test('uses defaults', () => {
  const { devices, problems, complete } = readSettings({ devices: [nas] });
  assert.deepEqual(problems, []);
  assert.equal(complete, true);
  assert.deepEqual(devices, [{
    id: 'a1', name: 'NAS', brand: 'ugreen', address: 'http://192.168.1.20:9999', username: 'homebridge', password: 'secret', language: 'en', show: 'contact', full: 90, hotCpu: undefined, hotDrive: undefined, hotM2: undefined, verifyTls: false, readSystemTemperature: false, readDrives: true, readPools: true, desktopConnection: true, offline: false, hide: new Set(),
  }]);
});

test('a NAS without a brand is a UGREEN NAS, and its ID and keys stay as they were', () => {
  const old = { ...nas, show: 'leak', full: '85', offline: true, hide: ['drive:drive-1'] };
  const [before] = readSettings({ devices: [old] }).devices;
  const [explicit] = readSettings({ devices: [{ ...old, brand: 'ugreen' }] }).devices;
  assert.deepEqual(before, explicit);
  assert.deepEqual([before?.brand, before?.id, before?.name, before?.address, [...before?.hide ?? []]], ['ugreen', 'a1', 'NAS', 'http://192.168.1.20:9999', ['drive:drive-1']]);
  for (const odd of ['', 'UGREEN?', 5, null, 'unknown']) {
    assert.equal(readSettings({ devices: [{ ...old, brand: odd }] }).devices[0]?.brand, 'ugreen', String(odd));
  }
  // Without an ID, the address is the ID, as before.
  assert.equal(readSettings({ devices: [{ ...old, id: undefined }] }).devices[0]?.id, '192.168.1.20');
});

test('the brand changes the ports and nothing else', () => {
  const [synology] = readSettings({ devices: [{ ...nas, brand: 'Synology' }] }).devices;
  const [qnap] = readSettings({ devices: [{ ...nas, brand: 'qnap' }] }).devices;
  assert.deepEqual([synology?.brand, synology?.id, synology?.name, synology?.address], ['synology', 'a1', 'NAS', 'http://192.168.1.20:5000']);
  assert.deepEqual([qnap?.brand, qnap?.id, qnap?.name, qnap?.address], ['qnap', 'a1', 'NAS', 'http://192.168.1.20:8080']);
});

test('the limits for too high temperatures are off if they are missing, empty or 0', () => {
  const limits = (change: object) => {
    const { devices, problems } = readSettings({ devices: [{ ...nas, ...change }] });
    assert.deepEqual(problems, []);
    return [devices[0]?.hotCpu, devices[0]?.hotDrive, devices[0]?.hotM2];
  };
  assert.deepEqual(limits({}), [undefined, undefined, undefined]);
  assert.deepEqual(limits({ hotCpu: 0, hotDrive: '', hotM2: null }), [undefined, undefined, undefined]);
  assert.deepEqual(limits({ hotCpu: 90, hotDrive: '55', hotM2: 75.5 }), [90, 55, 75.5]);
  assert.deepEqual(limits({ hotCpu: 30, hotDrive: 110 }), [30, 110, undefined]);
});

test('a limit outside 30 to 110 is off, and the log says so, but nothing else changes', () => {
  const settings = readSettings({ devices: [{ ...nas, hotCpu: 5, hotDrive: 200, hotM2: 'hot' }] });
  assert.equal(settings.complete, true);
  assert.deepEqual(settings.devices.map(({ hotCpu, hotDrive, hotM2 }) => [hotCpu, hotDrive, hotM2]), [[undefined, undefined, undefined]]);
  assert.deepEqual(settings.problems, [
    '"NAS": hotCpu has to be between 30 and 110, or 0 for off. The warning is off. Open it in the plugin settings.',
    '"NAS": hotDrive has to be between 30 and 110, or 0 for off. The warning is off. Open it in the plugin settings.',
    '"NAS": hotM2 has to be between 30 and 110, or 0 for off. The warning is off. Open it in the plugin settings.',
  ]);
});

test('only enables HTTPS certificate verification when explicitly requested', () => {
  assert.equal(readSettings({ devices: [nas] }).devices[0]?.verifyTls, false);
  assert.equal(readSettings({ devices: [{ ...nas, verifyTls: true }] }).devices[0]?.verifyTls, true);
  assert.equal(readSettings({ devices: [{ ...nas, verifyTls: 'true' }] }).devices[0]?.verifyTls, false);
});

test('can independently disable UGREEN drive, pool and desktop reads', () => {
  const [device] = readSettings({ devices: [{ ...nas, readDrives: false, readPools: false, desktopConnection: false }] }).devices;
  assert.deepEqual([device?.readDrives, device?.readPools, device?.desktopConnection], [false, false, false]);
  const [defaults] = readSettings({ devices: [nas] }).devices;
  assert.deepEqual([defaults?.readDrives, defaults?.readPools, defaults?.desktopConnection], [true, true, true]);
});

test('reads all settings', () => {
  const [device] = readSettings({ language: 'de', devices: [{ ...nas, show: 'leak', full: '85', offline: true, hide: ['drive:drive-1', 5] }] }).devices;
  assert.deepEqual([device?.language, device?.show, device?.full, device?.offline, [...device?.hide ?? []]], ['de', 'leak', 85, true, ['drive:drive-1']]);
  assert.equal(readSettings({ devices: [{ ...nas, full: 0 }] }).devices[0]?.full, undefined);
});

test('says what is missing, and does not remove anything then', () => {
  const problems = (change: object): string[] => {
    const settings = readSettings({ devices: [{ ...nas, ...change }] });
    assert.equal(settings.complete, false);
    return settings.problems;
  };
  assert.deepEqual(problems({ address: '' }), ['"NAS": the address is missing. Open it in the plugin settings.']);
  assert.deepEqual(problems({ address: 'ftp://x' }), ['"NAS": the address is not valid. Open it in the plugin settings.']);
  assert.deepEqual(problems({ username: ' ' }), ['"NAS": the user name is missing. Open it in the plugin settings.']);
  assert.deepEqual(problems({ password: undefined }), ['"NAS": the password is missing. Open it in the plugin settings.']);
  assert.deepEqual(readSettings({ devices: [nas, nas] }).problems, ['"NAS": it is there twice. Open it in the plugin settings.']);
});

test('survives settings that make no sense', () => {
  for (const devices of [undefined, null, 5, 'text', [null], [5], [[]], {}]) {
    assert.deepEqual(readSettings({ devices }).devices, []);
  }
});

test('makes names that HomeKit accepts', () => {
  assert.equal(homeName('  Mein NAS 💾 <1>  '), 'Mein NAS 1');
});
