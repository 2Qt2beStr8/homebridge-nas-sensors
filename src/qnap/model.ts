import { number } from '../data.js';
import type { Drive, Fault, Language, State, Status, Temperature, Volume } from '../nas.js';
import { nameOf } from '../texts.js';
import { all, find, value } from './xml.js';
import type { XmlNode } from './xml.js';

/** The QDocRoot of each page. A page that could not be read is missing. */
export interface Pages {
  system?: XmlNode;
  disks?: XmlNode;
  volumes?: XmlNode;
}

/** Only the words that the sample answers show (python-qnapstats, tests/responses). Any other word is unknown. */
const HEALTH = new Map<string, State>([['ok', 'ok'], ['warning', 'warning'], ['abnormal', 'failed']]);
const VOLUME = new Map<string, State>([['0', 'ok']]);
const MAX_FANS = 16;

function stateOf(word: string | undefined, known: Map<string, State>, name: string, notes: string[]): State {
  if (word === undefined) {
    return 'unknown';
  }
  const state = known.get(word.toLowerCase());
  if (state === undefined) {
    notes.push(`${name} has the unknown state "${word}".`);
    return 'unknown';
  }
  return state;
}

const round1 = (percent: number): number => Math.round(Math.min(100, Math.max(0, percent)) * 10) / 10;

/** A temperature of 0 or less, or of 150 or more, is not a measurement. */
function degrees(text: string | undefined): number | undefined {
  const celsius = number(text);
  return celsius !== undefined && celsius > 0 && celsius < 150 ? celsius : undefined;
}

/** No key may be used twice, or a drive would take the place of another in the Home app. */
function unique(key: string, used: Set<string>, notes: string[], what: string): string {
  let result = key;
  for (let count = 2; used.has(result); count++) {
    result = `${key}-${count}`;
  }
  if (result !== key) {
    notes.push(`The key "${key}" was there already, so one ${what} has "${result}".`);
  }
  used.add(result);
  return result;
}

/** Speed of the slowest fan. A fan with -1 is broken. */
function fans(system: XmlNode, language: Language, notes: string[]): { speed: number | undefined; faults: Fault[] } {
  const count = Math.min(number(value(system, 'sysfan_count')) ?? 0, MAX_FANS);
  const speeds: number[] = [];
  let broken = false;
  for (let fan = 1; fan <= count; fan++) {
    const state = value(system, `sysfan${fan}_stat`);
    if (state === '-1') {
      broken = true;
      continue;
    }
    if (state !== undefined && state !== '0') {
      notes.push(`Fan ${fan} has the unknown state "${state}".`);
    }
    const speed = number(value(system, `sysfan${fan}`));
    if (speed !== undefined && speed >= 0) {
      speeds.push(speed);
    }
  }
  return { speed: speeds.length > 0 ? Math.min(...speeds) : undefined, faults: broken ? [{ key: 'fan', text: nameOf('fanFault', language) }] : [] };
}

/** The key is the slot ("0:1" is drive 1 of the NAS itself, "3" is drive 3 of an older QTS), not the serial number. */
function place(hd: string, index: number, language: Language, notes: string[], m2: number): { key: string; name: string } {
  const slot = /^(?:(\d+):)?(\d+)$/.exec(hd);
  if (slot) {
    const [, box = '0', bay = ''] = slot;
    const id = box === '0' ? bay : `${box}-${bay}`;
    return { key: `drive-${id}`, name: `${nameOf('drive', language)} ${id}` };
  }
  if (/m\.?2|nvme/i.test(hd)) {
    return { key: `m2-${m2}`, name: `${language === 'de' ? 'M.2-Festplatte' : 'M.2 drive'} ${m2}` };
  }
  notes.push(`The drive "${hd}" has no slot number that the plugin knows.`);
  return { key: `drive-${index + 1}`, name: `${nameOf('drive', language)} ${index + 1}` };
}

function drives(page: XmlNode | undefined, language: Language, notes: string[]): Drive[] | undefined {
  const list = find(page, 'Disk_Info');
  if (!list) {
    return undefined;
  }
  let m2 = 0;
  const used = new Set<string>();
  // An empty slot has no model. In the sample answers, such a slot says "Abnormal".
  return all(list, 'entry').filter(entry => value(entry, 'Model') !== undefined).map((entry, index): Drive => {
    const hd = value(entry, 'HDNo') ?? '';
    if (!/^(?:\d+:)?\d+$/.test(hd) && /m\.?2|nvme/i.test(hd)) {
      m2++;
    }
    const { key, name } = place(hd, index, language, notes, m2);
    return { key: unique(key, used, notes, 'drive'), name, celsius: degrees(value(entry, 'Temperature', 'oC')), state: stateOf(value(entry, 'Health'), HEALTH, name, notes) };
  });
}

function volumes(page: XmlNode | undefined, language: Language, notes: string[]): Volume[] | undefined {
  const list = find(page, 'volumeList');
  if (!list) {
    return undefined;
  }
  const uses = all(find(page, 'volumeUseList'), 'volumeUse');
  const used = new Set<string>();
  // Volumes that are only in the second list are reserved by the system.
  return all(list, 'volume').map((volume, index): Volume => {
    const id = value(volume, 'volumeValue');
    const use = id === undefined ? undefined : uses.find(row => value(row, 'volumeValue') === id);
    const total = number(value(use, 'total_size'));
    const free = number(value(use, 'free_size'));
    const name = value(volume, 'volumeLabel') ?? `${nameOf('volume', language)} ${id ?? index + 1}`;
    return {
      key: unique(`volume${id ?? index + 1}`, used, notes, 'volume'),
      name,
      percent: total !== undefined && total > 0 && free !== undefined ? round1((total - free) / total * 100) : undefined,
      state: stateOf(value(volume, 'volumeStatus'), VOLUME, name, notes),
    };
  });
}

export function toStatus({ system, disks, volumes: space }: Pages, language: Language, notes: string[] = []): Status {
  const sys = find(system, 'func', 'ownContent', 'root');
  const temperatures: Temperature[] = [];
  for (const [key, name, tag] of [['cpu', 'CPU', 'cpu_tempc'], ['system', 'System', 'sys_tempc']] as const) {
    const celsius = degrees(value(sys, tag));
    if (celsius !== undefined) {
      temperatures.push({ key, name, celsius });
    }
  }
  const fan = sys && fans(sys, language, notes);
  return {
    model: value(system, 'model', 'displayModelName') ?? 'QNAP',
    version: value(system, 'firmware', 'version'),
    serial: value(sys, 'serial_number'),
    temperatures,
    drives: drives(disks, language, notes),
    volumes: volumes(space, language, notes),
    faults: fan?.faults,
    fanSpeed: fan?.speed,
    ups: undefined,
    notes,
  };
}
