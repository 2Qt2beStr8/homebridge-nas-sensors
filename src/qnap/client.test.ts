import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { Failure, Login } from '../nas.js';
import { FakeQts } from '../testing/fake-qts.js';
import { QnapNas } from './client.js';

async function setup(t: TestContext, change: Partial<Login> = {}) {
  const qts = await FakeQts.start();
  const lines: string[] = [];
  const write = (message: string): void => {
    lines.push(message);
  };
  const login = { address: qts.address, username: qts.username, password: qts.password, language: 'en', ...change } as const;
  const nas = new QnapNas(login, { debug: write, info: write, warn: write });
  t.after(async () => {
    nas.close();
    await qts.stop();
  });
  return { qts, nas, lines, login };
}

const failsWith = (kind: Failure) => (error: unknown): boolean => {
  assert.equal((error as { kind?: unknown }).kind, kind);
  return true;
};

/** The value at the end of a path of keys. */
const at = (value: unknown, ...path: string[]): unknown => path.reduce<unknown>((node, key) => (typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[key] : undefined), value);

test('signs in once and reads all values', async t => {
  const { nas, qts } = await setup(t);
  const status = await nas.read();
  assert.equal(status.model, 'TS-451');
  assert.equal(status.version, '4.2.2');
  assert.equal(status.serial, 'Q---');
  assert.deepEqual(status.temperatures, [{ key: 'cpu', name: 'CPU', celsius: 39 }, { key: 'system', name: 'System', celsius: 38 }]);
  assert.deepEqual(status.drives?.map(({ key, celsius, state }) => [key, celsius, state]), [['drive-1', 32, 'ok'], ['drive-2', 32, 'ok'], ['drive-3', 31, 'ok'], ['drive-4', 28, 'ok']]);
  assert.deepEqual(status.volumes?.map(({ key, name, percent, state }) => [key, name, percent, state]), [['volume1', 'DataVol1', 85.4, 'ok']]);
  assert.equal(status.fanSpeed, 527);
  assert.deepEqual(status.faults, []);
  assert.deepEqual(status.notes, []);
  await nas.read();
  assert.equal(qts.logins, 1);
});

test('only reads: the login and three pages', async t => {
  const { nas, qts } = await setup(t);
  await nas.read();
  assert.deepEqual(qts.requests, ['POST /cgi-bin/authLogin.cgi', 'GET /cgi-bin/management/manaRequest.cgi', 'GET /cgi-bin/disk/qsmart.cgi', 'GET /cgi-bin/management/chartReq.cgi']);
  assert.deepEqual(qts.urls.map(url => url.replace(/&sid=[0-9a-f]+$/, '')), [
    '/cgi-bin/authLogin.cgi',
    '/cgi-bin/management/manaRequest.cgi?subfunc=sysinfo&hd=no&multicpu=1',
    '/cgi-bin/disk/qsmart.cgi?func=all_hd_data',
    '/cgi-bin/management/chartReq.cgi?chart_func=disk_usage&disk_select=all&include=all',
  ]);
});

test('sends the user name and the password only in the body of a POST', async t => {
  const { nas, qts } = await setup(t);
  await nas.read();
  const urls = qts.urls.join('\n');
  assert.ok(!urls.includes('pwd') && !urls.includes('user=') && !urls.includes(qts.password));
  assert.ok(!urls.includes(Buffer.from(qts.password).toString('base64')));
});

test('gets the names in the language of the settings page', async t => {
  const { nas } = await setup(t, { language: 'de' });
  assert.deepEqual((await nas.read()).drives?.map(({ name }) => name).slice(0, 2), ['Festplatte 1', 'Festplatte 2']);
});

test('signs in again when the login has expired, but only once', async t => {
  const { nas, qts } = await setup(t);
  await nas.read();
  qts.expire();
  assert.equal((await nas.read()).model, 'TS-451');
  assert.equal(qts.logins, 2);
  qts.rejectSessions = true;
  await assert.rejects(nas.read(), failsWith('no-permission'));
  assert.equal(qts.logins, 3);
});

test('a wrong password is tried only once', async t => {
  const { nas, qts } = await setup(t, { password: 'wrong' });
  await assert.rejects(nas.read(), failsWith('refused'));
  assert.equal(qts.logins, 1);
  await assert.rejects(nas.read(), failsWith('refused'));
  assert.equal(qts.logins, 2);
});

test('a login answer with neither authPassed nor authSid is refused, not failed', async t => {
  const { nas, qts } = await setup(t);
  qts.emptyLogin = true;
  await assert.rejects(nas.read(), failsWith('refused'));
  assert.equal(qts.logins, 1);
});

