import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NetworkInterfaceInfo } from 'node:os';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { candidates, discover, makeProbe, typedPort } from './discover.js';
import type { Probe } from './discover.js';
import { FakeDsm } from './testing/fake-dsm.js';
import { FakeQts } from './testing/fake-qts.js';

const nic = (address: string, netmask: string, extra: object = {}): NetworkInterfaceInfo => ({ address, netmask, family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: null, ...extra }) as NetworkInterfaceInfo;
const portOf = (address: string): string => new URL(address).port;

async function server(t: TestContext, body: string) {
  const requests: string[] = [];
  const web = createServer((request, response) => {
    requests.push(`${request.method ?? ''} ${request.url ?? ''}`);
    response.end(body);
  });
  await new Promise<void>(resolve => web.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    web.closeAllConnections();
    web.close();
  });
  return { requests, port: String((web.address() as AddressInfo).port) };
}

async function freePort(): Promise<string> {
  const web = createServer();
  await new Promise<void>(resolve => web.listen(0, '127.0.0.1', resolve));
  const { port } = web.address() as AddressInfo;
  await new Promise<void>(resolve => web.close(() => resolve()));
  return String(port);
}

test('finds a UGREEN, a Synology and a QNAP NAS, and sends no login', async t => {
  const ugreen = await server(t, '{"code":200,"msg":"success"}');
  const dsm = await FakeDsm.start();
  const qts = await FakeQts.start();
  t.after(async () => {
    await dsm.stop();
    await qts.stop();
  });
  const found = await discover(['127.0.0.1'], makeProbe({ ugreen: ugreen.port, synology: portOf(dsm.address), qnap: portOf(qts.address) }));
  assert.deepEqual(found, [{ brand: 'ugreen', address: '127.0.0.1' }, { brand: 'synology', address: '127.0.0.1' }, { brand: 'qnap', address: '127.0.0.1' }]);
  assert.deepEqual(ugreen.requests, ['GET /ugreen/v1/verify/heartbeat']);
  assert.deepEqual(dsm.requests, ['GET /webapi/query.cgi']);
  assert.deepEqual(dsm.urls, ['/webapi/query.cgi?api=SYNO.API.Info&version=1&method=query&query=SYNO.API.Auth']);
  assert.deepEqual(qts.requests, ['GET /cgi-bin/authLogin.cgi']);
  assert.deepEqual([dsm.issued, qts.issued], [[], []]);
  assert.ok(![...dsm.urls, ...qts.urls].some(url => /passw|pwd|account|user|sid/i.test(url.replace('SYNO.API.Info', ''))));
});

test('something else is not a NAS', async t => {
  const web = await server(t, '<html>Hello</html>');
  const json = await server(t, '{"hello":"world"}');
  assert.deepEqual(await discover(['127.0.0.1'], makeProbe({ ugreen: web.port, synology: web.port, qnap: web.port })), []);
  assert.deepEqual(await discover(['127.0.0.1'], makeProbe({ ugreen: json.port, synology: json.port, qnap: json.port })), []);
});

test('an address that is closed or does not answer is no hit, and the wait is short', async t => {
  const closed = await freePort();
  assert.deepEqual(await discover(['127.0.0.1'], makeProbe({ ugreen: closed, synology: closed, qnap: closed })), []);
  const silent = createServer(() => undefined);
  await new Promise<void>(resolve => silent.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    silent.closeAllConnections();
    silent.close();
  });
  const port = String((silent.address() as AddressInfo).port);
  const start = Date.now();
  assert.deepEqual(await discover(['127.0.0.1'], makeProbe({ ugreen: port, synology: port, qnap: port })), []);
  assert.ok(Date.now() - start < 5_000);
});

test('at most 64 requests run at the same time', async () => {
  let active = 0;
  let most = 0;
  const addresses = Array.from({ length: 300 }, (_, index) => `10.0.${Math.floor(index / 250)}.${(index % 250) + 1}`);
  const probe: Probe = async (brand, address) => {
    active++;
    most = Math.max(most, active);
    await new Promise(resolve => setTimeout(resolve, 2));
    active--;
    return brand === 'ugreen' && address === '10.0.0.7';
  };
  assert.deepEqual(await discover(addresses, probe), [{ brand: 'ugreen', address: '10.0.0.7' }]);
  assert.equal(most, 64);
  assert.equal(active, 0);
});

