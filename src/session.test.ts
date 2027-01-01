import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { sessionFile } from './session.js';

const session = { address: 'http://nas:9999', username: 'u', clientId: 'c-WEB', check: 'x', origin: 'http://nas:9999', token: 't' };

function folder(t: TestContext): string {
  const path = mkdtempSync(join(tmpdir(), 'nas-'));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}

test('keeps the login of each NAS in a file that only its user can read', t => {
  const path = folder(t);
  const store = sessionFile(() => path, 'one', assert.fail);
  assert.equal(store.load(), undefined);
  store.save(session);
  store.save({ ...session, token: 'second' });
  assert.equal(store.load()?.token, 'second');
  assert.equal(sessionFile(() => path, 'two', assert.fail).load(), undefined);
  const [name] = readdirSync(join(path, 'nas-sensors'));
  if (process.platform !== 'win32') {
    assert.equal(statSync(join(path, 'nas-sensors', name ?? '')).mode & 0o777, 0o600);
  }
  writeFileSync(join(path, 'nas-sensors', name ?? ''), 'broken');
  assert.equal(store.load(), undefined);
});

test('says so if the login cannot be saved', t => {
  const path = join(folder(t), 'file');
  writeFileSync(path, '');
  const warnings: string[] = [];
  sessionFile(() => path, 'one', message => warnings.push(message)).save(session);
  assert.equal(warnings.length, 1);
});
