import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Status } from './nas.js';
import { ProblemList, findProblems, offlineProblem } from './problem.js';
import type { HotSince, Limits } from './problem.js';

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

// ---- Too hot ----

const MINUTE = 60_000;
const HOT_DRIVE: Limits = { full: undefined, hotDrive: 55 };
const drive = (celsius: number | undefined, key = 'drive-1', name = 'Drive 1') => status({ drives: [{ key, name, celsius, state: 'ok' }] });

/** Readings one minute apart. Tells at which reading the problem became new. */
function replay(temperatures: (number | undefined)[], limits: Limits, language: 'en' | 'de' = 'en', make: (celsius: number | undefined) => Status = drive) {
  const list = new ProblemList();
  const since: HotSince = new Map();
  let addedAt: number | undefined;
  temperatures.forEach((celsius, index) => {
    const current = make(celsius);
    const { added } = list.update(findProblems(current, limits, list.keys, language, since, index * MINUTE), current);
    if (added.length > 0) {
      addedAt ??= index;
    }
  });
  return { addedAt, list };
}
const times = (celsius: number | undefined, count: number): (number | undefined)[] => Array.from({ length: count }, () => celsius);

test('a temperature from the limit on is a problem, but only after ten minutes', () => {
  const { addedAt, list } = replay(times(57, 30), HOT_DRIVE);
  // The first reading that is too high starts the time. After 10 minutes the problem is found, and the second reading makes it new.
  assert.equal(addedAt, 11);
  assert.deepEqual(list.all, [{ key: 'hot:drive:drive-1', text: 'Drive 1: 57 °C, too hot' }]);
  assert.equal(replay(times(55, 30), HOT_DRIVE).addedAt, 11);
  assert.equal(replay(times(54.9, 60), HOT_DRIVE).addedAt, undefined);
  assert.equal(replay(times(57, 11), HOT_DRIVE).addedAt, undefined);
});

test('the text of the problem is in the language of the settings', () => {
  const { list } = replay(times(57.4, 13), HOT_DRIVE, 'de', celsius => drive(celsius, 'drive-1', 'Festplatte 1'));
  assert.deepEqual(list.all.map(({ text }) => text), ['Festplatte 1: 57 °C, zu heiß']);
});

test('a short peak does not count, and a break in between starts the time again', () => {
  assert.equal(replay([...times(57, 10), 50, ...times(57, 10)], HOT_DRIVE).addedAt, undefined);
  assert.equal(replay([...times(57, 10), 50, ...times(57, 12)], HOT_DRIVE).addedAt, 22);
  assert.equal(replay([...times(57, 9), 54.9, ...times(57, 9)], HOT_DRIVE).addedAt, undefined);
});

test('the problem ends 3 degrees below the limit', () => {
  const stays = (celsius: number): boolean => {
    const list = new ProblemList([{ key: 'hot:drive:drive-1', text: 'Drive 1: 57 °C, too hot' }]);
    const current = drive(celsius);
    return list.update(findProblems(current, HOT_DRIVE, list.keys, 'en'), current).gone.length === 0;
  };
  assert.deepEqual([57, 55, 54, 53, 52.1].map(stays), [true, true, true, true, true]);
  assert.deepEqual([52, 51, 40].map(stays), [false, false, false]);
  // Without the problem, 54 is no reason for a new one, however long it lasts.
  assert.equal(replay(times(54, 60), HOT_DRIVE).addedAt, undefined);
});

test('a value that is missing leaves the state as it was', () => {
  const known = [{ key: 'hot:drive:drive-1', text: 'Drive 1: 57 °C, too hot' }];
  const list = new ProblemList(known);
  // A sleeping drive has no temperature. A list that could not be read has no drives at all.
  for (const current of [drive(undefined), status({ drives: undefined })]) {
    const found = findProblems(current, HOT_DRIVE, list.keys, 'en');
    assert.deepEqual(found, []);
    assert.deepEqual(list.update(found, current).gone, []);
  }
  assert.deepEqual(list.update([], undefined).gone, []);
  assert.equal(list.all.length, 1);
  // A drive that is gone is no problem any more.
  assert.deepEqual(list.update([], status({ drives: [] })).gone.map(({ key }) => key), ['hot:drive:drive-1']);
  // A value that was missing before does not start the time, and does not reset it either.
  assert.equal(replay([...times(57, 5), ...times(undefined, 3), ...times(57, 10)], HOT_DRIVE).addedAt, 11);
});

test('after a restart, the problem is not new again, and it still ends 3 degrees below the limit', () => {
  const list = new ProblemList([{ key: 'hot:drive:drive-1', text: 'Drive 1: 57 °C, too hot' }]);
  const hot = drive(57);
  const change = list.update(findProblems(hot, HOT_DRIVE, list.keys, 'en', new Map(), 0), hot);
  assert.deepEqual([change.added, change.gone], [[], []]);
  assert.equal(list.all.length, 1);
  const cool = drive(52);
  assert.deepEqual(list.update(findProblems(cool, HOT_DRIVE, list.keys, 'en', new Map(), MINUTE), cool).gone.map(({ key }) => key), ['hot:drive:drive-1']);
});

test('without a limit, or with 0, nothing is too hot, as in settings from before', () => {
  const burning = (celsius: number | undefined) => status({ temperatures: [{ key: 'cpu', name: 'CPU', celsius }], drives: [{ key: 'drive-1', name: 'Drive 1', celsius, state: 'ok' }, { key: 'm2-1', name: 'M.2 drive 1', celsius, state: 'ok' }] });
  assert.equal(replay(times(99, 60), { full: 90 }, 'en', burning).addedAt, undefined);
  assert.equal(replay(times(99, 60), { full: 90, hotCpu: undefined, hotDrive: undefined, hotM2: undefined }, 'en', burning).addedAt, undefined);
  assert.equal(replay(times(99, 60), { full: 90, hotCpu: 0, hotDrive: 0, hotM2: 0 }, 'en', burning).addedAt, undefined);
});

test('CPU and system, drives and M.2 drives have their own limits', () => {
  const hot = status({
    temperatures: [{ key: 'cpu', name: 'CPU', celsius: 91 }, { key: 'system', name: 'System', celsius: 89 }, { key: 'nas', name: 'NAS', celsius: 95 }],
    drives: [{ key: 'drive-1', name: 'Drive 1', celsius: 56, state: 'ok' }, { key: 'm2-1', name: 'M.2 drive 1', celsius: 74, state: 'ok' }, { key: 'm2-2', name: 'M.2 drive 2', celsius: 76, state: 'ok' }],
  });
  const { list } = replay(times(0, 13), { full: undefined, hotCpu: 90, hotDrive: 55, hotM2: 75 }, 'en', () => hot);
  assert.deepEqual(list.all.map(({ key }) => key), ['hot:temperature:cpu', 'hot:temperature:nas', 'hot:drive:drive-1', 'hot:drive:m2-2']);
  // A drive that is not an M.2 drive is judged by the limit for drives, even at 74 °C.
  const { list: second } = replay(times(0, 13), { full: undefined, hotDrive: 55 }, 'en', () => hot);
  assert.deepEqual(second.all.map(({ key }) => key), ['hot:drive:drive-1']);
});
