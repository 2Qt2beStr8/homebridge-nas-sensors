import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { Failure, Login } from '../nas.js';
import type { Session } from '../session.js';
import { FakeDsm } from '../testing/fake-dsm.js';
import { SynologyNas } from './client.js';

async function setup(t: TestContext, change: Partial<Login> = {}) {
  const dsm = await FakeDsm.start();
  const lines: string[] = [];
  const write = (message: string): void => {
    lines.push(message);
  };
  const login = { address: dsm.address, username: dsm.username, password: dsm.password, language: 'en', ...change } as const;
  const nas = new SynologyNas(login, { debug: write, info: write, warn: write });
  t.after(async () => {
    nas.close();
    await dsm.stop();
  });
  return { dsm, nas, lines, login };
}

const failsWith = (kind: Failure) => (error: unknown): boolean => {
  assert.equal((error as { kind?: unknown }).kind, kind);
  return true;
};

test('signs in once and reads all values', async t => {
  const { nas, dsm } = await setup(t, { readSystemTemperature: true });
  const status = await nas.read();
  assert.equal(status.model, 'DS918+');
  assert.equal(status.version, 'DSM 7.0-41222');
  assert.equal(status.serial, '1920PDN001501');
  assert.deepEqual(status.temperatures, [{ key: 'nas', name: 'NAS', celsius: 40 }]);
  assert.deepEqual(status.drives?.map(({ key, celsius, state }) => [key, celsius, state]), [['drive-1', 39, 'ok'], ['drive-2', 40, 'ok'], ['drive-3', 40, 'ok'], ['drive-4', 41, 'ok']]);
  assert.deepEqual(status.volumes?.map(({ key, percent, state }) => [key, percent, state]), [['volume1', 69.6, 'ok']]);
  assert.equal(status.fanSpeed, undefined);
  assert.deepEqual(status.faults, []);
  assert.deepEqual(status.notes, []);
  await nas.read();
  assert.equal(dsm.logins, 1);
});

test('only reads: login, system information and the storage list', async t => {
  const { nas, dsm } = await setup(t);
  await nas.read();
  assert.deepEqual(dsm.calls, ['SYNO.API.Auth.login', 'SYNO.DSM.Info.getinfo', 'SYNO.Storage.CGI.Storage.load_info']);
  assert.ok(!dsm.calls.some(call => /smart|test/i.test(call)));
});

test('asks for version 6 of the login, version 2 of the system information and version 1 of the storage list', async t => {
  const { nas, dsm } = await setup(t);
  await nas.read();
  assert.deepEqual(dsm.versions, ['SYNO.API.Auth@6', 'SYNO.DSM.Info@2', 'SYNO.Storage.CGI.Storage@1']);
});

test('the fake DSM turns down a wrong version with code 104', async t => {
  const { dsm } = await setup(t);
  const post = async (fields: Record<string, string>) => {
    const response = await fetch(`${dsm.address}/webapi/entry.cgi`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) });
    return await response.json() as { success: boolean; error?: { code: number }; data?: { sid?: string } };
  };
  const auth = { api: 'SYNO.API.Auth', method: 'login', account: dsm.username, passwd: dsm.password, format: 'sid' };
  assert.equal((await post({ ...auth, version: '5' })).error?.code, 104);
  const sid = (await post({ ...auth, version: '6' })).data?.sid ?? '';
  assert.notEqual(sid, '');
  assert.equal((await post({ api: 'SYNO.DSM.Info', version: '1', method: 'getinfo', _sid: sid })).error?.code, 104);
  assert.equal((await post({ api: 'SYNO.DSM.Info', version: '2', method: 'getinfo', _sid: sid })).success, true);
  assert.equal((await post({ api: 'SYNO.Storage.CGI.Storage', version: '2', method: 'load_info', _sid: sid })).error?.code, 104);
  assert.equal((await post({ api: 'SYNO.Storage.CGI.Storage', version: '1', method: 'load_info', _sid: sid })).success, true);
});

test('sends the password and the session only in the body of a POST', async t => {
  const { nas, dsm } = await setup(t);
  await nas.read();
  assert.ok(dsm.requests.every(request => request === 'POST /webapi/entry.cgi'));
  assert.ok(dsm.urls.every(url => !url.includes('passwd') && !url.includes('_sid') && !url.includes('account')));
  assert.ok(!dsm.urls.join('').includes(encodeURIComponent(dsm.password)));
});

