/*
 * Starts a real Homebridge with this plugin and a simulated NAS.
 * Checks what the Home app sees, and whether the plugin Smart Sensors can use the values.
 * With "main", the plugin runs in the main bridge instead of its own child bridge.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createClient, listValues, readBridgeAccess, searchServices } from '@2qt2bestr8/homebridge-smart-sensors/dist/values.js';
import { FakeUgos } from '../dist/testing/fake-ugos.js';

const PIN = '031-45-154';
const MAIN = '0E:51:A2:7B:44:01';
const CHILD = '0E:51:A2:7B:44:02';
const MAIN_PORT = 52_881;
const CHILD_PORT = 52_882;
const inMain = process.argv[2] === 'main';
const root = resolve(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'nas-sensors-'));
const plugins = join(work, 'plugins');
const storage = join(work, 'storage');
const configFile = join(storage, 'config.json');
const ugos = await FakeUgos.start();

mkdirSync(join(plugins, '@2qt2bestr8'), { recursive: true });
mkdirSync(storage);
symlinkSync(root, join(plugins, '@2qt2bestr8', 'homebridge-nas-sensors'));

let output = '';
let child;

function start(change = {}, login = {}) {
  const device = { id: 'a1', name: 'My NAS', address: ugos.address, username: ugos.username, password: ugos.password, show: 'leak', ...change, ...login };
  writeFileSync(configFile, JSON.stringify({
    bridge: { name: 'Test', username: MAIN, port: MAIN_PORT, pin: PIN },
    platforms: [{ platform: 'NasSensors', name: 'NAS Sensors', debug: true, devices: [device], ...(inMain ? {} : { _bridge: { username: CHILD, port: CHILD_PORT, name: 'NAS Sensors' } }) }],
  }));
  output = '';
  const folder = join(root, 'node_modules', 'homebridge');
  const { bin } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const homebridge = join(folder, typeof bin === 'string' ? bin : bin.homebridge);
  child = spawn(process.execPath, [homebridge, '-U', storage, '-P', plugins, '--strict-plugin-resolution', '-I'], { stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', chunk => {
      output += chunk;
      // Without the code for pairing, which fills the whole log.
      process.stdout.write(String(chunk).split('\n').filter(line => !line.includes('\u001b[4')).join('\n'));
    });
  }
}

async function stop() {
  if (!child || child.exitCode !== null) {
    return 0;
  }
  const begin = Date.now();
  const ended = new Promise(done => child.once('exit', done));
  child.kill('SIGTERM');
  await ended;
  return Date.now() - begin;
}

const wait = ms => new Promise(done => setTimeout(done, ms));

async function until(check, what, seconds) {
  for (const end = Date.now() + seconds * 1_000; Date.now() < end; await wait(500)) {
    const result = await check();
    if (result) {
      return result;
    }
  }
  throw new Error(`Timeout: ${what}`);
}

const short = type => type.replace(/^0+|-.*$/g, '');

/** The sensors of the NAS as the Home app sees them, for example { CPU: 45 }. */
async function sensors() {
  const response = await fetch(`http://127.0.0.1:${inMain ? MAIN_PORT : CHILD_PORT}/accessories`, { headers: { Authorization: PIN } });
  const { accessories } = await response.json();
  const nas = accessories.find(({ services }) => services[0].characteristics.some(({ value }) => value === 'DXP2800'));
  // Temperature, humidity and leak
  return Object.fromEntries((nas?.services ?? []).filter(({ type }) => ['8A', '82', '83'].includes(short(type))).map(({ characteristics }) => [
    characteristics.find(({ type }) => short(type) === '23')?.value,
    characteristics.find(({ type }) => ['11', '10', '70'].includes(short(type)))?.value,
  ]));
}

function check(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
  console.log(`✓ ${message}`);
}

try {
  start();
  const first = await until(async () => {
    const values = await sensors().catch(() => ({}));
    return 'Volume 2' in values && values;
  }, 'the values of the NAS appear', 60);
  console.log(first);
  check(first['CPU'] === 58 && first['Hard drive 1'] === 49 && first['M.2 SSD 1'] === 39, 'the temperatures are there');
  check(first['Volume 1'] === 42 && first['My NAS Problem'] === 0, 'used space and the problem sensor are there');
  check(ugos.liveConnections === 1, 'the live connection to the NAS is open');

  const access = readBridgeAccess(configFile);
  const quiet = { debug() {}, info() {}, warn() {} };
  const { services } = await searchServices(createClient(access, quiet), access.usernames.length);
  const values = listValues(services);
  console.log(values.map(({ device, value, reading }) => `${device} | ${value} | ${reading.type} | ${reading.value} ${reading.unit ?? ''}`).join('\n'));
  const value = (device, name) => values.find(item => item.device.includes(device) && item.value === name)?.reading.value;
  check(value('CPU', 'Current Temperature') === 58, 'Smart Sensors finds the temperatures');
  check(value('Volume 1', 'Used space') === 42, 'Smart Sensors finds the used space, with its right name');
  check(value('My NAS Problem', 'Fan speed') === 865, 'Smart Sensors finds the speed of the fan');

  ugos.pages['/ugreen/v1/taskmgr/stat/get_all'].overview.cpu[0].temp = 58;
  ugos.pages['/ugreen/v2/storage/disk/list'].result[1].status = 2;
  await until(async () => (await sensors())['My NAS Problem'] === 1, 'the problem sensor turns on', 150);
  check((await sensors())['CPU'] === 58, 'the values follow the NAS');
  check(output.includes('Problem: Hard drive 2: warning.'), 'the log says what is wrong');
  check(ugos.liveConnections === 1 && ugos.logins === 1, 'the live connection and the login last');
  const duration = await stop();
  check(duration < 12_000, `Homebridge stops in time (${duration} ms)`);

  start({ hide: ['drive:drive-1'] });
  const after = await until(async () => {
    const list = await sensors().catch(() => ({}));
    return list['CPU'] === 58 && list;
  }, 'the restart', 60);
  check(after['My NAS Problem'] === 1, 'a restart keeps the problem');
  check(!('Hard drive 1' in after), 'a value that is not wanted is gone');
  check(!/error|generated a warning/i.test(output.replaceAll(/\[debug\].*/g, '')), 'no errors in the log');
  await stop();

  start({}, { password: 'wrong' });
  await until(() => output.includes('refused the user name or password'), 'a wrong password is explained', 60);
  check(!output.includes(ugos.password), 'no password in the log');
  console.log('All checks with a real Homebridge passed.');
} catch (error) {
  console.error(`✗ ${error.message}`);
  process.exitCode = 1;
} finally {
  await stop().catch(() => undefined);
  await ugos.stop();
  rmSync(work, { recursive: true, force: true });
}
process.exit();
