/*
 * Installs this plugin next to a real Homebridge with its web interface, and adds a simulated NAS on the settings page,
 * as a user does on a phone. Pictures are saved in the folder "pictures".
 */
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { readSettings } from '../dist/config.js';
import { FakeUgos } from '../dist/testing/fake-ugos.js';

const root = resolve(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'nas-sensors-ui-'));
const pictures = join(root, 'pictures');
const storage = join(work, 'storage');
const german = process.argv[2] === 'de';
const tr = (en, de) => german ? de : en;
const run = (command, args, cwd) => execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const ugos = await FakeUgos.start(9_999);

mkdirSync(pictures, { recursive: true });
mkdirSync(storage);
writeFileSync(join(work, 'package.json'), '{ "private": true }');
const [{ filename }] = JSON.parse(run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', work], root));
run('npm', ['install', '--no-audit', '--no-fund', 'homebridge', 'homebridge-config-ui-x', join(work, filename)], work);
const modules = join(work, 'node_modules');
const configFile = join(storage, 'config.json');
writeFileSync(configFile, JSON.stringify({
  bridge: { name: 'Test', username: '0E:51:A2:7B:44:03', port: 52_883, pin: '482-15-937' },
  platforms: [{ platform: 'config', name: 'Config', port: 8581, auth: 'none', lang: german ? 'de' : 'en' }],
}));

const homebridge = spawn(process.execPath, [join(modules, 'homebridge-config-ui-x', 'dist', 'bin', 'hb-service.js'), 'run', '-U', storage, '-P', modules, '--strict-plugin-resolution', '--stdout', '--allow-root'], {
  cwd: work, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, PATH: `${join(modules, '.bin')}:${process.env.PATH}` },
});
const wait = ms => new Promise(done => setTimeout(done, ms));
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const problems = [];
page.on('pageerror', error => problems.push(String(error)));
const picture = name => page.screenshot({ path: join(pictures, `${german ? 'de' : 'en'}-${name}.png`) });

