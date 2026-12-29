import { ask } from '../http.js';
import type { Answer } from '../http.js';
import { record, text } from '../data.js';
import { NasError } from '../nas.js';
import type { Log, Login, Nas, Status } from '../nas.js';
import { toStatus } from './model.js';

const API = '/webapi/entry.cgi';
const APIS = {
  info: ['SYNO.Core.System', '1', 'get'],
  disks: ['SYNO.Storage.CGI.Storage', '1', 'load_info'],
  volumes: ['SYNO.Storage.CGI.Storage', '1', 'get'],
} as const;
type Page = keyof typeof APIS;
export class SynologyNas implements Nas {
  private readonly stop = new AbortController();
  private sid: string | undefined;
  private origin: string;
  private retried = false;
  private cached: Partial<Record<Page, unknown>> = {};
  constructor(private readonly login: Login, private readonly log: Log) { this.origin = login.address; }
  close(): void { this.stop.abort(); this.sid = undefined; }
  async read(): Promise<Status> { const { pages, notes } = await this.pages(); return toStatus(pages, this.login.language, notes); }
  async raw(): Promise<Record<string, unknown>> { const { pages, notes } = await this.pages(); return { ...pages, notes }; }
  private async request(params: URLSearchParams, method: 'GET' | 'POST' = 'GET'): Promise<Answer> {
    const url = new URL(API, this.origin); url.search = params.toString();
    return ask(url, { method, signal: this.stop.signal, headers: { Accept: 'application/json' } });
  }
  private async signIn(): Promise<void> {
    const p = new URLSearchParams({ api: 'SYNO.API.Auth', version: '6', method: 'login', account: this.login.username, passwd: this.login.password, session: 'NAS Sensors', format: 'sid' });
    const answer = await this.request(p);
    let parsed: Record<string, unknown>;
    try { parsed = record(JSON.parse(answer.body)); } catch { throw new NasError('other-device', 'The address does not appear to be a Synology NAS.'); }
    const data = record(parsed['data']);
    const sid = text(data['sid']);
    if (parsed['success'] === true && sid) { this.sid = sid; this.log.debug('Synology login accepted.'); return; }
    const code = number(record(parsed['error'])['code']);
    if (code === 400 || code === 401) throw new NasError('refused', 'Synology refused the user name or password.');
    if (code === 403 || code === 408) throw new NasError('two-factor', 'Synology requires an additional authentication step.');
    if (code === 105) throw new NasError('no-permission', 'This account may not read NAS status.');
    throw new NasError('failed', 'Synology login failed.');
  }
  private async get(page: Page): Promise<unknown> {
    if (!this.sid) await this.signIn();
    const [api, version, method] = APIS[page];
    const p = new URLSearchParams({ api, version, method, _sid: this.sid ?? '' });
    const answer = await this.request(p);
    let parsed: Record<string, unknown>;
    try { parsed = record(JSON.parse(answer.body)); } catch { throw new NasError('other-device', 'The address does not appear to be a Synology NAS.'); }
    if (parsed['success'] === true) return parsed['data'];
    const code = number(record(parsed['error'])['code']);
    if ([105, 106, 107].includes(code ?? -1) && !this.retried) {
      this.retried = true; this.sid = undefined; await this.signIn(); return this.get(page);
    }
    if ([105, 106, 107].includes(code ?? -1)) throw new NasError('no-permission', 'Synology does not allow this account to read status.');
    throw new NasError('failed', `Synology API request failed (code ${code ?? 'unknown'}).`);
  }
  private async pages(): Promise<{ pages: Partial<Record<Page, unknown>>; notes: string[] }> {
    this.retried = false;
    const pages: Partial<Record<Page, unknown>> = {}; const notes: string[] = [];
    // Core system information identifies the device and authenticates the session.
    pages.info = await this.get('info');
    for (const page of ['disks', 'volumes'] as const) {
      try { pages[page] = await this.get(page); }
      catch (error) {
        if (error instanceof NasError && error.kind === 'failed') notes.push(`The page "${page}" could not be read: ${error.message}`);
        else throw error;
      }
    }
    return { pages, notes };
  }
}
