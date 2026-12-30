import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { record, text } from '../data.js';
import { ask } from '../http.js';
import type { Answer } from '../http.js';
import { NasError } from '../nas.js';
import type { Log, Login, Nas, Status } from '../nas.js';
import { encrypt, readKey } from './crypto.js';
import { LiveConnection } from './live.js';
import { toStatus } from './model.js';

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
  private readonly clientId = `${randomUUID()}-WEB`;
  private origin: string;
  private token: string | undefined;

  /** @param settleMs After the live connection has been opened, UGOS needs a moment to measure. */
  constructor(private readonly login: Login, private readonly log: Log, private readonly settleMs = 3_000) {
    this.origin = login.address;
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
    // One after the other: a small NAS has better things to do.
    for (const page of ['sensors', 'cooling', 'pools', 'drives'] as const) {
      try {
        pages[page] = await this.get(PAGES[page]);
      } catch (error) {
        if (!(error instanceof NasError) || error.kind !== 'failed') {
          throw error;
        }
        notes.push(`The page "${page}" could not be read: ${error.message}`);
      }
    }
    if (notes.length === 4) {
      throw new NasError('no-permission', 'This account may not read the values of the NAS. It has to be an administrator.');
    }
    return { pages, notes };
  }

  /** Some values are only measured while the web interface is open. */
  private async wakeUp(): Promise<void> {
    if (this.token === undefined) {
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
    const answer = await this.send(path);
    const result = envelope(answer);
    if (result?.code === OK) {
      return result.data;
    }
    if (answer.status === 401 || result?.code === EXPIRED) {
      this.token = undefined;
      this.live.close();
      if (fresh) {
        throw new NasError('no-permission', 'The NAS accepted the login, but does not let this account read the values.');
      }
      return this.get(path);
    }
    throw new NasError('failed', result ? `The NAS answered with code ${String(result.code)}.` : `The NAS answered with status ${answer.status}.`);
  }

  private async signIn(): Promise<void> {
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
      this.log.debug('The NAS accepted the login.');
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