test('gets the names in the language of the settings page', async t => {
  const { nas } = await setup(t, { language: 'de' });
  assert.deepEqual((await nas.read()).drives?.map(({ name }) => name).slice(0, 2), ['Festplatte 1', 'Festplatte 2']);
});

test('signs in again when the login has expired, but only once', async t => {
  const { nas, dsm } = await setup(t);
  await nas.read();
  dsm.expire();
  assert.equal((await nas.read()).model, 'DS918+');
  assert.equal(dsm.logins, 2);
  dsm.rejectSessions = true;
  await assert.rejects(nas.read(), failsWith('no-permission'));
  assert.equal(dsm.logins, 3);
});

test('a wrong password is tried only once', async t => {
  const { nas, dsm } = await setup(t, { password: 'wrong' });
  await assert.rejects(nas.read(), failsWith('refused'));
  assert.equal(dsm.logins, 1);
  await assert.rejects(nas.read(), failsWith('refused'));
  assert.equal(dsm.logins, 2);
});

const CODES: [number, Failure][] = [
  [400, 'refused'], [401, 'refused'], [407, 'refused'], [408, 'refused'], [409, 'refused'], [410, 'refused'], [411, 'refused'],
  [403, 'two-factor'], [404, 'two-factor'], [406, 'two-factor'],
  [402, 'no-permission'], [105, 'no-permission'],
  [102, 'failed'], [103, 'failed'], [104, 'failed'], [109, 'failed'], [118, 'failed'],
  [106, 'refused'], [107, 'refused'], [119, 'refused'], [999, 'refused'],
];
for (const [code, kind] of CODES) {
  test(`a login error ${code} is ${kind}`, async t => {
    const { nas, dsm } = await setup(t);
    dsm.loginError = code;
    await assert.rejects(nas.read(), failsWith(kind));
    // Code 102 is also the answer of DSM 6 at the new address, so the old one is asked, too.
    assert.equal(dsm.logins, code === 102 ? 2 : 1);
  });
}

test('an unknown login code is refused and named in the text, so that nobody tries again every minute', async t => {
  const { nas, dsm } = await setup(t);
  dsm.loginError = 999;
  await assert.rejects(nas.read(), (error: unknown) => {
    assert.equal((error as { kind?: unknown }).kind, 'refused');
    assert.match((error as Error).message, /999/);
    return true;
  });
});

test('explains an account with a second factor', async t => {
  const { nas, dsm } = await setup(t);
  dsm.twoFactor = true;
  await assert.rejects(nas.read(), failsWith('two-factor'));
  assert.equal(dsm.logins, 1);
});

test('explains an account that may not read the values', async t => {
  const { nas, dsm } = await setup(t);
  dsm.forbidden = true;
  await assert.rejects(nas.read(), failsWith('no-permission'));
});

test('a page that cannot be read does not stop the others', async t => {
  const { nas, dsm } = await setup(t);
  dsm.breakStorage = true;
  const status = await nas.read();
  assert.equal(status.model, 'DS918+');
  assert.equal(status.drives, undefined);
  assert.equal(status.volumes, undefined);
  assert.deepEqual(status.notes, ['The page "storage" could not be read: Synology answered with code 103.']);
});

test('a storage page that is not JSON does not stop the system page', async t => {
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const api = new URLSearchParams(Buffer.concat(chunks).toString('utf8')).get('api');
      response.end(api === 'SYNO.API.Auth' ? JSON.stringify({ data: { sid: 'abc' }, success: true }) : api === 'SYNO.DSM.Info' ? JSON.stringify({ data: { model: 'DS918+' }, success: true }) : '<html>');
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const quiet = { debug: () => undefined, info: () => undefined, warn: () => undefined };
  const nas = new SynologyNas({ address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, username: 'a', password: 'b', language: 'en' }, quiet);
  t.after(() => nas.close());
  const status = await nas.read();
  assert.equal(status.model, 'DS918+');
  assert.equal(status.drives, undefined);
  assert.deepEqual(status.notes, ['The page "storage" could not be read: At this address, there is no Synology NAS with DSM.']);
});

test('answers that make no sense do not break anything', async t => {
  const { nas, dsm } = await setup(t);
  dsm.nonsense = true;
  const status = await nas.read();
  assert.equal(status.model, 'Synology');
  assert.equal(status.drives, undefined);
  assert.equal(status.volumes, undefined);
  assert.deepEqual(status.temperatures, []);
});

