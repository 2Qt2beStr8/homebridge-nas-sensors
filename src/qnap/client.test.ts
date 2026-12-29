import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Failure } from '../nas.js';
import { FakeQts } from '../testing/fake-qts.js';
import { QnapNas } from './client.js';

const failsWith = (kind: Failure) => (error: unknown): boolean => { assert.equal((error as { kind?: unknown }).kind, kind); return true; };
test('logs in and reads QNAP values', async t => {
  const qts = await FakeQts.start(); const nas = new QnapNas({ address: qts.address, username: qts.username, password: qts.password, language: 'en' }, { debug: () => undefined, info: () => undefined, warn: () => undefined });
  t.after(async () => { nas.close(); await qts.stop(); });
  const status = await nas.read(); assert.equal(status.model, 'TS-464'); assert.equal(status.volumes?.[0]?.percent, 40); assert.equal(qts.logins, 1);
});
test('does not retry wrong credentials', async t => {
  const qts = await FakeQts.start(); const nas = new QnapNas({ address: qts.address, username: qts.username, password: 'wrong', language: 'en' }, { debug: () => undefined, info: () => undefined, warn: () => undefined });
  t.after(async () => { nas.close(); await qts.stop(); });
  await assert.rejects(nas.read(), failsWith('refused')); assert.equal(qts.logins, 1);
});
test('closes the request controller', async t => {
  const qts = await FakeQts.start(); const nas = new QnapNas({ address: qts.address, username: qts.username, password: qts.password, language: 'en' }, { debug: () => undefined, info: () => undefined, warn: () => undefined });
  t.after(() => qts.stop()); nas.close(); await assert.rejects(nas.read());
});
