import { randomUUID, scryptSync } from 'node:crypto';
import { number, record, text } from '../data.js';
import { ask } from '../http.js';
import type { Answer } from '../http.js';
import { NasError } from '../nas.js';
import type { Log, Login, Nas, Status } from '../nas.js';
import type { SessionStore } from '../session.js';
import { toStatus } from './model.js';
import type { Pages } from './model.js';

const ENTRY = '/webapi/entry.cgi';
/** Up to DSM 6, the login has its own address. */
const AUTH = '/webapi/auth.cgi';
/** The pages that the web interface of DSM reads, with the version of each API. Nothing here starts a test. */
const PAGES = {
  info: ['SYNO.DSM.Info', '2', 'getinfo'],
  storage: ['SYNO.Storage.CGI.Storage', '1', 'load_info'],
} as const;
type Page = keyof typeof PAGES;

const REFUSED = [400, 401, 407, 408, 409, 410, 411];
const TWO_FACTOR = [403, 404, 406];
const NO_PERMISSION = [402, 105];
const EXPIRED = [106, 107, 119];
/** Codes of the login that say "something is wrong with the NAS", not "the NAS says no". */
const FAILED = [102, 103, 104, 109, 118];

interface Reply {
  success: boolean;
  data: unknown;
  code: number | undefined;
}

const notSynology = (): NasError => new NasError('other-device', 'At this address, there is no Synology NAS with DSM.');

/** Every answer of DSM is a JSON object with "success". */
function reply(answer: Answer): Reply {
  let parsed: Record<string, unknown>;
  try {
    parsed = record(JSON.parse(answer.body));
  } catch {
    throw notSynology();
  }
  const success = parsed['success'];
  if (typeof success !== 'boolean') {
    throw notSynology();
  }
  // It is a DSM, but the web server says that something went wrong.
  if (answer.status < 200 || answer.status >= 300) {
    throw new NasError('failed', `Synology answered with HTTP status ${answer.status}.`);
  }
  return { success, data: parsed['data'], code: number(record(parsed['error'])['code']) };
}

const failed = (code: number | undefined): NasError => new NasError('failed', `Synology answered with code ${code === undefined ? 'unknown' : String(code)}.`);

export class SynologyNas implements Nas {
  private readonly stop = new AbortController();
  private sid: string | undefined;
  /** The answer about the device, kept because asking for it accesses the drives. */
  private info: unknown;
  private readonly clientId: string = randomUUID();
  private salt = this.clientId;
  /** The login is the one from before the restart, and DSM has not accepted it yet. */
  private restored = false;

  constructor(private readonly login: Login, private readonly log: Log, private readonly store?: SessionStore) {
    this.restore();
  }

  async read(): Promise<Status> {
    const { pages, notes } = await this.pages();
    return toStatus(pages, this.login.language, notes);
  }

  async raw(): Promise<Record<string, unknown>> {
    const { pages, notes } = await this.pages();
    return { ...pages, notes };
  }

  close(): void {
    this.stop.abort();
  }

  private async pages(): Promise<{ pages: Pages; notes: string[] }> {
    // Without this page, it is not a Synology NAS that we may read.
    await this.readInfo();
    let storage: unknown;
    const notes: string[] = [];
    try {
      storage = await this.get('storage');
    } catch (error) {
      // Without a session, the NAS has turned down the login itself, not only this page.
      if (!(error instanceof NasError) || !['failed', 'no-permission', 'other-device'].includes(error.kind) || this.sid === undefined) {
        throw error;
      }
      notes.push(`The page "storage" could not be read: ${error.message}`);
    }
    // A new login in the meantime has dropped the kept answer.
    if (this.info === undefined) {
      await this.readInfo();
    }
    this.remember();
    return { pages: { info: this.info, ...(storage === undefined ? {} : { storage }) }, notes };
  }

  /**
   * SYNO.DSM.Info accesses the drives, unlike the storage list (measured on a DS213+ with DSM 6). So it is read once for each
   * login, without its temperature, which would grow old. With the setting for the system temperature, it is read every time.
   */
  private async readInfo(): Promise<void> {
    const every = this.login.readSystemTemperature === true;
    if (!every && this.sid !== undefined && this.info !== undefined) {
      return;
    }
    const info = await this.get('info');
    if (every) {
      this.info = info;
      return;
    }
    const rest = { ...record(info) };
    delete rest['temperature'];
    delete rest['temperature_warn'];
    this.info = rest;
  }