test('says when something else answers', async t => {
  const { nas, dsm } = await setup(t);
  dsm.webPage = true;
  await assert.rejects(nas.read(), failsWith('other-device'));
  const quiet = { debug: () => undefined, info: () => undefined, warn: () => undefined };
  const web = createServer((_request, response) => response.end('<html>'));
  await new Promise<void>(resolve => web.listen(0, '127.0.0.1', resolve));
  t.after(() => web.close());
  const other = new SynologyNas({ address: `http://127.0.0.1:${(web.address() as AddressInfo).port}`, username: 'a', password: 'b', language: 'en' }, quiet);
  await assert.rejects(other.read(), failsWith('other-device'));
});

test('says when nothing answers', async t => {
  const { dsm, login } = await setup(t);
  await dsm.stop();
  const quiet = { debug: () => undefined, info: () => undefined, warn: () => undefined };
  await assert.rejects(new SynologyNas(login, quiet).read(), failsWith('unreachable'));
});

test('stops at once when Homebridge stops', async t => {
  const { nas } = await setup(t);
  const reading = nas.read();
  nas.close();
  await assert.rejects(reading);
});

test('raw gives the answers as they are', async t => {
  const { nas } = await setup(t);
  const raw = await nas.raw();
  assert.deepEqual(Object.keys(raw), ['info', 'storage', 'notes']);
});

test('neither the password nor the session gets into the log or an error', async t => {
  const { nas, dsm, lines } = await setup(t);
  await nas.read();
  dsm.expire();
  await nas.read();
  await dsm.stop();
  const error = await nas.read().catch((problem: unknown) => problem);
  const wrong = await setup(t, { password: 'wrong password' });
  const refused = await wrong.nas.read().catch((problem: unknown) => problem);
  const all = [...lines, ...wrong.lines, String(error), String(refused)].join('\n');
  assert.ok(!all.includes(dsm.password));
  assert.ok(!all.includes('wrong password'));
  assert.ok(dsm.issued.length > 0);
  assert.ok(dsm.issued.every(sid => !all.includes(sid)));
});

test('signs in to DSM 6 at its own address', async t => {
  const { nas, dsm } = await setup(t);
  dsm.dsm6 = true;
  assert.equal((await nas.read()).model, 'DS918+');
  assert.deepEqual(dsm.requests.slice(0, 2), ['POST /webapi/entry.cgi', 'POST /webapi/auth.cgi']);
  assert.equal(dsm.logins, 1);
});

test('asks about the device only once, and leaves out its temperature', async t => {
  const { nas, dsm } = await setup(t);
  await nas.read();
  const status = await nas.read();
  assert.equal(status.model, 'DS918+');
  assert.deepEqual(status.temperatures, []);
  assert.equal(dsm.calls.filter(call => call === 'SYNO.DSM.Info.getinfo').length, 1);
  assert.equal(dsm.calls.filter(call => call === 'SYNO.Storage.CGI.Storage.load_info').length, 2);
});

test('with the system temperature, asks about the device every time', async t => {
  const { nas, dsm } = await setup(t, { readSystemTemperature: true });
  await nas.read();
  await nas.read();
  assert.equal(dsm.calls.filter(call => call === 'SYNO.DSM.Info.getinfo').length, 2);
});

test('after a restart, reads only the storage list, and signs in anew if DSM has forgotten the login', async t => {
  const { dsm, login } = await setup(t);
  let kept: Session | undefined;
  const store = { load: () => kept, save: (session: Session) => { kept = session; } };
  const quiet = { debug: () => undefined, info: () => undefined, warn: () => undefined };
  const start = (change: Partial<Login> = {}) => {
    const nas = new SynologyNas({ ...login, ...change }, quiet, store);
    t.after(() => nas.close());
    return nas;
  };
  await start().read();
  assert.ok(!JSON.stringify(kept).includes(dsm.password));
  dsm.calls.length = 0;
  assert.equal((await start().read()).model, 'DS918+');
  assert.deepEqual(dsm.calls, ['SYNO.Storage.CGI.Storage.load_info']);
  dsm.expire();
  assert.equal((await start().read()).model, 'DS918+');
  assert.equal(dsm.logins, 2);
  await assert.rejects(start({ password: 'changed' }).read(), failsWith('refused'));
});