test('the addresses come from private networks of the own interfaces, at most 254 per network', () => {
  const home = candidates({ eth0: [nic('192.168.1.20', '255.255.255.0')] });
  assert.equal(home.length, 254);
  // The own address is asked too, because Homebridge often runs on the NAS itself.
  assert.deepEqual([home[0], home.at(-1), home.includes('192.168.1.20'), home.includes('192.168.1.0'), home.includes('192.168.1.255')], ['192.168.1.1', '192.168.1.254', true, false, false]);
  const wide = candidates({ eth0: [nic('192.168.5.9', '255.255.0.0')] });
  assert.equal(wide.length, 254);
  assert.ok(wide.every(address => address.startsWith('192.168.5.')));
  const small = candidates({ eth0: [nic('10.0.0.70', '255.255.255.192')] });
  assert.equal(small.length, 62);
  assert.deepEqual([small[0], small.at(-1)], ['10.0.0.65', '10.0.0.126']);
  assert.equal(candidates({ eth0: [nic('172.20.0.5', '255.255.0.0')] }).length, 254);
  assert.equal(candidates({ eth0: [nic('192.168.1.20', '255.255.255.0')], wlan0: [nic('192.168.1.21', '255.255.255.0')] }).length, 254);
});

test('public networks, loopback, IPv6, Docker networks and link-local addresses are left out', () => {
  assert.deepEqual(candidates({
    eth0: [nic('8.8.8.8', '255.255.255.0'), nic('169.254.3.4', '255.255.0.0'), nic('fd00::5', 'ffff:ffff:ffff:ffff::', { family: 'IPv6' })],
    lo: [nic('127.0.0.1', '255.0.0.0', { internal: true })],
    docker0: [nic('172.18.0.1', '255.255.0.0')],
    'br-1a2b3c': [nic('192.168.200.1', '255.255.255.0')],
    veth123: [nic('10.9.9.1', '255.255.255.0')],
    eth1: [nic('172.17.0.2', '255.255.0.0')],
    eth2: undefined,
  }), []);
});

test('a port from the address field is asked too, and the hit keeps it', async t => {
  const web = await server(t, '{"code":200,"msg":"success"}');
  const closed = await freePort();
  const probe = makeProbe({ ugreen: closed, synology: closed, qnap: closed });
  assert.deepEqual(await discover(['127.0.0.1'], probe), []);
  const custom = typedPort('ugreen', `192.168.1.20:${web.port}`);
  assert.deepEqual(await discover(['127.0.0.1'], probe, 64, custom), [{ brand: 'ugreen', address: `127.0.0.1:${web.port}` }]);
  assert.deepEqual(web.requests, ['GET /ugreen/v1/verify/heartbeat']);
});

test('only a port that is not the usual one counts as an own port', () => {
  assert.deepEqual(typedPort('ugreen', '192.168.1.20:5002'), { brand: 'ugreen', scheme: 'http', port: '5002' });
  assert.deepEqual(typedPort('synology', 'https://nas.local:5443/'), { brand: 'synology', scheme: 'https', port: '5443' });
  for (const address of [undefined, '', '192.168.1.20', '192.168.1.20:9999', 'ftp://nas:21', 'not an address:x']) {
    assert.equal(typedPort('ugreen', address), undefined);
  }
});

test('UGREEN is also asked on port 5002, and a NAS is listed only once', async () => {
  const answering = (ports: (string | undefined)[]): Probe => async (brand, _address, custom) => brand === 'ugreen' && ports.includes(custom?.port);
  assert.deepEqual(await discover(['10.0.0.7'], answering(['5002'])), [{ brand: 'ugreen', address: '10.0.0.7:5002' }]);
  // The usual port (no own port) wins over 5002, and a typed port wins over both.
  assert.deepEqual(await discover(['10.0.0.7'], answering([undefined, '5002'])), [{ brand: 'ugreen', address: '10.0.0.7' }]);
  const typed = typedPort('ugreen', '10.0.0.7:8123');
  assert.deepEqual(await discover(['10.0.0.7'], answering([undefined, '5002', '8123']), 64, typed), [{ brand: 'ugreen', address: '10.0.0.7:8123' }]);
});