test('explains an account with a second factor', async t => {
  const { nas, qts } = await setup(t);
  qts.twoFactor = true;
  await assert.rejects(nas.read(), failsWith('two-factor'));
  assert.equal(qts.logins, 1);
});

test('explains an account that may not read the values', async t => {
  const { nas, qts } = await setup(t);
  qts.rejectSessions = true;
  await assert.rejects(nas.read(), failsWith('no-permission'));
  assert.equal(qts.logins, 1);
});

test('a page that cannot be read does not stop the others', async t => {
  const { nas, qts } = await setup(t);
  qts.breakDisks = true;
  const status = await nas.read();
  assert.equal(status.model, 'TS-451');
  assert.equal(status.drives, undefined);
  assert.equal(status.volumes?.length, 1);
  assert.deepEqual(status.notes, ['The page "disks" could not be read: QNAP answered with status 500.']);
});

test('answers that make no sense do not break anything', async t => {
  const { nas, qts } = await setup(t);
  qts.nonsense = true;
  const status = await nas.read();
  assert.equal(status.model, 'QNAP');
  assert.equal(status.drives, undefined);
  assert.equal(status.volumes, undefined);
  assert.equal(status.faults, undefined);
  assert.deepEqual(status.temperatures, []);
});

test('says when something else answers', async t => {
  const { nas, qts } = await setup(t);
  qts.webPage = true;
  await assert.rejects(nas.read(), failsWith('other-device'));
  const quiet = { debug: () => undefined, info: () => undefined, warn: () => undefined };
  const web = createServer((_request, response) => response.end('<html>'));
  await new Promise<void>(resolve => web.listen(0, '127.0.0.1', resolve));
  t.after(() => web.close());
  const other = new QnapNas({ address: `http://127.0.0.1:${(web.address() as AddressInfo).port}`, username: 'a', password: 'b', language: 'en' }, quiet);
  await assert.rejects(other.read(), failsWith('other-device'));
});

test('says when nothing answers', async t => {
  const { qts, login } = await setup(t);
  await qts.stop();
  const quiet = { debug: () => undefined, info: () => undefined, warn: () => undefined };
  await assert.rejects(new QnapNas(login, quiet).read(), failsWith('unreachable'));
});

test('stops at once when Homebridge stops', async t => {
  const { nas } = await setup(t);
  const reading = nas.read();
  nas.close();
  await assert.rejects(reading);
});

test('raw gives the answers as objects, not as XML', async t => {
  const { nas } = await setup(t);
  const raw = await nas.raw();
  assert.deepEqual(Object.keys(raw), ['system', 'disks', 'volumes', 'notes']);
  assert.equal(at(raw, 'system', 'model', 'displayModelName'), 'TS-451');
  assert.equal(at(raw, 'system', 'func', 'ownContent', 'root', 'sysfan1'), '527');
  assert.equal(at(raw, 'system', 'func', 'ownContent', 'root', 'timezone'), '(GMT-05:00) Eastern Time(US &amp; Canada)');
  const entries = at(raw, 'disks', 'Disk_Info', 'entry');
  assert.ok(Array.isArray(entries));
  assert.equal(entries.length, 4);
  assert.equal(at(entries[0], 'HDNo'), '0:1');
  assert.equal(at(entries[3], 'Temperature', 'oC'), '28');
  assert.equal(at(raw, 'volumes', 'volumeList', 'volume', 'volumeLabel'), 'DataVol1');
  assert.equal((at(raw, 'volumes', 'volumeUseList', 'volumeUse') as unknown[]).length, 2);
  assert.ok(!JSON.stringify(raw).includes('<'));
});

test('raw leaves out a page that could not be read', async t => {
  const { nas, qts } = await setup(t);
  qts.breakDisks = true;
  const raw = await nas.raw();
  assert.deepEqual(Object.keys(raw), ['system', 'volumes', 'notes']);
});

test('neither the password nor the session gets into the log or an error', async t => {
  const { nas, qts, lines } = await setup(t);
  await nas.read();
  qts.expire();
  await nas.read();
  await qts.stop();
  const error = await nas.read().catch((problem: unknown) => problem);
  const wrong = await setup(t, { password: 'wrong password' });
  const refused = await wrong.nas.read().catch((problem: unknown) => problem);
  const all = [...lines, ...wrong.lines, String(error), String(refused)].join('\n');
  assert.ok(!all.includes(qts.password));
  assert.ok(!all.includes('wrong password'));
  assert.ok(!all.includes(Buffer.from(qts.password).toString('base64')));
  assert.ok(qts.issued.length > 0);
  assert.ok(qts.issued.every(sid => !all.includes(sid)));
});
