import { number, record, text } from '../data.js';
import type { Drive, Fault, Language, State, Status, Volume } from '../nas.js';
import { nameOf } from '../texts.js';

/** The answers of DSM. The storage page is missing if it could not be read. */
export interface Pages {
  info: unknown;
  storage?: unknown;
}

/** Only the words that the sample answers and the documentation of py-synologydsm-api show. Any other word is unknown. */
const DISK = new Map<string, State>([['normal', 'ok']]);
const SPACE = new Map<string, State>([['normal', 'ok'], ['degraded', 'warning']]);
const ORDER: State[] = ['ok', 'busy', 'unknown', 'warning', 'failed'];

const worse = (a: State, b: State): State => (ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b);

function stateOf(value: unknown, known: Map<string, State>, name: string, notes: string[]): State {
  const word = text(value)?.toLowerCase();
  if (word === undefined) {
    return 'unknown';
  }
  const state = known.get(word);
  if (state === undefined) {
    notes.push(`${name} has the unknown state "${word}".`);
    return 'unknown';
  }
  return state;
}

/** The key is the slot, not the serial number, so it stays when a drive is replaced. */
function drives(value: unknown, language: Language, notes: string[]): Drive[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  let m2 = 0;
  return (value as unknown[]).map(record).map((disk, index): Drive => {
    const isM2 = /nvme/i.test(text(disk['id']) ?? '') || /nvme|m\.?2/i.test(text(disk['diskType']) ?? '');
    const slot = isM2 ? ++m2 : number(disk['order']) ?? index + 1;
    const label = isM2 ? (language === 'de' ? 'M.2-Festplatte' : 'M.2 drive') : nameOf('drive', language);
    const name = `${label} ${slot}`;
    return { key: `${isM2 ? 'm2' : 'drive'}-${slot}`, name, celsius: number(disk['temp']), state: stateOf(disk['status'], DISK, name, notes) };
  });
}

/** The state of a volume is the worse one of the volume and its storage pool. */
function volumes(value: unknown, pools: unknown, language: Language, notes: string[]): Volume[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const poolRows = Array.isArray(pools) ? (pools as unknown[]).map(record) : [];
  return (value as unknown[]).map(record).map((volume, index): Volume => {
    const name = `${nameOf('volume', language)} ${number(volume['num_id']) ?? index + 1}`;
    const key = text(volume['vol_path'])?.split('/').filter(Boolean).pop() ?? text(volume['id']) ?? `volume${index + 1}`;
    const size = record(volume['size']);
    const total = number(size['total']);
    const used = number(size['used']);
    const percent = total !== undefined && total > 0 && used !== undefined ? Math.round(Math.min(100, Math.max(0, used / total * 100)) * 10) / 10 : undefined;
    let state = stateOf(volume['status'], SPACE, name, notes);
    const poolId = text(volume['pool_path']);
    const pool = poolId === undefined ? undefined : poolRows.find(row => text(row['id']) === poolId);
    if (pool) {
      state = worse(state, stateOf(pool['status'], SPACE, `The storage pool of ${name}`, notes));
    }
    return { key, name, percent, state };
  });
}

export function toStatus({ info, storage }: Pages, language: Language, notes: string[] = []): Status {
  const system = record(info);
  const celsius = number(system['temperature']);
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