try {
  const api = 'http://127.0.0.1:8581/api';
  const ask = async (path, options = {}) => (await fetch(`${api}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } })).json();
  for (let tries = 0; ; tries += 1) {
    try {
      await ask('/auth/settings');
      break;
    } catch (error) {
      if (tries > 60) throw error;
      await wait(1_000);
    }
  }
  // The web interface wants a first user. It only lives as long as this test.
  const setup = await ask('/setup-wizard/get-setup-wizard-token');
  await ask('/setup-wizard/create-first-user', {
    method: 'POST', headers: { Authorization: `Bearer ${setup.access_token}` }, body: JSON.stringify({ name: 'Test', username: 'test', password: randomUUID(), admin: true }),
  });
  await wait(15_000);
  const card = page.locator('app-plugin-card', { hasText: /nas sensors/i }).first();
  const open = async () => {
    await page.goto('http://127.0.0.1:8581/plugins');
    await card.waitFor({ timeout: 60_000 });
    await card.locator('.dropdown-toggle').click();
    await page.locator('.dropdown-item').filter({ has: page.locator('.fa-sliders') }).locator('visible=true').first().click();
  };
  const frame = page.frameLocator('iframe');
  const button = (en, de) => frame.getByRole('button', { name: tr(en, de) });
  const save = page.getByRole('button', { name: tr('Save', 'Speichern') });
  /** The names of colors and sizes come from the web interface of Homebridge, so they can only be checked here. */
  const readable = async () => frame.locator('#app').evaluate(app => {
    const wide = [...app.querySelectorAll('*')].filter(item => item.getBoundingClientRect().right > innerWidth + 1).map(item => item.className);
    const small = [...app.querySelectorAll('button, input:not([type=checkbox]), select, summary')].filter(item => item.getBoundingClientRect().height < 40).map(item => `${item.tagName} ${item.textContent}`);
    return [...wide.map(item => `too wide: ${item}`), ...small.map(item => `too small: ${item}`)];
  });
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
    console.log(`✓ ${message}`);
  };

  await open();
  await button('Add a NAS', 'NAS hinzufügen').click();
  await frame.locator('#address').fill('127.0.0.1');
  await frame.locator('#username').fill(ugos.username);
  await frame.locator('#password').fill('wrong');
  await button('Test connection', 'Verbindung testen').click();
  await frame.getByText(tr('The NAS refused the user name or password.', 'Das NAS hat Benutzername oder Passwort abgelehnt.')).waitFor({ timeout: 30_000 });
  await picture('1-refused');
  await frame.locator('#password').fill(ugos.password);
  await frame.locator('#verifyTls').check();
  await button('Test connection', 'Verbindung testen').click();
  await frame.getByText(tr('Connected: DXP2800', 'Verbunden: DXP2800')).waitFor({ timeout: 30_000 });
  await frame.getByText('Volume 2: ').waitFor();
  await frame.locator('#result').evaluate(item => item.scrollIntoView({ block: 'start' }));
  await picture('2-found');
  const text = await frame.locator('#app').innerText();
  console.log(text, await readable());
  check(text.includes('58 °C') && text.includes(tr('Hard drive 1', 'Festplatte 1')) && text.includes(tr('Volume 1: 42 % used, ok', 'Volume 1: 42 % belegt, ok')), 'the values of the NAS are shown');
  check(text.includes('865'), 'the speed of the fan is shown');
  check((await readable()).length === 0, 'the page fits on a phone');
  check(await frame.locator('#name').inputValue() === 'DXP2800', 'the model is the suggested name');
  await frame.getByLabel(/^Volume 2/).uncheck();
  await frame.locator('#report-box summary').click();
  await button('Create report', 'Bericht erstellen').click();
  await frame.locator('#report').waitFor({ timeout: 30_000 });
  const report = await frame.locator('#report').inputValue();
  check(report.includes('DXP2800') && !report.includes('anna') && !report.includes('EC123456789'), 'a report can be made, without personal data');
  await picture('3-report');
  await button('Apply', 'Übernehmen').click();
  await frame.locator('.ns-card h3').waitFor();
  await picture('4-list');
  check((await readable()).length === 0, 'the list fits on a phone');
  check(!await save.isDisabled(), 'the settings can be saved');
  await save.click();
  await wait(3_000);
  const read = () => JSON.parse(readFileSync(configFile, 'utf8')).platforms.filter(item => item.platform === 'NasSensors');
  const [saved] = read();
  check(saved?.devices.length === 1 && saved.devices[0].hide.join() === 'volume:volume2', 'the NAS is saved');
  check(saved.devices[0].verifyTls === true, 'HTTPS certificate verification is saved');
  check(saved.language === (german ? 'de' : 'en'), 'the language of the names is saved');
  check(readSettings(saved).problems.length === 0, 'the plugin can read the settings');
  check(problems.length === 0, 'no errors on the page');

  // Open it again: change the name, then delete the NAS.
  await open();
  await button('Edit', 'Bearbeiten').first().click();
  await frame.locator('#name').fill('Box');
  await button('Apply', 'Übernehmen').click();
  await save.click();
  await wait(3_000);
  const [changed] = read();
  check(changed.devices[0].name === 'Box' && changed.devices[0].id === saved.devices[0].id && changed.devices[0].password === ugos.password, 'a new name keeps everything else');
  await open();
  await button('Delete', 'Löschen').first().click();
  await button('Yes, delete', 'Ja, löschen').click();
  await save.click();
  await wait(3_000);
  check(read().length === 1 && read()[0].devices.length === 0, 'the deleted NAS is gone');
} catch (error) {
  console.error(`✗ ${error.message}`);
  await picture('error').catch(() => undefined);
  console.log(page.url(), await page.locator('body').innerText().catch(() => ''));
  process.exitCode = 1;
} finally {
  console.log('Errors on the page:', problems);
  await browser.close();
  homebridge.kill('SIGTERM');
  await ugos.stop();
  await wait(6_000);
}
process.exit();
