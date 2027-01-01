import { randomUUID, scryptSync } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { record, text } from '../data.js';
import { ask } from '../http.js';
import type { Answer } from '../http.js';
import { NasError } from '../nas.js';
import type { Log, Login, Nas, Status } from '../nas.js';
import type { SessionStore } from '../session.js';
import { encrypt, readKey } from './crypto.js';
import { LiveConnection } from './live.js';
import { allAwake, toStatus } from './model.js';

const CHECK = '/ugreen/v1/verify/check';
const LOGIN = '/ugreen/v1/verify/login';
const LIVE = '/ugreen/v1/desktop/ws';

/** UGOS has no official interface for other programs. These are the pages that its own web interface reads. */
const PAGES = {
  machine: '/ugreen/v1/sysinfo/machine/common',
  sensors: '/ugreen/v1/taskmgr/stat/get_all',
  cooling: '/ugreen/v1/desktop/components/data?id=desktop.component.TemperatureMonitoring',
  pools: '/ugreen/v1/storage/pool/list',
  // Never read the SMART pages here: they wake up sleeping drives.
  drives: '/ugreen/v2/storage/disk/list',
} as const;
export type Page = keyof typeof PAGES;
/** The content of every page. A page that could not be read is missing. */
export type Pages = Partial<Record<Page, unknown>>;

/**
 * Reading the storage pools wakes sleeping drives (measured on a DXP2800). They are read at the start
 * and then only this often, and only while all hard drives are awake anyway.
 */
export const STORAGE_MS = 6 * 60 * 60 * 1000;

const OK = 200;
/** UGOS answers with this number when the login has expired. */
const EXPIRED = 1024;
const LOCALES = { en: 'en-US', de: 'de-DE' } as const;

interface Envelope {
  code: unknown;
  data: unknown;
}

/** Every answer of UGOS is a JSON object with a code. Undefined if it is something else. */
function envelope(answer: Answer): Envelope | undefined {
  try {
    const { code, data } = record(JSON.parse(answer.body));
    return code === undefined ? undefined : { code, data };
  } catch {
    return undefined;
  }
}

const notUgreen = (): NasError => new NasError('other-device', 'At this address, there is no UGREEN NAS with UGOS Pro.');

/** A NAS may move the web interface to another port, but HTTPS must never be downgraded to HTTP. */
export function isAllowedRedirect(current: URL, target: URL): boolean {
  return (target.protocol === 'http:' || target.protocol === 'https:')
    && target.hostname === current.hostname
    && target.origin !== current.origin
    && (current.protocol !== 'https:' || target.protocol === 'https:');
}

export class UgreenNas implements Nas {
  private readonly stop = new AbortController();
  private readonly live = new LiveConnection();
  /** UGOS ties a login to this ID. */
  private clientId = `${randomUUID()}-WEB`;
  private origin: string;
  private token: string | undefined;
  /** Share one authentication attempt between concurrent reads. */
  private signingIn: Promise<void> | undefined;
  private logins = 0;
  /** True until UGOS has accepted the login that was saved before the restart. */
  private restored = false;
  /** The last answer about the storage pools, why it is missing, and when it was asked for. */
  private pools: unknown;
  private poolsNote: string | undefined;
  private poolsAsked: number | undefined;

  /** @param settleMs After the live connection has been opened, UGOS needs a moment to measure. */
  constructor(private readonly login: Login, private readonly log: Log, private readonly settleMs = 3_000, private readonly now = Date.now,
    private readonly store?: SessionStore) {
    this.origin = login.address;
    this.restore();
  }

  /** A login wakes sleeping drives. The one from before the restart is used as long as UGOS accepts it. */
  private restore(): void {
    const saved = this.store?.load();
    if (!saved || saved.address !== this.login.address || saved.username !== this.login.username || saved.check !== this.check(saved.clientId) || !URL.canParse(saved.origin) || !URL.canParse(this.login.address)) {
      return;
    }
    const typed = new URL(this.login.address);
    const origin = new URL(saved.origin);
    if (origin.origin !== typed.origin && !isAllowedRedirect(typed, origin)) {
      return;
    }
    this.origin = saved.origin;
    this.clientId = saved.clientId;
    this.token = saved.token;
    this.pools = saved.pools;
    this.logins = 1;
    this.restored = true;
    this.log.info('Using the login from before the restart.');
  }

  /** Changes with the password, so that a corrected or wrong password is used at once. */
  private check(clientId: string): string {
    return scryptSync(this.login.password, clientId, 32).toString('base64');
  }

  private remember(): void {
    if (this.token !== undefined) {
      const { address, username } = this.login;
      this.store?.save({ address, username, clientId: this.clientId, check: this.check(this.clientId), origin: this.origin, token: this.token, pools: this.pools });
    }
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
    this.live.close();
  }

