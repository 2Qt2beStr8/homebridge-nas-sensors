import { list, number, record, text } from '../data.js';
import type { Drive, Fault, Language, State, Status, Temperature, Ups, Volume } from '../nas.js';
import { nameOf } from '../texts.js';
import type { Pages } from './client.js';

/** The numbers that UGOS uses for the state of a drive. */
const DRIVE_STATES: Record<number, State> = { 0: 'unknown', 1: 'ok', 2: 'warning', 3: 'failed', 4: 'failed', 5: 'unknown' };
const VOLUME_STATES: Record<number, State> = { 0: 'ok', 1: 'warning', 2: 'failed', 3: 'failed' };
/** 8, 9 and 10: the pool is being repaired, rebuilt or gets a new drive. Until that is done, another drive must not fail. */
const POOL_STATES: Record<number, State> = {
  0: 'ok', 1: 'busy', 2: 'warning', 3: 'failed', 4: 'failed', 5: 'busy', 6: 'busy', 7: 'busy',
  8: 'warning', 9: 'warning', 10: 'warning', 11: 'busy', 12: 'busy', 13: 'busy', 14: 'busy',
};
/** Hard drive, SSD and M.2. The other types are external drives, which come and go. */
const M2 = 2;
const EXTERNAL_FROM = 3;
const EXTERNAL_TO = 5;

const ORDER: State[] = ['ok', 'unknown', 'busy', 'warning', 'failed'];
const worse = (a: State, b: State): State => ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b;

/** A drive that sleeps, or a sensor that does not exist, is reported as 0. */
function celsius(value: unknown): number | undefined {
  const degrees = number(value);
  return degrees !== undefined && degrees > 0 && degrees < 150 ? degrees : undefined;
}

function percent(value: number | undefined): number | undefined {
  return value === undefined ? undefined : Math.min(100, Math.max(0, value));
}

/** Only simple characters, so the key can be part of an ID. */
const simple = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** UGOS packs its lists into "result". */
function entries(page: unknown): Record<string, unknown>[] {
  return list(Array.isArray(page) ? page : record(page)['result']).map(record);
}

/** Reads a state and notes numbers that nobody has seen yet. */
function stateOf(states: Record<number, State>, value: unknown, what: string, notes: string[]): State {
  const code = number(value);
  if (code === undefined) {
    return 'unknown';
  }
  const state = states[code];
  if (state === undefined) {
    notes.push(`${what} has the unknown state ${code}.`);
  }
  return state ?? 'unknown';
}

/** Every key is only used once. A second drive with the same place gets a number. */
function unique(key: string, used: Set<string>): string {
  let result = key;
  for (let count = 2; used.has(result); count += 1) {
    result = `${key}-${count}`;
  }
  used.add(result);
  return result;
}

/** A drive is known by its place. If it is replaced, the new one takes over the sensor. */
function toDrives(page: unknown, language: Language, notes: string[]): Drive[] {
  const used = new Set<string>();
  const drives: Drive[] = [];
  let m2 = 0;
  entries(page).forEach((drive, index) => {
    const type = number(drive['type']);
    if (type !== undefined && type >= EXTERNAL_FROM && type <= EXTERNAL_TO) {
      return;
    }
    const isM2 = type === M2 || /nvme/i.test(text(drive['interface_type']) ?? '');
    const slot = text(drive['slot']);
    const name = isM2 ? `M.2 SSD ${++m2}` : text(drive['label']) ?? `${nameOf('drive', language)} ${slot ?? index + 1}`;
    drives.push({
      key: unique(simple(`${isM2 ? 'm2' : 'drive'}-${slot ?? index + 1}`), used),
      name,
      celsius: celsius(drive['temperature']),
      state: stateOf(DRIVE_STATES, drive['status'], name, notes),
    });
  });
  return drives;
}

/** True if no hard drive or SATA SSD sleeps, according to the list of drives. False without a list. */
export function allAwake(page: unknown): boolean {
  if (page === undefined) {
    return false;
  }
  return toDrives(page, 'en', []).every(drive => drive.key.startsWith('m2-') || drive.celsius !== undefined);
}

function toVolumes(page: unknown, language: Language, notes: string[]): Volume[] {
  const used = new Set<string>();
  return entries(page).flatMap(pool => {
    const poolName = text(pool['label']) ?? text(pool['name']) ?? 'Pool';
    const poolState = stateOf(POOL_STATES, pool['status'], poolName, notes);
    return list(pool['volumes']).map(record).map(volume => {
      const id = text(volume['name']) ?? text(volume['label']) ?? String(used.size + 1);
      const name = text(volume['label']) ?? text(volume['name']) ?? `${nameOf('volume', language)} ${used.size + 1}`;
      const total = number(volume['total']);
      const usedBytes = number(volume['used']);
      return {
        key: unique(simple(id) || 'volume', used),
        name,
        percent: percent(total !== undefined && total > 0 && usedBytes !== undefined ? usedBytes / total * 100 : undefined),
        state: worse(stateOf(VOLUME_STATES, volume['status'], name, notes), poolState),
      };
    });
  });
}

/** What UGOS shows under "Temperature monitoring" on its desktop. 0 means that everything is fine. */
function toFaults(page: unknown, language: Language): Fault[] {
  const cooling = record(page);
  const isBad = (key: string): boolean => (number(cooling[key]) ?? 0) !== 0;
  const faults: Fault[] = [];
  if (isBad('fan_status')) {
    faults.push({ key: 'fan', text: nameOf('fanFault', language) });
  }
  if (isBad('cpu_status') || (isBad('status') && faults.length === 0)) {
    faults.push({ key: 'cooling', text: nameOf('coolingFault', language) });
  }
  return faults;
}

function toUps(machine: Record<string, unknown>, language: Language): Ups | undefined {
  const [first] = list(record(machine['hardware'])['ups']).map(record);
  return first ? { name: nameOf('ups', language), percent: percent(number(first['power_free'])) } : undefined;
}

export function toStatus(pages: Pages, language: Language, notes: string[] = []): Status {
  const machine = record(pages.machine);
  const common = record(machine['common']);
  const overview = record(record(pages.sensors)['overview']);
  const cooling = record(pages.cooling);
  const [cpu] = [...list(overview['cpu']), ...list(record(machine['hardware'])['cpu'])].map(record);
  const speeds = [...list(overview['cpu_fan']), ...list(overview['device_fan'])]
    .map(fan => number(record(fan)['speed']))
    .filter(speed => speed !== undefined);
  const cpuTemperature = celsius(cpu?.['temp']) ?? celsius(cooling['cpu_temperature']) ?? celsius(cpu?.['temperature']);
  const temperatures: Temperature[] = [{ key: 'cpu', name: 'CPU', celsius: cpuTemperature }];
  return {
    model: text(common['model']) ?? 'UGREEN NAS',
    version: text(common['system_version']),
    serial: text(common['serial']),
    temperatures,
    drives: pages.drives === undefined ? undefined : toDrives(pages.drives, language, notes),
    volumes: pages.pools === undefined ? undefined : toVolumes(pages.pools, language, notes),
    faults: pages.cooling === undefined ? undefined : toFaults(pages.cooling, language),
    fanSpeed: speeds.length > 0 ? Math.min(...speeds) : number(cooling['fan_speed']),
    ups: toUps(machine, language),
    notes,
  };
}
