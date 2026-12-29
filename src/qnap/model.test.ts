import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DISKS_XML, SYSTEM_XML, VOLUMES_XML } from '../testing/fake-qts.js';
import { toStatus } from './model.js';
import { find, parseXml, value } from './xml.js';

const doc = (xml: string) => find(parseXml(xml), 'QDocRoot');
const disks = (...rows: [string, string, string][]) => doc(`<QDocRoot><Disk_Info>${rows.map(([hd, model, health]) => `<entry><HDNo><![CDATA[${hd}]]></HDNo><Model><![CDATA[${model}]]></Model><Health><![CDATA[${health}]]></Health><Temperature><oC><![CDATA[30]]></oC></Temperature></entry>`).join('')}</Disk_Info></QDocRoot>`);

test('maps the sample answers', () => {
  const status = toStatus({ system: doc(SYSTEM_XML), disks: doc(DISKS_XML), volumes: doc(VOLUMES_XML) }, 'en');
  assert.equal(status.model, 'TS-451');
  assert.equal(status.drives?.length, 4);
  assert.deepEqual(status.volumes, [{ key: 'volume1', name: 'DataVol1', percent: 85.4, state: 'ok' }]);
  assert.equal(status.fanSpeed, 527);
  assert.deepEqual(status.faults, []);
  assert.deepEqual(status.notes, []);
});

test('the key is the slot, an empty slot is left out', () => {
  // The sample answers have neither an empty slot, an expansion unit nor an M.2 drive, so these are made up.
  const status = toStatus({ disks: disks(['0:1', 'A', 'OK'], ['0:2', '', ''], ['1:2', 'B', 'OK'], ['M.2 1', 'C', 'OK']) }, 'en');
  assert.deepEqual(status.drives?.map(({ key, name }) => [key, name]), [['drive-1', 'Drive 1'], ['drive-1-2', 'Drive 1-2'], ['m2-1', 'M.2 drive 1']]);
  assert.deepEqual(toStatus({ disks: disks(['M.2 1', 'C', 'OK']) }, 'de').drives?.map(({ name }) => name), ['M.2-Festplatte 1']);
});

test('an unknown state is unknown and noted, never a problem', () => {
  const status = toStatus({ disks: disks(['0:1', 'A', 'Warning']), volumes: doc(VOLUMES_XML.replace('<volumeStatus><![CDATA[0]]></volumeStatus>', '<volumeStatus><![CDATA[5]]></volumeStatus>')) }, 'en');
  assert.equal(status.drives?.[0]?.state, 'unknown');
  assert.equal(status.volumes?.[0]?.state, 'unknown');
  assert.deepEqual(status.notes, ['Drive 1 has the unknown state "Warning".', 'DataVol1 has the unknown state "5".']);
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