  private check(): string {
    return scryptSync(this.login.password, this.salt, 32).toString('base64');
  }

  private restore(): void {
    const saved = this.store?.load();
    if (!saved || saved.address !== this.login.address || saved.username !== this.login.username) {
      return;
    }
    this.salt = saved.clientId;
    if (saved.check !== this.check()) {
      this.salt = this.clientId;
      return;
    }
    this.sid = saved.token;
    this.info = saved.info;
    this.restored = true;
    this.log.info('Using the login from before the restart.');
  }

  private saved = '';

  private remember(): void {
    const { sid } = this;
    if (!this.store || sid === undefined) {
      return;
    }
    // With the system temperature, the answer changes every time and is not needed after a restart.
    const info = this.login.readSystemTemperature === true ? undefined : this.info;
    const kept = JSON.stringify([sid, info]);
    if (kept === this.saved) {
      return;
    }
    this.saved = kept;
    const { address, username } = this.login;
    this.store.save({ address, username, clientId: this.salt, check: this.check(), origin: address, token: sid, info });
  }

  /** Everything is sent in the body. Only the name of the call is in the address. */
  private async call(api: string, version: string, method: string, extra: Record<string, string>, path = ENTRY): Promise<Reply> {
    const url = new URL(path, this.login.address);
    url.search = new URLSearchParams({ api, version, method }).toString();
    const body = new URLSearchParams({ api, version, method, ...extra }).toString();
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    return reply(await ask(url, { method: 'POST', headers, body, signal: this.stop.signal, rejectUnauthorized: this.login.verifyTls === true }));
  }

  private async get(page: Page): Promise<unknown> {
    const fresh = this.sid === undefined;
    if (fresh) {
      await this.signIn();
    }
    const [api, version, method] = PAGES[page];
    const result = await this.call(api, version, method, { _sid: this.sid ?? '' });
    if (result.success) {
      this.restored = false;
      return result.data;
    }
    // A kept login that DSM turns down for any reason of its own is replaced once.
    if (this.restored && result.code !== undefined && NO_PERMISSION.includes(result.code)) {
      this.restored = false;
      this.sid = undefined;
      return this.get(page);
    }
    if (result.code !== undefined && EXPIRED.includes(result.code)) {
      this.sid = undefined;
      // The second try signs in anew, so an expired login is only repeated once.
      if (fresh) {
        throw new NasError('no-permission', 'The NAS accepted the login, but does not let this account read the values.');
      }
      this.log.debug('The login has expired. Signing in once more.');
      return this.get(page);
    }
    if (result.code !== undefined && NO_PERMISSION.includes(result.code)) {
      throw new NasError('no-permission', 'This account may not read the values of the NAS. It has to be an administrator.');
    }
    throw failed(result.code);
  }

  private async signIn(): Promise<void> {
    const { username, password } = this.login;
    const fields = { account: username, passwd: password, format: 'sid' };
    let result = await this.call('SYNO.API.Auth', '6', 'login', fields);
    // DSM 6 answers with "no such API" here.
    if (!result.success && result.code === 102) {
      result = await this.call('SYNO.API.Auth', '6', 'login', fields, AUTH);
    }
    const sid = text(record(result.data)['sid']);
    if (result.success && sid) {
      this.sid = sid;
      this.info = undefined;
      this.restored = false;
      this.log.info('Signed in to the NAS.');
      return;
    }
    const { code } = result;
    if (code !== undefined && REFUSED.includes(code)) {
      throw new NasError('refused', `The NAS refused the user name or password (code ${String(code)}).`);
    }
    if (code !== undefined && TWO_FACTOR.includes(code)) {
      throw new NasError('two-factor', 'This account uses two-factor authentication. Create an account without it for the plugin.');
    }
    if (code !== undefined && NO_PERMISSION.includes(code)) {
      throw new NasError('no-permission', 'This account may not log in to read the values of the NAS.');
    }
    if (code === undefined || FAILED.includes(code)) {
      throw failed(code);
    }
    // An unknown code is probably a refusal. Trying again every minute could lock the account.
    throw new NasError('refused', `The NAS refused the login with an unknown code (${String(code)}).`);
  }
}
