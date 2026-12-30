import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeName, readAddress, readSettings } from './config.js';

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

test('uses defaults', () => {
  const { devices, problems, complete } = readSettings({ devices: [nas] });
  assert.deepEqual(problems, []);
  assert.equal(complete, true);
  assert.deepEqual(devices, [{
    id: 'a1', name: 'NAS', address: 'http://192.168.1.20:9999', username: 'homebridge', password: 'secret', language: 'en', brand: 'ugreen', show: 'contact', full: 90, offline: false, hide: new Set(),
  }]);
});

test('selects each NAS manufacturer and keeps UGREEN as the old-config default', () => {
  for (const [brand, expected] of [['synology', 'synology'], ['qnap', 'qnap'], ['ugreen', 'ugreen']] as const) {
    assert.equal(readSettings({ devices: [{ ...nas, brand }] }).devices[0]?.brand, expected);
  }
  assert.equal(readSettings({ devices: [nas] }).devices[0]?.brand, 'ugreen');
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
