import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Status } from './nas.js';
import { ProblemList, findProblems, offlineProblem } from './problem.js';

const status = (change: Partial<Status> = {}): Status => ({
  model: 'DXP2800', version: undefined, serial: undefined, temperatures: [], drives: [], volumes: [], faults: [], fanSpeed: undefined, ups: undefined, notes: [], ...change,
});
const volume = (percent: number, state: 'ok' | 'failed' = 'ok') => status({ volumes: [{ key: 'volume1', name: 'Volume 1', percent, state }] });
const none = new Set<string>();

test('finds drives, volumes and faults', () => {
  const found = findProblems(status({
    drives: [{ key: 'drive-1', name: 'Drive 1', celsius: 30, state: 'warning' }, { key: 'drive-2', name: 'Drive 2', celsius: 30, state: 'unknown' }],
    volumes: [{ key: 'volume1', name: 'Volume 1', percent: 95, state: 'failed' }, { key: 'volume2', name: 'Volume 2', percent: 10, state: 'busy' }],
    faults: [{ key: 'fan', text: 'Fan' }],
  }), { full: 90 }, none, 'en');
  assert.deepEqual(found.map(({ text }) => text), ['Drive 1: warning', 'Volume 1: failed', 'Volume 1: 95 % used', 'Fan']);
});

test('a volume close to the limit does not flutter', () => {
  const isFull = (percent: number, active: ReadonlySet<string>): boolean => findProblems(volume(percent), { full: 90 }, active, 'en').length > 0;
  assert.equal(isFull(89.9, none), false);
  assert.equal(isFull(90, none), true);
  assert.equal(isFull(88, new Set(['full:volume1'])), true);
  assert.equal(isFull(87.9, new Set(['full:volume1'])), false);
  assert.equal(findProblems(volume(100), { full: undefined }, none, 'en').length, 0);
});

test('a problem counts from the second reading on, and is only new once', () => {
  const list = new ProblemList();
  const found = findProblems(volume(10, 'failed'), { full: 90 }, none, 'en');
  assert.deepEqual(list.update(found, volume(10)).added, []);
  assert.deepEqual(list.update([], volume(10)).added, []);
  assert.deepEqual(list.update(found, volume(10)).added, []);
  assert.deepEqual(list.update(found, volume(10)).added.map(({ key }) => key), ['volume:volume1']);
  assert.deepEqual(list.update(found, volume(10)).added, []);
  assert.deepEqual(list.update([], volume(10)).gone.map(({ key }) => key), ['volume:volume1']);
  assert.deepEqual(list.all, []);
});

test('what could not be read is not solved', () => {
  const list = new ProblemList([{ key: 'drive:drive-1', text: 'Drive 1: failed' }]);
  assert.deepEqual(list.update([], status({ drives: undefined })).gone, []);
  assert.deepEqual(list.update([offlineProblem('en')], undefined), { added: [offlineProblem('en')], gone: [] });
  assert.deepEqual(list.update([], status({ drives: undefined })).gone, [offlineProblem('en')]);
  assert.deepEqual(list.update([], status()).gone.map(({ key }) => key), ['drive:drive-1']);
});
