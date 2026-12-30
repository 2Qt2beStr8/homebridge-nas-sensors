import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { State } from '../nas.js';
import { DISKS_XML, SYSTEM_XML, VOLUMES_XML } from '../testing/fake-qts.js';
import { toStatus } from './model.js';
import { find, parseXml, toObject, value } from './xml.js';
import type { XmlNode } from './xml.js';

const doc = (xml: string) => find(parseXml(xml), 'QDocRoot');
const disks = (...rows: [string, string, string, string?][]) => doc(`<QDocRoot><Disk_Info>${rows.map(([hd, model, health, celsius]) => `<entry><HDNo><![CDATA[${hd}]]></HDNo><Model><![CDATA[${model}]]></Model><Health><![CDATA[${health}]]></Health><Temperature><oC><![CDATA[${celsius ?? '30'}]]></oC></Temperature></entry>`).join('')}</Disk_Info></QDocRoot>`);
const nothing: XmlNode = { name: '', attributes: {}, text: '', children: [] };
const object = (xml: string): unknown => toObject(doc(xml) ?? nothing);

test('maps the sample answers', () => {
  const status = toStatus({ system: doc(SYSTEM_XML), disks: doc(DISKS_XML), volumes: doc(VOLUMES_XML) }, 'en');
  assert.equal(status.model, 'TS-451');
  assert.equal(status.drives?.length, 4);
  assert.deepEqual(status.volumes, [{ key: 'volume1', name: 'DataVol1', percent: 85.4, state: 'ok' }]);
  assert.equal(status.fanSpeed, 527);
  assert.deepEqual(status.faults, []);
  assert.deepEqual(status.notes, []);
});

const WORDS: [string, State][] = [['OK', 'ok'], ['ok', 'ok'], ['Warning', 'warning'], ['warning', 'warning'], ['Abnormal', 'failed'], ['ABNORMAL', 'failed']];
for (const [word, state] of WORDS) {
  test(`the health "${word}" is ${state}`, () => {
    const status = toStatus({ disks: disks(['0:1', 'A', word]) }, 'en');
    assert.equal(status.drives?.[0]?.state, state);
    assert.deepEqual(status.notes, []);
  });
}

test('an empty slot is left out, also if it says Abnormal, as in the sample answers of a TS-659', () => {
  const status = toStatus({ disks: disks(['3', 'A', 'OK'], ['4', '', 'Abnormal'], ['5', '', 'Abnormal']) }, 'en');
  assert.deepEqual(status.drives?.map(({ key, state }) => [key, state]), [['drive-3', 'ok']]);
  assert.deepEqual(status.notes, []);
});

test('the key is the slot, an empty slot is left out', () => {
  // The sample answers have neither an expansion unit nor an M.2 drive, so these are made up.
  const status = toStatus({ disks: disks(['0:1', 'A', 'OK'], ['0:2', '', ''], ['1:2', 'B', 'OK'], ['M.2 1', 'C', 'OK']) }, 'en');
  assert.deepEqual(status.drives?.map(({ key, name }) => [key, name]), [['drive-1', 'Drive 1'], ['drive-1-2', 'Drive 1-2'], ['m2-1', 'M.2 SSD 1']]);
  assert.deepEqual(toStatus({ disks: disks(['M.2 1', 'C', 'OK']) }, 'de').drives?.map(({ name }) => name), ['M.2 SSD 1']);
});

test('M.2 SSD names are identical in both languages and keep their slot keys', () => {
  const page = disks(['M.2 1', 'C', 'OK'], ['NVMe 2', 'D', 'OK']);
  for (const language of ['en', 'de'] as const) {
    assert.deepEqual(toStatus({ disks: page }, language).drives?.map(({ key, name }) => [key, name]), [['m2-1', 'M.2 SSD 1'], ['m2-2', 'M.2 SSD 2']]);
  }
});

test('a slot number without the unit in front of it is a slot too', () => {
  const status = toStatus({ disks: disks(['3', 'A', 'OK'], ['4', 'B', 'OK']) }, 'en');
  assert.deepEqual(status.drives?.map(({ key }) => key), ['drive-3', 'drive-4']);
  assert.deepEqual(status.notes, []);
});

