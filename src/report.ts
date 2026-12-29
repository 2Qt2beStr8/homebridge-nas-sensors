import { record } from './data.js';

/** Texts that say nothing about the owner of the NAS. All others are left out. */
const HARMLESS = new Set([
  'model', 'system_version', 'label', 'level', 'filesystem', 'interface_type', 'type', 'status', 'unit', 'message', 'brand', 'vendor',
  'slot', 'size', 'total', 'used', 'available', 'free', 'percent', 'used_percent', 'temperature', 'temp', 'speed', 'power_free', 'mhz', 'ghz',
  'health', 'used_for', 'raid_type', 'state',
]);
/** Names that the system gives, such as volume1, sda, nvme0n1 or md0. */
const SYSTEM_NAME = /^(\/dev\/)?(volume_?\d+|pool_?\d+|sd[a-z]{1,2}\d*|nvme\d+(n\d+)?(p\d+)?|md\d+|hdd\d+|disk_?\d+|cpu\d*|fan\d*)$/i;
const NUMBER = /^-?[\d.,]+\s?(%|[a-z]{1,4}(\/s)?)?$/i;
const MAX_ENTRIES = 12;

/** Replaces everything that could be personal: serial numbers, addresses, names of people and devices. */
export function anonymous(value: unknown, key = ''): unknown {
  if (Array.isArray(value)) {
    const some = value.slice(0, MAX_ENTRIES).map(entry => anonymous(entry, key));
    return value.length > MAX_ENTRIES ? [...some, `… ${value.length - MAX_ENTRIES} more`] : some;
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(record(value)).map(([name, entry]) => [name, anonymous(entry, name)]));
  }
  if (typeof value !== 'string' || value === '') {
    return value;
  }
  const isHarmless = HARMLESS.has(key) || SYSTEM_NAME.test(value) || (NUMBER.test(value) && value.length < 8);
  return isHarmless ? value : `(text, ${value.length} characters)`;
}

/** The answers of the NAS as a text that can be sent to the developer. */
export function toReport(raw: Record<string, unknown>, version: string): string {
  const { notes, ...pages } = raw;
  return JSON.stringify({ plugin: version, ...record(anonymous(pages)), notes }, null, 1);
}
