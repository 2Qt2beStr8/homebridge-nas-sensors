import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BRANDS, firmwareOf, readBrand } from './brand.js';
import { createNas } from './connect.js';
import { QnapNas } from './qnap/client.js';
import { SynologyNas } from './synology/client.js';
import { UgreenNas } from './ugreen/client.js';

const login = { address: 'http://127.0.0.1:1', username: 'a', password: 'b', language: 'en' } as const;
const quiet = { debug: () => undefined, info: () => undefined, warn: () => undefined };

test('the brand decides the connection', () => {
  const nas = [createNas('ugreen', login, quiet), createNas('synology', login, quiet), createNas('qnap', login, quiet)];
  assert.ok(nas[0] instanceof UgreenNas);
  assert.ok(nas[1] instanceof SynologyNas);
  assert.ok(nas[2] instanceof QnapNas);
  nas.forEach(item => item.close());
});

test('the brand decides the manufacturer in HomeKit', () => {
  assert.deepEqual(Object.values(BRANDS).map(({ manufacturer }) => manufacturer), ['UGREEN', 'Synology', 'QNAP']);
});

test('a missing or unknown brand is UGREEN', () => {
  assert.deepEqual([undefined, null, '', 5, 'foo', 'ugreen', 'UGREEN'].map(readBrand), ['ugreen', 'ugreen', 'ugreen', 'ugreen', 'ugreen', 'ugreen', 'ugreen']);
  assert.deepEqual(['synology', ' Synology ', 'qnap', 'QNAP'].map(readBrand), ['synology', 'synology', 'qnap', 'qnap']);
});

test('HomeKit gets only the numbers of the version', () => {
  assert.equal(firmwareOf('DSM 7.2.1-69057'), '7.2.1');
  assert.equal(firmwareOf('DSM 7.0-41222'), '7.0');
  assert.equal(firmwareOf('DSM 7.4.1-90080 Update 1'), '7.4.1');
  assert.equal(firmwareOf('1.22.1.0022'), '1.22.1');
  assert.equal(firmwareOf('4.2.2'), '4.2.2');
  assert.equal(firmwareOf('5.1.8.2823'), '5.1.8');
  assert.equal(firmwareOf(undefined), '1.0');
  assert.equal(firmwareOf('unknown'), '1.0');
});
