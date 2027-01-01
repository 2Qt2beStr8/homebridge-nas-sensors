import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { record, text } from './data.js';

/** What is kept of a login to UGOS or DSM, so that a restart does not need a new one. Never the password. */
export interface Session {
  /** The address and the account that the login belongs to, as in the settings. */
  address: string;
  username: string;
  clientId: string;
  /** Tells whether the password is still the same, without containing it. */
  check: string;
  /** Where the NAS answers. It can differ from the address after a redirect. */
  origin: string;
  token: string;
  /** The last answer about the storage pools, which must not be asked while a drive sleeps. */
  pools?: unknown;
  /** Synology: the answer about the device, which accesses the drives. */
  info?: unknown;
}

export interface SessionStore {
  load(): Session | undefined;
  save(session: Session): void;
}

/**
 * One file per NAS in the storage folder of Homebridge, readable only by its user.
 * If it cannot be read or written, the plugin signs in as before.
 */
export function sessionFile(storage: () => string, id: string, warn: (message: string) => void): SessionStore {
  const folder = (): string => join(storage(), 'nas-sensors');
  const file = (): string => join(folder(), `login-${createHash('sha256').update(id).digest('hex').slice(0, 16)}.json`);
  return {
    load(): Session | undefined {
      try {
        const saved = record(JSON.parse(readFileSync(file(), 'utf8')));
        const [address, username, clientId, check, origin, token] = ['address', 'username', 'clientId', 'check', 'origin', 'token'].map(key => text(saved[key]));
        return address && username && clientId && check && origin && token ? { address, username, clientId, check, origin, token, pools: saved['pools'], info: saved['info'] } : undefined;
      } catch {
        return undefined;
      }
    },
    save(session: Session): void {
      try {
        mkdirSync(folder(), { recursive: true, mode: 0o700 });
        // A new file and then a rename: the mode is right from the start, and no half file stays behind.
        const next = `${file()}.new`;
        writeFileSync(next, JSON.stringify(session), { mode: 0o600 });
        renameSync(next, file());
      } catch {
        warn('The login could not be saved. After a restart, the plugin signs in anew, which wakes sleeping drives.');
      }
    },
  };
}