  private async pages(): Promise<{ pages: Pages; notes: string[] }> {
    // This page is needed. Without it, the login does not work.
    const pages: Pages = { machine: await this.get(PAGES.machine) };
    await this.wakeUp();
    const notes: string[] = [];
    let asked = 0;
    let failed = 0;
    // One after the other: a small NAS has better things to do. The pools come last, after it is known which drives sleep.
    for (const page of ['sensors', 'cooling', 'drives', 'pools'] as const) {
      if (page === 'drives' && this.login.readDrives === false) {
        continue;
      }
      if (page === 'pools' && (this.login.readPools === false || !this.poolsDue(pages.drives))) {
        if (this.pools !== undefined) {
          pages.pools = this.pools;
        }
        if (this.poolsNote !== undefined) {
          notes.push(this.poolsNote);
        }
        continue;
      }
      asked += 1;
      if (page === 'pools') {
        this.poolsAsked = this.now();
      }
      try {
        pages[page] = await this.get(PAGES[page]);
        if (page === 'pools') {
          this.pools = pages.pools;
          this.poolsNote = undefined;
          this.remember();
        }
      } catch (error) {
        if (!(error instanceof NasError) || error.kind !== 'failed') {
          throw error;
        }
        failed += 1;
        const note = `The page "${page}" could not be read: ${error.message}`;
        notes.push(note);
        if (page === 'pools') {
          this.poolsNote = note;
          if (this.pools !== undefined) {
            pages.pools = this.pools;
          }
        }
      }
    }
    if (failed === asked) {
      throw new NasError('no-permission', 'This account may not read the values of the NAS. It has to be an administrator.');
    }
    return { pages, notes };
  }

  private poolsDue(drives: unknown): boolean {
    return allAwake(drives) && (this.poolsAsked === undefined || this.now() - this.poolsAsked >= STORAGE_MS);
  }

  /** Some values are only measured while the web interface is open. */
  private async wakeUp(): Promise<void> {
    if (this.token === undefined || this.login.desktopConnection === false) {
      return;
    }
    const url = new URL(LIVE, this.origin);
    url.search = new URLSearchParams({ client_id: this.clientId, lang: LOCALES[this.login.language], token: this.token }).toString();
    if (await this.live.open(url, this.stop.signal, this.login.verifyTls === true)) {
      this.log.debug('The live connection is open.');
      await wait(this.settleMs, undefined, { signal: this.stop.signal }).catch(() => undefined);
    }
  }

  private send(path: string, body?: unknown): Promise<Answer> {
    const url = new URL(path, this.origin);
    const headers = { 'Client-Id': this.clientId, 'X-Specify-Language': LOCALES[this.login.language] };
    if (this.token !== undefined) {
      url.searchParams.set('token', this.token);
    }
    return ask(url, { method: body === undefined ? 'GET' : 'POST', headers, body, signal: this.stop.signal, rejectUnauthorized: this.login.verifyTls === true });
  }

  private async get(path: string): Promise<unknown> {
    const fresh = this.token === undefined;
    if (fresh) {
      await this.signIn();
    }
    // Remember which token was used. Another concurrent read may already have renewed it.
    const usedToken = this.token;
    const answer = await this.send(path);
    const result = envelope(answer);
    if (result?.code === OK) {
      this.restored = false;
      return result.data;
    }
    // UGOS may answer an old login with any code. Then the plugin signs in once.
    if (this.restored && this.token === usedToken) {
      this.restored = false;
      this.token = undefined;
      this.live.close();
      return this.get(path);
    }
    if (answer.status === 401 || result?.code === EXPIRED) {
      if (this.token === usedToken) {
        this.token = undefined;
        this.live.close();
      }
      if (fresh && this.token === undefined) {
        throw new NasError('no-permission', 'The NAS accepted the login, but does not let this account read the values.');
      }
      return this.get(path);
    }
    throw new NasError('failed', result ? `The NAS answered with code ${String(result.code)}.` : `The NAS answered with status ${answer.status}.`);
  }

  private signIn(): Promise<void> {
    if (!this.signingIn) {
      this.signingIn = this.performSignIn().finally(() => {
        this.signingIn = undefined;
      });
    }
    return this.signingIn;
  }

  private async performSignIn(): Promise<void> {
    const { username, password } = this.login;
    const check = await this.askForKey(username);
    const sent = check.headers['x-rsa-token'];
    if (typeof sent !== 'string' || sent === '') {
      const result = envelope(check);
      throw result && result.code !== OK ? new NasError('refused', `The NAS refused the login (code ${String(result.code)}).`) : notUgreen();
    }
    let encrypted: string;
    try {
      encrypted = encrypt(password, readKey(sent));
    } catch {
      throw new NasError('failed', 'The key for the login could not be used.');
    }
    // "otp" only says that the plugin understands the answer of an account with a second factor.
    const answer = await this.send(LOGIN, { username, password: encrypted, keepalive: true, otp: true, is_simple: true });
    const result = envelope(answer);
    if (!result) {
      throw notUgreen();
    }
    const data = record(result.data);
    const token = text(data['token']);
    if (result.code === OK && token) {
      this.token = token;
      this.restored = false;
      this.logins += 1;
      this.remember();
      // Worth a line in the log: a login wakes sleeping drives (measured on a DXP2800).
      this.log.info(this.logins === 1 ? 'Signed in to the NAS.' : 'Signed in to the NAS again.');
      return;
    }
    if (result.code === OK && data['enable_otp']) {
      throw new NasError('two-factor', 'This account uses two-factor authentication. Create an account without it for the plugin.');
    }
    throw new NasError('refused', `The NAS refused the user name or password (code ${String(result.code)}).`);
  }

  /** If the NAS only allows HTTPS, it says where to go. The plugin stays on the same NAS. */
  private async askForKey(username: string): Promise<Answer> {
    const answer = await this.send(CHECK, { username });
    if (answer.status < 300 || answer.status > 399 || !answer.headers.location) {
      return answer;
    }
    const target = URL.canParse(answer.headers.location, this.origin) ? new URL(answer.headers.location, this.origin) : undefined;
    const current = new URL(this.origin);
    if (!target || !isAllowedRedirect(current, target)) {
      throw notUgreen();
    }
    this.log.debug(`The NAS uses another address: ${target.origin}.`);
    this.origin = target.origin;
    return this.send(CHECK, { username });
  }
}
