/** What the plugin knows about a NAS, the same for all brands. */

export type Language = 'en' | 'de';

/** Busy: the NAS is working on it, for example it creates a new pool. That is not a problem. */
export type State = 'ok' | 'busy' | 'warning' | 'failed' | 'unknown';

/** The key stays the same as long as the thing exists, so rooms and automations are kept. */
export interface Temperature {
  key: string;
  name: string;
  /** Undefined while the NAS does not know it, for example because the drive sleeps. */
  celsius: number | undefined;
}

export interface Drive extends Temperature {
  state: State;
}

export interface Volume {
  key: string;
  name: string;
  /** Used space. */
  percent: number | undefined;
  /** The worse one of the volume and its pool. */
  state: State;
}

export interface Ups {
  name: string;
  /** Charge of the battery. */
  percent: number | undefined;
}

/** Something that the NAS itself reports, apart from drives and volumes. */
export interface Fault {
  key: 'fan' | 'cooling';
  text: string;
}

export interface Status {
  model: string;
  version: string | undefined;
  serial: string | undefined;
  /** Temperatures of the NAS itself. */
  temperatures: Temperature[];
  /** These parts are undefined if they could not be read. */
  drives: Drive[] | undefined;
  volumes: Volume[] | undefined;
  faults: Fault[] | undefined;
  /** Revolutions per minute of the slowest fan. */
  fanSpeed: number | undefined;
  ups: Ups | undefined;
  /** What is missing or unknown, for the debug log. */
  notes: string[];
}

export type Failure =
  /** No answer: turned off, wrong address, firewall. */
  | 'unreachable'
  /** Something answers, but not a NAS of this brand. */
  | 'other-device'
  /** Wrong user name or password, or the account is locked. */
  | 'refused'
  /** The account asks for a second factor. */
  | 'two-factor'
  /** The account may not read the values. */
  | 'no-permission'
  /** Anything else. */
  | 'failed';

export class NasError extends Error {
  override readonly name = 'NasError';

  /** @param message English, without passwords or tokens. */
  constructor(readonly kind: Failure, message: string) {
    super(message);
  }
}

/** Trying again does not help, and a NAS locks out an address after several wrong logins. */
export function needsUser(error: unknown): boolean {
  return error instanceof NasError && ['refused', 'two-factor', 'no-permission'].includes(error.kind);
}

/** A connection to one NAS. It only reads. */
export interface Nas {
  read(): Promise<Status>;
  /** The answers of the NAS as they are, for a report. */
  raw(): Promise<Record<string, unknown>>;
  close(): void;
}

export interface Login {
  /** For example http://192.168.1.20:9999. */
  address: string;
  username: string;
  password: string;
  language: Language;
  /** Synology only: read the system temperature every time, which accesses the drives. Defaults to false. */
  readSystemTemperature?: boolean;
  /** Verify the HTTPS certificate. False by default for compatibility with NAS self-signed certificates. */
  verifyTls?: boolean;
  /** UGREEN only: read drive temperatures and states. Defaults to true. */
  readDrives?: boolean;
  /** UGREEN only: read storage pools and volume usage. Defaults to true. */
  readPools?: boolean;
  /** UGREEN only: keep the UGOS desktop WebSocket open for live values. Defaults to true. */
  desktopConnection?: boolean;
}

export interface Log {
  debug(message: string): void;
  info(message: string): void;
  warn(message: string): void;
}