test('no key of a drive or a volume is used twice', () => {
  const status = toStatus({
    disks: disks(['0:1', 'A', 'OK'], ['1', 'B', 'OK'], ['0:1', 'C', 'OK']),
    volumes: doc('<QDocRoot><volumeList><volume><volumeValue>1</volumeValue></volume><volume><volumeValue>1</volumeValue></volume></volumeList></QDocRoot>'),
  }, 'en');
  assert.deepEqual(status.drives?.map(({ key }) => key), ['drive-1', 'drive-1-2', 'drive-1-3']);
  assert.deepEqual(status.volumes?.map(({ key }) => key), ['volume1', 'volume1-2']);
  assert.deepEqual(status.notes, [
    'The key "drive-1" was there already, so one drive has "drive-1-2".',
    'The key "drive-1" was there already, so one drive has "drive-1-3".',
    'The key "volume1" was there already, so one volume has "volume1-2".',
  ]);
  const sample = toStatus({ disks: doc(DISKS_XML), volumes: doc(VOLUMES_XML) }, 'en');
  assert.equal(new Set(sample.drives?.map(({ key }) => key)).size, sample.drives?.length);
});

test('an unknown state is unknown and noted, never a problem', () => {
  const status = toStatus({ disks: disks(['0:1', 'A', 'Strange']), volumes: doc(VOLUMES_XML.replace('<volumeStatus><![CDATA[0]]></volumeStatus>', '<volumeStatus><![CDATA[5]]></volumeStatus>')) }, 'en');
  assert.equal(status.drives?.[0]?.state, 'unknown');
  assert.equal(status.volumes?.[0]?.state, 'unknown');
  assert.deepEqual(status.notes, ['Drive 1 has the unknown state "Strange".', 'DataVol1 has the unknown state "5".']);
});

test('a temperature is only taken if it is above 0 and below 150', () => {
  const status = toStatus({ disks: disks(['0:1', 'A', 'OK', '0'], ['0:2', 'A', 'OK', '150'], ['0:3', 'A', 'OK', '-3'], ['0:4', 'A', 'OK', ''], ['0:5', 'A', 'OK', 'hot'], ['0:6', 'A', 'OK', '1'], ['0:7', 'A', 'OK', '149']) }, 'en');
  assert.deepEqual(status.drives?.map(({ celsius }) => celsius), [undefined, undefined, undefined, undefined, undefined, 1, 149]);
  const system = toStatus({ system: doc(SYSTEM_XML.replace('<cpu_tempc>39</cpu_tempc>', '<cpu_tempc>0</cpu_tempc>').replace('<sys_tempc>38</sys_tempc>', '<sys_tempc>150</sys_tempc>')) }, 'en');
  assert.deepEqual(system.temperatures, []);
  const one = toStatus({ system: doc(SYSTEM_XML.replace('<cpu_tempc>39</cpu_tempc>', '<cpu_tempc>-1</cpu_tempc>')) }, 'en');
  assert.deepEqual(one.temperatures, [{ key: 'system', name: 'System', celsius: 38 }]);
});

test('a broken fan is a fault, -1 is the word for it', () => {
  const status = toStatus({ system: doc(SYSTEM_XML.replace('<sysfan1_stat>0</sysfan1_stat>', '<sysfan1_stat>-1</sysfan1_stat>')) }, 'en');
  assert.deepEqual(status.faults, [{ key: 'fan', text: 'The NAS reports a problem with the fan' }]);
  assert.equal(status.fanSpeed, undefined);
  const odd = toStatus({ system: doc(SYSTEM_XML.replace('<sysfan1_stat>0</sysfan1_stat>', '<sysfan1_stat>7</sysfan1_stat>')) }, 'en');
  assert.deepEqual(odd.faults, []);
  assert.equal(odd.fanSpeed, 527);
  assert.deepEqual(odd.notes, ['Fan 1 has the unknown state "7".']);
});

