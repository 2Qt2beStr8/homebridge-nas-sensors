import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { Failure, Login } from '../nas.js';
import type { Session, SessionStore } from '../session.js';
import { FakeUgos } from '../testing/fake-ugos.js';
import { until } from '../testing/until.js';
import { isAllowedRedirect, STORAGE_MS, UgreenNas } from './client.js';

async function setup(t: TestContext, change: Partial<Login> = {}, now = Date.now) {
  const ugos = await FakeUgos.start();
  const lines: string[] = [];
  const write = (message: string): void => {
    lines.push(message);
  };
  const login = { address: ugos.address, username: ugos.username, password: ugos.password, language: 'en', ...change } as const;
  const nas = new UgreenNas(login, { debug: write, info: write, warn: write }, 10, now);
  t.after(async () => {
    nas.close();
    await ugos.stop();
  });
  return { ugos, nas, lines, login };
}

const failsWith = (kind: Failure) => (error: unknown): boolean => {
  assert.equal((error as { kind?: unknown }).kind, kind);
  return true;
};

test('reads an anonymized DXP2800 hardware snapshot, including both M.2 drives', async t => {
  const { nas, ugos } = await setup(t);
  const status = await nas.read();
  assert.equal(status.model, 'DXP2800');
  assert.equal(status.version, '1.22.1.0022');
  assert.deepEqual(status.temperatures, [{ key: 'cpu', name: 'CPU', celsius: 58 }]);
  assert.deepEqual(status.drives?.map(({ key, celsius, state }) => [key, celsius, state]), [
    ['drive-1', 49, 'ok'], ['drive-2', 47, 'ok'], ['m2-1', 39, 'ok'], ['m2-2', 39, 'ok'],
  ]);
  assert.deepEqual(status.volumes?.map(({ key, percent, state }) => [key, percent, state]), [['volume1', 42, 'ok'], ['volume2', 27, 'ok']]);
  assert.equal(status.fanSpeed, 865);
  assert.deepEqual(status.faults, []);
  assert.deepEqual(status.notes, []);
  assert.equal(ugos.logins, 1);
});

test('gets the names in the language of the settings page', async t => {
  const { nas } = await setup(t, { language: 'de' });
  assert.deepEqual((await nas.read()).drives?.map(({ name }) => name), ['Festplatte 1', 'Festplatte 2', 'M.2 SSD 1', 'M.2 SSD 2']);
});

test('only reads, and never the SMART pages that wake up drives', async t => {
  const { nas, ugos } = await setup(t);
  await nas.read();
  await nas.read();
  assert.deepEqual(ugos.requests.filter(request => request.startsWith('POST')), ['POST /ugreen/v1/verify/check', 'POST /ugreen/v1/verify/login']);
  assert.ok(!ugos.requests.some(request => /smart/i.test(request)));
});

test('keeps one live connection open, so that UGOS goes on measuring', async t => {
  const { nas, ugos } = await setup(t);
  await nas.read();
  await nas.read();
  assert.equal(ugos.liveConnections, 1);
  await until(() => ugos.messages.length === 1, 'the plugin subscribes');
  assert.deepEqual((JSON.parse(ugos.messages[0] ?? '') as { topics: string[] }).topics, ['cpu_usage', 'cpu_temp']);
  ugos.send(1, Buffer.alloc(300, 'x'));
  ugos.send(9, Buffer.from('ping'));
  await until(() => ugos.controls.includes(10), 'the plugin answers a ping');
  ugos.send(8);
  await new Promise(resolve => setTimeout(resolve, 50));
  await nas.read();
  assert.equal(ugos.liveConnections, 2);
});

test('reads the pools at the start and then rarely, and never while a drive sleeps', async t => {
  let time = 0;
  const { nas, ugos } = await setup(t, {}, () => time);
  const reads = (): number => ugos.requests.filter(request => request.includes('/storage/pool/list')).length;
  const first = await nas.read();
  time = STORAGE_MS - 1;
  assert.deepEqual((await nas.read()).volumes, first.volumes);
  assert.equal(reads(), 1);
  const drives = (ugos.pages as Record<string, unknown>)['/ugreen/v2/storage/disk/list'] as { result: { temperature: number }[] };
  const [drive] = drives.result;
  assert.ok(drive);
  const warm = drive.temperature;
  drive.temperature = 0;
  time = STORAGE_MS;
  assert.deepEqual((await nas.read()).volumes, first.volumes);
  assert.equal(reads(), 1);
  drive.temperature = warm;
  await nas.read();
  assert.equal(reads(), 2);
});

