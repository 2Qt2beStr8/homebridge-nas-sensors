import { networkInterfaces } from 'node:os';
import type { NetworkInterfaceInfo } from 'node:os';
import { BRAND_IDS } from './brand.js';
import type { Brand } from './brand.js';
import { record, text } from './data.js';
import { ask } from './http.js';
import { find, parseXml } from './qnap/xml.js';

/** One second for every request, and no more than 64 at the same time. */
export const TIMEOUT_MS = 1_000;
export const CONCURRENCY = 64;
/** A network with more addresses is cut down to the 254 around the address of this computer. */
const MIN_PREFIX = 24;
/** Interfaces of Docker and its networks. */
const DOCKER = /^(docker|br-|veth)/i;

/** The usual port of the web interface of every brand. */
export const PORTS: Record<Brand, string> = { ugreen: '9999', synology: '5000', qnap: '8080' };
/** Further ports that are asked, too. A real UGREEN DXP2800 had 5002 without its owner having chosen it. */
export const ALSO: readonly Custom[] = [{ brand: 'ugreen', scheme: 'http', port: '5002' }];
/** Pages that answer without a login. Nothing is sent but the request itself. */
const PATHS: Record<Brand, string> = {
  ugreen: '/ugreen/v1/verify/heartbeat',
  synology: '/webapi/query.cgi?api=SYNO.API.Info&version=1&method=query&query=SYNO.API.Auth',
  qnap: '/cgi-bin/authLogin.cgi',
};

export interface Found {
  brand: Brand;
  address: string;
}

/** A port that is not the usual one, for one brand. */
export interface Custom {
  brand: Brand;
  scheme: 'http' | 'https';
  port: string;
}

export type Probe = (brand: Brand, address: string, custom?: Custom) => Promise<boolean>;

/** The own port from what is already in the address field. Undefined without a port, or with the usual one. */
export function typedPort(brand: Brand, value: unknown): Custom | undefined {
  const entered = text(value);
  if (!entered) {
    return undefined;
  }
  const full = entered.includes('://') ? entered : `http://${entered}`;
  if (!URL.canParse(full)) {
    return undefined;
  }
  const { protocol, port } = new URL(full);
  if (!port || (protocol !== 'http:' && protocol !== 'https:') || (protocol === 'http:' && port === PORTS[brand])) {
    return undefined;
  }
  return { brand, scheme: protocol === 'https:' ? 'https' : 'http', port };
}

const toNumber = (ip: string): number => ip.split('.').reduce((sum, part) => sum * 256 + Number(part), 0);
const toIp = (number: number): string => [24, 16, 8, 0].map(shift => Math.floor(number / 2 ** shift) % 256).join('.');
const prefixOf = (mask: string): number => toNumber(mask).toString(2).split('1').length - 1;

function isPrivate(ip: string): boolean {
  const [first = 0, second = 0] = ip.split('.').map(Number);
  return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168);
}

/**
 * The addresses of the private IPv4 networks of this computer, without Docker networks. Not more than 254 per network.
 * The own address counts too: Homebridge often runs on the NAS itself.
 */
export function candidates(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces()): string[] {
  const found = new Set<string>();
  for (const [name, list] of Object.entries(interfaces)) {
    if (DOCKER.test(name)) {
      continue;
    }
    for (const item of list ?? []) {
      // 172.17.0.0/16 is the network that Docker makes by itself.
      if (item.family !== 'IPv4' || item.internal || !isPrivate(item.address) || item.address.startsWith('172.17.')) {
        continue;
      }
      const prefix = Math.max(prefixOf(item.netmask), MIN_PREFIX);
      if (prefix > 30) {
        continue;
      }
      const size = 2 ** (32 - prefix);
      const base = Math.floor(toNumber(item.address) / size) * size;
      for (let host = 1; host < size - 1; host++) {
        found.add(toIp(base + host));
      }
    }
  }
  return [...found];
}

/** Is this the answer of a NAS of this brand? */
function recognize(brand: Brand, body: string): boolean {
  try {
    if (brand === 'qnap') {
      return find(parseXml(body), 'QDocRoot') !== undefined;
    }
    const answer = record(JSON.parse(body));
    return brand === 'ugreen' ? 'code' in answer : typeof answer['success'] === 'boolean';
  } catch {
    return false;
  }
}

export function makeProbe(ports: Record<Brand, string> = PORTS): Probe {
  return async (brand, address, custom) => {
    try {
      const origin = `${custom?.scheme ?? 'http'}://${address}:${custom?.port ?? ports[brand]}`;
      const answer = await ask(new URL(PATHS[brand], origin), { signal: AbortSignal.timeout(TIMEOUT_MS) });
      return recognize(brand, answer.body);
    } catch {
      return false;
    }
  };
}

/**
 * Asks every address for every brand, the further ports and an own port if one was typed, a limited number at the same time.
 * A NAS that answers on more than one port is listed once: with the typed port, else with the usual one.
 */
export async function discover(addresses: string[], probe: Probe = makeProbe(), concurrency = CONCURRENCY, custom?: Custom): Promise<Found[]> {
  const same = (other: Custom): boolean => other.brand === custom?.brand && other.scheme === custom.scheme && other.port === custom.port;
  const ways: { brand: Brand; own?: Custom; rank: number }[] = [
    ...(custom ? [{ brand: custom.brand, own: custom, rank: 0 }] : []),
    ...BRAND_IDS.map(brand => ({ brand, rank: 1 })),
    ...ALSO.filter(other => !same(other)).map(own => ({ brand: own.brand, own, rank: 2 })),
  ];
  const tasks = addresses.flatMap(ip => ways.map(way => ({ ...way, ip })));
  const hits = new Map<string, Found & { rank: number }>();
  let next = 0;
  const worker = async (): Promise<void> => {
    for (let task = tasks[next++]; task; task = tasks[next++]) {
      const { brand, ip, own, rank } = task;
      if (await probe(brand, ip, own) && rank < (hits.get(`${brand} ${ip}`)?.rank ?? Infinity)) {
        // With another port, the address has to say it, and https if that was typed.
        const address = own ? `${own.scheme === 'https' ? 'https://' : ''}${ip}:${own.port}` : ip;
        hits.set(`${brand} ${ip}`, { brand, address, rank });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker()));
  return [...hits.values()]
    .map(({ brand, address }) => ({ brand, address }))
    .sort((a, b) => BRAND_IDS.indexOf(a.brand) - BRAND_IDS.indexOf(b.brand) || a.address.localeCompare(b.address, 'en', { numeric: true }));
}
