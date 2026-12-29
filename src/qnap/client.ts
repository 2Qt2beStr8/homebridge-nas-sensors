import { ask } from '../http.js';
import { record, text } from '../data.js';
import { NasError } from '../nas.js';
import type { Log, Login, Nas, Status } from '../nas.js';
import { parseXml } from './xml.js';
import { toStatus } from './model.js';

type Page = 'system' | 'disks' | 'volumes';
const paths: Record<Page, string> = { system: '/cgi-bin/sys/sysinfo.cgi', disks: '/cgi-bin/hd_get_info.cgi', volumes: '/cgi-bin/volume_get_info.cgi' };
export class QnapNas implements Nas {
  private readonly stop = new AbortController();
  private sid: string | undefined;
  private origin: string;
  private expiredRetry = false;
  constructor(private readonly login: Login, private readonly log: Log) { this.origin = login.address; }
  close(): void { this.stop.abort(); this.sid = undefined; }
  async read(): Promise<Status> { const { pages, notes } = await this.pages(); return toStatus(pages, this.login.language, notes); }
  async raw(): Promise<Record<string, unknown>> { const { pages, notes } = await this.pages(); return { ...pages, notes }; }
  private async call(path: string, body?: unknown): Promise<{ status: number; body: string }> {
    const url = new URL(path, this.origin);
    if (this.sid) url.searchParams.set('sid', this.sid);
    const answer = await ask(url, { method: body === undefined ? 'GET' : 'POST', body, signal: this.stop.signal });
    return { status: answer.status, body: answer.body };
  }
  private async signIn(): Promise<void> {
    const answer = await this.call('/cgi-bin/authLogin.cgi', { user: this.login.username, password: this.login.password });
    let parsed: Record<string, unknown>;
    try { parsed = record(JSON.parse(answer.body)); } catch { throw new NasError('other-device', 'The address does not appear to be a QNAP NAS.'); }
    const sid = text(parsed['authSid'] ?? record(parsed['data'])['authSid'] ?? parsed['sid']);
    if (answer.status >= 200 && answer.status < 300 && sid) { this.sid = sid; this.expiredRetry = false; this.log.debug('QNAP login accepted.'); return; }
    const code = String(parsed['error'] ?? parsed['code'] ?? '');
    if (/otp|2fa|mfa/i.test(code)) throw new NasError('two-factor', 'QNAP requires an additional authentication step.');
    if (/permission|denied/i.test(code)) throw new NasError('no-permission', 'This account may not read NAS status.');
    if (/auth|login|password|user/i.test(code)) throw new NasError('refused', 'QNAP refused the user name or password.');
    throw new NasError('failed', 'QNAP login failed.');
  }
  private async get(page: Page): Promise<unknown> {
    if (!this.sid) await this.signIn();
    const answer = await this.call(paths[page]);
    if (answer.status === 401 || /session.{0,20}(expired|invalid)|invalid.{0,20}sid/i.test(answer.body)) {
      if (this.expiredRetry) throw new NasError('no-permission', 'QNAP session expired after re-authentication.');
      this.expiredRetry = true; this.sid = undefined; await this.signIn(); return this.get(page);
    }
    const trimmed = answer.body.trim();
    if (trimmed.startsWith('<')) return parseXml(trimmed);
    try { return JSON.parse(trimmed) as unknown; } catch { throw new NasError('other-device', 'The address does not appear to be a QNAP NAS.'); }
  }
  private async pages(): Promise<{ pages: Partial<Record<Page, unknown>>; notes: string[] }> {
    const pages: Partial<Record<Page, unknown>> = {}; const notes: string[] = [];
    pages.system = await this.get('system');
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