test('a part that is missing stays undefined', () => {
  const status = toStatus({}, 'en');
  assert.equal(status.model, 'QNAP');
  assert.equal(status.drives, undefined);
  assert.equal(status.volumes, undefined);
  assert.equal(status.faults, undefined);
  assert.equal(status.fanSpeed, undefined);
  assert.deepEqual(status.temperatures, []);
  const none = toStatus({ volumes: doc('<QDocRoot><volumeList><volume><volumeValue>2</volumeValue></volume></volumeList><volumeUseList><volumeUse><volumeValue>2</volumeValue><total_size>0</total_size><free_size>0</free_size></volumeUse></volumeUseList></QDocRoot>') }, 'en');
  assert.deepEqual(none.volumes, [{ key: 'volume2', name: 'Volume 2', percent: undefined, state: 'unknown' }]);
});

test('the XML reader knows elements, attributes, CDATA and entities', () => {
  const a = find(parseXml('<?xml version="1.0"?><!-- note --><A x="1" y=\'a &amp; b &gt; c\'><B><![CDATA[1 < 2 &amp; <c>]]></B><C>Tom &amp; Jerry &lt;3 &#65;&#x42; &unknown;</C><D/><E>  spaced  </E><F z="a>b"></F></A>'), 'A');
  assert.deepEqual(a?.attributes, { x: '1', y: 'a & b > c' });
  assert.equal(value(a, 'B'), '1 < 2 &amp; <c>');
  assert.equal(value(a, 'C'), 'Tom & Jerry <3 AB &unknown;');
  assert.equal(find(a, 'D')?.text, '');
  assert.equal(value(a, 'D'), undefined);
  assert.equal(value(a, 'E'), 'spaced');
  assert.equal(find(a, 'F')?.attributes['z'], 'a>b');
});

test('CDATA keeps what the NAS wrote, also in the sample answer', () => {
  assert.equal(value(doc(SYSTEM_XML), 'func', 'ownContent', 'root', 'timezone'), '(GMT-05:00) Eastern Time(US &amp; Canada)');
});

test('broken XML is an error, not a result', () => {
  for (const xml of ['<a>', '<a></b>', '<a x=1/>', '<![CDATA[x', '</a>', '<a', '<!-- x']) {
    assert.throws(() => parseXml(xml), Error, xml);
  }
});

test('toObject: the name of an element is the key, its text the value, repeated elements make a list', () => {
  assert.deepEqual(object('<QDocRoot><a>1</a><b><c>x</c><c>y</c></b><d><e><![CDATA[&amp;]]></e></d><f/></QDocRoot>'), { a: '1', b: { c: ['x', 'y'] }, d: { e: '&amp;' }, f: '' });
  assert.deepEqual(object('<QDocRoot><b><c>x</c></b></QDocRoot>'), { b: { c: 'x' } });
});

test('toObject turns the sample answers into objects with lists for repeated elements', () => {
  const disksObject = object(DISKS_XML) as { Disk_Info: { entry: Record<string, unknown>[] }; model: { displayModelName: string } };
  assert.equal(disksObject.model.displayModelName, 'TS-451');
  assert.deepEqual(disksObject.Disk_Info.entry.map(entry => entry['HDNo']), ['0:1', '0:2', '0:3', '0:4']);
  const volumesObject = object(VOLUMES_XML) as { volumeUseList: { volumeUse: Record<string, unknown>[] } };
  assert.deepEqual(volumesObject.volumeUseList.volumeUse.map(use => use['total_size']), ['5934928510976', '0']);
});

test('toObject is safe against an element called __proto__ and against deep nesting', () => {
  const hostile = object('<QDocRoot><__proto__><x>1</x></__proto__></QDocRoot>');
  assert.deepEqual(Object.keys(hostile as object), ['__proto__']);
  assert.equal(Object.getPrototypeOf(hostile), Object.prototype);
  assert.equal(({} as Record<string, unknown>)['x'], undefined);
  const deep = `<QDocRoot>${'<a>'.repeat(200)}x${'</a>'.repeat(200)}</QDocRoot>`;
  assert.doesNotThrow(() => object(deep));
});