test('does not read storage pools at startup while a hard drive sleeps', async t => {
  let time = 0;
  const { nas, ugos } = await setup(t, {}, () => time);
  const drives = (ugos.pages as Record<string, unknown>)['/ugreen/v2/storage/disk/list'] as { result: { temperature: number }[] };
  const first = drives.result[0];
  assert.ok(first);
  const warm = first.temperature;
  first.temperature = 0;
  await nas.read();
  const poolReads = () => ugos.requests.filter(request => request.includes('/storage/pool/list')).length;
  assert.equal(poolReads(), 0);
  first.temperature = warm;
  time = STORAGE_MS;
  await nas.read();
  assert.equal(poolReads(), 1);
});

test('can skip drive and pool reads for a standby test', async t => {
  const { nas, ugos } = await setup(t, { readDrives: false, readPools: false });
  const status = await nas.read();
  assert.equal(status.drives, undefined);
  assert.equal(status.volumes, undefined);
  assert.ok(!ugos.requests.some(request => request.includes('/storage/disk/list')));
  assert.ok(!ugos.requests.some(request => request.includes('/storage/pool/list')));
});

test('can close the UGOS desktop connection for a standby test', async t => {
  const { nas, ugos } = await setup(t, { desktopConnection: false });
  await nas.read();
  await nas.read();
  assert.equal(ugos.liveConnections, 0);
});

test('shares the first login between concurrent reads', async t => {
  const { nas, ugos } = await setup(t, { desktopConnection: false });
  const [status, raw] = await Promise.all([nas.read(), nas.raw()]);
  assert.equal(status.model, 'DXP2800');
  assert.ok(raw['machine']);
  assert.equal(ugos.logins, 1);
  assert.deepEqual(ugos.requests.filter(request => request.startsWith('POST')), [
    'POST /ugreen/v1/verify/check',
    'POST /ugreen/v1/verify/login',
  ]);
});

test('shares one renewed login when concurrent reads find an expired token', async t => {
  const { nas, ugos } = await setup(t, { desktopConnection: false });
  await nas.read();
  ugos.expire();
  const [first, second] = await Promise.all([nas.read(), nas.read()]);
  assert.equal(first.model, 'DXP2800');
  assert.equal(second.model, 'DXP2800');
  assert.equal(ugos.logins, 2);
});

test('signs in again when the login has expired', async t => {
  const { nas, ugos } = await setup(t);
  await nas.read();
  ugos.expire();
  assert.equal((await nas.read()).model, 'DXP2800');
  assert.equal(ugos.logins, 2);
});

test('a wrong password is tried only once', async t => {
  const { nas, ugos } = await setup(t, { password: 'wrong' });
  await assert.rejects(nas.read(), failsWith('refused'));
  assert.equal(ugos.logins, 1);
});

test('explains an account with a second factor', async t => {
  const { nas, ugos } = await setup(t);
  ugos.twoFactor = true;
  await assert.rejects(nas.read(), failsWith('two-factor'));
});

test('explains an account without administrator rights', async t => {
  const { nas, ugos } = await setup(t);
  ugos.forbidden = true;
  await assert.rejects(nas.read(), failsWith('no-permission'));
});

test('a page that a firmware does not have does not stop the others', async t => {
  const { nas, ugos } = await setup(t);
  delete (ugos.pages as Record<string, unknown>)['/ugreen/v1/storage/pool/list'];
  const status = await nas.read();
  assert.equal(status.volumes, undefined);
  assert.equal(status.drives?.length, 4);
  assert.deepEqual(status.notes, ['The page "pools" could not be read: The NAS answered with code 1003.']);
});

test('follows the NAS to its other port, but not to another device', async t => {
  const { nas, ugos, login } = await setup(t);
  const gate = await FakeUgos.start();
  t.after(() => gate.stop());
  gate.redirect = ugos.address;
  const quiet = { debug: () => undefined, info: () => undefined, warn: () => undefined };
  const other = new UgreenNas({ ...login, address: gate.address }, quiet, 10);
  t.after(() => other.close());
  assert.equal((await other.read()).model, 'DXP2800');
  gate.redirect = 'http://192.0.2.1:9999';
  const lost = new UgreenNas({ ...login, address: gate.address }, quiet, 10);
  await assert.rejects(lost.read(), failsWith('other-device'));
  assert.equal((await nas.read()).model, 'DXP2800');
});

