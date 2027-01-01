import type { PlatformConfig } from 'homebridge';
import { BRANDS, readBrand } from './brand.js';
import type { Brand } from './brand.js';
import { list, number, record, text } from './data.js';
import type { Language, Login } from './nas.js';

/** How the problem sensor appears in the Home app. Only a leak sensor sends a critical message. */
export type ShowAs = 'contact' | 'leak';

export interface NasSettings extends Login {
  /** Stays the same when the NAS gets a new name or address, so rooms and automations are kept. */
  id: string;
  name: string;
  /** Without a brand in the settings, it is a UGREEN NAS. */
  brand: Brand;
  show: ShowAs;
  /** A volume counts as full from this percentage. Undefined: never. */
  full: number | undefined;
  /** A temperature counts as too high from this value, in °C, for CPU and system. Undefined: never. */
  hotCpu: number | undefined;
  /** The same for hard drives and SATA SSDs. */
  hotDrive: number | undefined;
  /** The same for M.2 drives. */
  hotM2: number | undefined;
  /** Also report when the NAS does not answer. */
  offline: boolean;
  /** There are several NAS, so the names of the sensors start with the name of theirs. */
  prefix?: boolean;
  /** Keys of values that do not appear in the Home app. */
  hide: ReadonlySet<string>;
}

export interface Settings {
  devices: NasSettings[];
  /** Write more to the log. */
  debug: boolean;
  /** What is wrong in the settings, for the log. */
  problems: string[];
  /** False if a NAS was left out. Then no accessory may be removed: a typing error must not cost rooms and automations. */
  complete: boolean;
}

const MAX_NAME_LENGTH = 64;
export const HOT_MIN = 30;
export const HOT_MAX = 110;

/** A name that HomeKit accepts: letters, numbers, spaces and simple punctuation, with a letter or number at both ends. */
export function homeName(name: string): string {
  return name
    .replace(/[^\p{L}\p{N}\p{Zs}’'&!._:;()/,-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, MAX_NAME_LENGTH)
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/** "192.168.1.20" becomes "http://192.168.1.20:9999" for UGREEN, with the usual port of the brand. A port that was typed wins. Undefined if it is no address. */
export function readAddress(value: unknown, brand: Brand = 'ugreen'): string | undefined {
  const entered = text(value);
  if (!entered) {
    return undefined;
  }
  const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(entered) ? entered : `http://${entered}`;
  if (!URL.canParse(full)) {
    return undefined;
  }
  const url = new URL(full);
  const port = url.protocol === 'http:' ? BRANDS[brand].http : url.protocol === 'https:' ? BRANDS[brand].https : undefined;
  if (!port || !url.hostname) {
    return undefined;
  }
  // new URL() drops the ports 80 and 443.
  const typed = /^[^/?#]*:(\d+)$/.exec(full.replace(/^[^/]*\/\//, '').replace(/[/?#].*$/, ''))?.[1];
  return `${url.protocol}//${url.hostname}:${typed ?? port}`.replace(/^http:(.*):80$/, 'http:$1').replace(/^https:(.*):443$/, 'https:$1');
}

export function readLanguage(value: unknown): Language {
  return value === 'de' ? 'de' : 'en';
}

/** A text instead of the login says what is missing. */
export function readLogin(value: unknown, language: Language): Login | string {
  const entry = record(value);
  const address = readAddress(entry['address'], readBrand(entry['brand']));
  const username = text(entry['username']);
  const { password } = entry;
  if (!address) {
    return text(entry['address']) ? 'the address is not valid' : 'the address is missing';
  }
  if (!username) {
    return 'the user name is missing';
  }
  // A password that consists of digits can be a number in a config.json that was written by hand.
  return typeof password === 'string' && password !== '' || typeof password === 'number'
    ? { address, username, password: String(password), language, ...(entry['verifyTls'] === true ? { verifyTls: true } : {}), ...(entry['readSystemTemperature'] === true ? { readSystemTemperature: true } : {}) }
    : 'the password is missing';
}

/** 0 means never, no entry means the default. */
function readFull(value: unknown): number | undefined {
  if (value === undefined) {
    return 90;
  }
  const full = number(value);
  return full !== undefined && full >= 1 && full <= 100 ? full : undefined;
}

/** A limit in °C. Missing, empty or 0 means off, so settings from before do not change. A value outside 30 to 110 is off, too, and the log says so. */
function readHot(value: unknown, field: string, name: string, problems: string[]): number | undefined {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    return undefined;
  }
  const limit = number(value);
  if (limit === 0) {
    return undefined;
  }
  if (limit === undefined || limit < HOT_MIN || limit > HOT_MAX) {
    problems.push(`"${name}": ${field} has to be between ${HOT_MIN} and ${HOT_MAX}, or 0 for off. The warning is off. Open it in the plugin settings.`);
    return undefined;
  }
  return limit;
}

export function readSettings(config: PlatformConfig | Record<string, unknown>): Settings {
  const block = record(config);
  const language = readLanguage(block['language']);
  const settings: Settings = { devices: [], debug: block['debug'] === true, problems: [], complete: true };
  const ids = new Set<string>();
  for (const [index, value] of list(block['devices']).entries()) {
    const entry = record(value);
    const name = homeName(text(entry['name']) ?? '') || `NAS ${index + 1}`;
    const login = readLogin(entry, language);
    // The brand is not part of the ID, so the rooms and automations of an existing NAS are kept.
    const id = text(entry['id']) ?? text(entry['address']) ?? '';
    const problem = typeof login === 'string' ? login : ids.has(id) ? 'it is there twice' : undefined;
    if (problem !== undefined || typeof login === 'string') {
      settings.problems.push(`"${name}": ${problem}. Open it in the plugin settings.`);
      settings.complete = false;
      continue;
    }
    ids.add(id);
    settings.devices.push({
      ...login,
      id,
      name,
      brand: readBrand(entry['brand']),
      // Counted as entered, so a typing error in one NAS does not rename the sensors of the other.
      ...(list(block['devices']).length > 1 ? { prefix: true } : {}),
      verifyTls: entry['verifyTls'] === true,
      readSystemTemperature: entry['readSystemTemperature'] === true,
      readDrives: entry['readDrives'] !== false,
      readPools: entry['readPools'] !== false,
      desktopConnection: entry['desktopConnection'] !== false,
      show: entry['show'] === 'leak' ? 'leak' : 'contact',
      full: readFull(entry['full']),
      hotCpu: readHot(entry['hotCpu'], 'hotCpu', name, settings.problems),
      hotDrive: readHot(entry['hotDrive'], 'hotDrive', name, settings.problems),
      hotM2: readHot(entry['hotM2'], 'hotM2', name, settings.problems),
      offline: entry['offline'] === true,
      hide: new Set(list(entry['hide']).filter(item => typeof item === 'string')),
    });
  }
  return settings;
}
