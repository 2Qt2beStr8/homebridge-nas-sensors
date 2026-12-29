import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Failure } from '../nas.js';
import { FakeDsm } from '../testing/fake-dsm.js';
import { SynologyNas } from './client.js';

const failsWith = (kind: Failure) => (error: unknown): boolean => { assert.equal((error as { kind?: unknown }).kind, kind); return true; };
test('logs in once and reads Synology status', async t => {
  const dsm = await FakeDsm.start(); const log = { debug: () => undefined, info: () => undefined, warn: () => undefined };
  const nas = new SynologyNas({ address: dsm.address, username: dsm.username, password: dsm.password, language: 'en' }, log);
  t.after(async () => { nas.close(); await dsm.stop(); });
  const status = await nas.read();
  assert.equal(status.model, 'DS923+'); assert.equal(status.drives?.[0]?.celsius, 32); assert.equal(dsm.logins, 1);
});
test('does not retry a wrong password', async t => {
  const dsm = await FakeDsm.start(); const nas = new SynologyNas({ address: dsm.address, username: dsm.username, password: 'wrong', language: 'en' }, { debug: () => undefined, info: () => undefined, warn: () => undefined });
  t.after(async () => { nas.close(); await dsm.stop(); });
  await assert.rejects(nas.read(), failsWith('refused')); assert.equal(dsm.logins, 1);
});
test('can be closed', async t => {
  const dsm = await FakeDsm.start(); const nas = new SynologyNas({ address: dsm.address, username: dsm.username, password: dsm.password, language: 'en' }, { debug: () => undefined, info: () => undefined, warn: () => undefined });
  t.after(() => dsm.stop()); nas.close(); await assert.rejects(nas.read());
});