test('says when nothing answers, or something else', async t => {
  const { ugos, login } = await setup(t);
  const quiet = { debug: () => undefined, info: () => undefined, warn: () => undefined };
  const web = createServer((_request, response) => response.end('<html>'));
  await new Promise<void>(resolve => web.listen(0, '127.0.0.1', resolve));
  t.after(() => web.close());
  await assert.rejects(new UgreenNas({ ...login, address: `http://127.0.0.1:${(web.address() as AddressInfo).port}` }, quiet).read(), failsWith('other-device'));
  await ugos.stop();
  await assert.rejects(new UgreenNas(login, quiet).read(), failsWith('unreachable'));
});

test('stops at once when Homebridge stops', async t => {
  const { nas } = await setup(t);
  const reading = nas.read();
  nas.close();
  await assert.rejects(reading);
});

test('neither the password nor the token gets into the log or an error', async t => {
  const { nas, ugos, lines } = await setup(t);
  await nas.read();
  ugos.expire();
  await nas.read();
  await ugos.stop();
  const error = await nas.read().catch((problem: unknown) => problem);
  const all = [...lines, String(error)].join('\n');
  assert.ok(!all.includes(ugos.password));
  assert.ok(!/token=|[0-9a-f]{8}-[0-9a-f]{4}/.test(all));
});

/** A store in memory, as the file survives a restart. */
function memory(): SessionStore {
  let saved: Session | undefined;
  return { load: () => saved, save: session => void (saved = structuredClone(session)) };
}

test('uses the login from before a restart, so that sleeping drives are not woken', async t => {
  const { ugos, login } = await setup(t);
  const lines: string[] = [];
  const write = (message: string): void => {
    lines.push(message);
  };
  const store = memory();
  const start = (change: Partial<Login> = {}): UgreenNas => {
    const nas = new UgreenNas({ ...login, ...change }, { debug: write, info: write, warn: write }, 10, Date.now, store);
    t.after(() => nas.close());
    return nas;
  };
  const first = start();
  await first.read();
  first.close();
  // Both hard drives sleep now: the pools must not be asked, and the last answer stays.
  ugos.pages['/ugreen/v2/storage/disk/list'].result.forEach(drive => {
    if (drive.type === 0) {
      drive.temperature = 0;
    }
  });
  const asked = ugos.requests.length;
  const status = await start().read();
  assert.equal(ugos.logins, 1);
  assert.equal(status.volumes?.length, 2);
  assert.ok(!ugos.requests.slice(asked).some(request => /verify|storage\/pool/.test(request)));
  assert.ok(lines.includes('Using the login from before the restart.'));

  // The NAS has forgotten the login: sign in once and save the new one.
  ugos.expire();
  await start().read();
  assert.equal(ugos.logins, 2);
  await start().read();
  assert.equal(ugos.logins, 2);

  // Another account does not get the saved login.
  await assert.rejects(start({ username: 'somebody' }).read(), failsWith('refused'));
  assert.equal(ugos.logins, 3);

  // A changed password is checked at once.
  await assert.rejects(start({ password: 'wrong' }).read(), failsWith('refused'));
  assert.equal(ugos.logins, 4);
});

test('allows an HTTP-to-HTTPS redirect on the same NAS', () => {
  assert.equal(isAllowedRedirect(new URL('http://nas.local:9999'), new URL('https://nas.local:9443')), true);
});

test('allows a port change without changing the protocol', () => {
  assert.equal(isAllowedRedirect(new URL('https://nas.local:9443'), new URL('https://nas.local:443')), true);
});

test('does not follow an HTTPS-to-HTTP downgrade', () => {
  assert.equal(isAllowedRedirect(new URL('https://nas.local:9443'), new URL('http://nas.local:9999')), false);
});

test('does not follow redirects to another host or unsupported protocol', () => {
  assert.equal(isAllowedRedirect(new URL('http://nas.local:9999'), new URL('http://attacker.local:9999')), false);
  assert.equal(isAllowedRedirect(new URL('http://nas.local:9999'), new URL('ftp://nas.local:21')), false);
});
