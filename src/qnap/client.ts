import { ask } from '../http.js';
import type { Answer } from '../http.js';
import { NasError } from '../nas.js';
import type { Log, Login, Nas, Status } from '../nas.js';
import { toStatus } from './model.js';
import type { Pages } from './model.js';
import { find, parseXml, value } from './xml.js';
import type { XmlNode } from './xml.js';

const LOGIN = '/cgi-bin/authLogin.cgi';
/** The pages that the web interface of QTS reads. Nothing here starts a test. */
const PAGES = {
  system: '/cgi-bin/management/manaRequest.cgi?subfunc=sysinfo&hd=no&multicpu=1',
  disks: '/cgi-bin/disk/qsmart.cgi?func=all_hd_data',
  volumes: '/cgi-bin/management/chartReq.cgi?chart_func=disk_usage&disk_select=all&include=all',
} as const;
type Page = keyof typeof PAGES;

const notQnap = (): NasError => new NasError('other-device', 'At this address, there is no QNAP NAS with QTS.');

/** Every answer of QTS is XML with the root element QDocRoot. */
function qdoc(answer: Answer): XmlNode {
  let root: XmlNode | undefined;
  try {
    root = find(parseXml(answer.body), 'QDocRoot');
  } catch {
    root = undefined;
  }
  if (!root) {
    throw notQnap();
  }
  return root;
}

export class QnapNas implements Nas {
  private readonly stop = new AbortController();
  private sid: string | undefined;

  constructor(private readonly login: Login, private readonly log: Log) {}

  async read(): Promise<Status> {
    const { pages, notes } = await this.pages();
    return toStatus(pages, this.login.language, notes);
  }

  async raw(): Promise<Record<string, unknown>> {
    const { texts, notes } = await this.pages();
    return { ...texts, notes };
  }

  close(): void {
    this.stop.abort();
  }

  private async pages(): Promise<{ pages: Pages; texts: Partial<Record<Page, string>>; notes: string[] }> {
    const pages: Pages = {};
    const texts: Partial<Record<Page, string>> = {};
    const notes: string[] = [];
    // Without this page, it is not a QNAP NAS that we may read.
    const system = await this.get('system');
    pages.system = system.root;
    texts.system = system.body;
    for (const page of ['disks', 'volumes'] as const) {
      try {
        const got = await this.get(page);
        pages[page] = got.root;
        texts[page] = got.body;
      } catch (error) {
        if (!(error instanceof NasError) || (error.kind !== 'failed' && error.kind !== 'other-device')) {
          throw error;
        }
        notes.push(`The page "${page}" could not be read: ${error.message}`);
      }
    }
    return { pages, texts, notes };
  }

  private async get(page: Page): Promise<{ root: XmlNode; body: string }> {
    const fresh = this.sid === undefined;
    if (fresh) {
      await this.signIn();
    }
    const url = new URL(PAGES[page], this.login.address);
    url.searchParams.set('sid', this.sid ?? '');
    const answer = await ask(url, { headers: { Accept: 'text/xml' }, signal: this.stop.signal });
    const root = qdoc(answer);
    if (value(root, 'authPassed') === '0') {
      this.sid = undefined;
      if (fresh) {
        throw new NasError('no-permission', 'The NAS accepted the login, but does not let this account read the values.');
      }
      this.log.debug('The login has expired. Signing in once more.');
      return this.get(page);
    }
    if (answer.status !== 200) {
      throw new NasError('failed', `QNAP answered with status ${answer.status}.`);
    }
    return { root, body: answer.body };
  }

  /** The password is sent in the body, as QTS wants it: in base64, which is no protection. */
  private async signIn(): Promise<void> {
    const { username, password } = this.login;
    const body = new URLSearchParams({ user: username, pwd: Buffer.from(password, 'utf8').toString('base64') }).toString();
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'text/xml' };
    const root = qdoc(await ask(new URL(LOGIN, this.login.address), { method: 'POST', headers, body, signal: this.stop.signal }));
    if (value(root, 'need_2sv') === '1') {
      throw new NasError('two-factor', 'This account uses two-factor authentication. Create an account without it for the plugin.');
    }
    const sid = value(root, 'authSid');
    if (value(root, 'authPassed') === '1' && sid) {
      this.sid = sid;
      this.log.debug('The NAS accepted the login.');
      return;
    }
    if (value(root, 'authPassed') === '0') {
      throw new NasError('refused', 'The NAS refused the user name or password.');
    }
    throw new NasError('failed', 'The login to the NAS did not work.');
  }
}
