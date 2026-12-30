import { number, record, text } from '../data.js';
import type { Drive, Fault, Language, State, Status, Volume } from '../nas.js';
import { nameOf } from '../texts.js';

/** The answers of DSM. The storage page is missing if it could not be read. */
export interface Pages {
  info: unknown;
  storage?: unknown;
}

/** The words for disks, volumes and storage pools, as listed in src/readings.ts of rummeyer/homebridge-synology-monitor. Any other word is unknown. */
const STATES = new Map<string, State>([
  ['normal', 'ok'],
  ['warning', 'warning'],
  ['attention', 'warning'],
  ['degraded', 'failed'],
  ['crashed', 'failed'],
  ['abnormal', 'failed'],
  ['broken', 'failed'],
  ['failing', 'failed'],
  ['critical', 'failed'],
  ['damage', 'failed'],
]);
const ORDER: State[] = ['ok', 'busy', 'unknown', 'warning', 'failed'];

const worse = (a: State, b: State): State => (ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b);

function stateOf(value: unknown, name: string, notes: string[]): State {
  const word = text(value)?.toLowerCase();
  if (word === undefined) {
    return 'unknown';
  }
  const state = STATES.get(word);
  if (state === undefined) {
    notes.push(`${name} has the unknown state "${word}".`);
    return 'unknown';
  }
  return state;
}

/** A temperature of 0 or less, or of 150 or more, is not a measurement. */
function degrees(value: unknown): number | undefined {
  const celsius = number(value);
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

/** External drives come and go, so they get no sensor. */
function isExternal(disk: Record<string, unknown>): boolean {
  const type = text(record(disk['container'])['type'])?.toLowerCase();
  return type === 'usb' || type === 'esata';
}

/** The key is the slot, not the serial number, so it stays when a drive is replaced. */
function drives(value: unknown, language: Language, notes: string[]): Drive[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  let m2 = 0;
  const used = new Set<string>();
  return (value as unknown[]).map(record).filter(disk => !isExternal(disk)).map((disk, index): Drive => {
    const isM2 = /nvme/i.test(text(disk['id']) ?? '') || /nvme|m\.?2/i.test(text(disk['diskType']) ?? '');
    const slot = isM2 ? ++m2 : number(disk['order']) ?? index + 1;
    // A drive in an expansion unit has the number of the unit in front of its slot.
    const container = record(disk['container']);
    const type = text(container['type']);
    const box = !isM2 && type !== undefined && type !== 'internal' ? number(container['order']) ?? 0 : undefined;
    const id = box === undefined ? String(slot) : `${box}-${slot}`;
    const label = isM2 ? (language === 'de' ? 'M.2-Festplatte' : 'M.2 drive') : nameOf('drive', language);
    const name = `${label} ${id}`;
    return { key: unique(`${isM2 ? 'm2' : 'drive'}-${id}`, used, notes, 'drive'), name, celsius: degrees(disk['temp']), state: stateOf(disk['status'], name, notes) };
  });
}

/** The state of a volume is the worse one of the volume and its storage pool. */
function volumes(value: unknown, pools: unknown, language: Language, notes: string[]): Volume[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const poolRows = Array.isArray(pools) ? (pools as unknown[]).map(record) : [];
  const used = new Set<string>();
  return (value as unknown[]).map(record).map((volume, index): Volume => {
    const name = `${nameOf('volume', language)} ${number(volume['num_id']) ?? index + 1}`;
    const key = text(volume['vol_path'])?.split('/').filter(Boolean).pop() ?? text(volume['id']) ?? `volume${index + 1}`;
    const size = record(volume['size']);
    const total = number(size['total']);
    const spent = number(size['used']);
    const percent = total !== undefined && total > 0 && spent !== undefined ? Math.round(Math.min(100, Math.max(0, spent / total * 100)) * 10) / 10 : undefined;
    let state = stateOf(volume['status'], name, notes);
    const poolId = text(volume['pool_path']);
    const pool = poolId === undefined ? undefined : poolRows.find(row => text(row['id']) === poolId);
    if (pool) {
      state = worse(state, stateOf(pool['status'], `The storage pool of ${name}`, notes));
    }
    return { key: unique(key, used, notes, 'volume'), name, percent, state };
  });
}

export function toStatus({ info, storage }: Pages, language: Language, notes: string[] = []): Status {
  const system = record(info);
  const celsius = degrees(system['temperature']);
  const store = storage === undefined ? undefined : record(storage);
  const faults: Fault[] = system['temperature_warn'] === true ? [{ key: 'cooling', text: nameOf('coolingFault', language) }] : [];
  return {
    model: text(system['model']) ?? 'Synology',
    version: text(system['version_string']) ?? text(system['version']),
    serial: text(system['serial']),
    temperatures: celsius === undefined ? [] : [{ key: 'nas', name: 'NAS', celsius }],
    drives: store && drives(store['disks'], language, notes),
    volumes: store && volumes(store['volumes'], store['storagePools'], language, notes),
    faults,
    // DSM does not tell the speed of the fans.
    fanSpeed: undefined,
    ups: undefined,
    notes,
  };
}
