import { ask } from '../http.js';
import type { Answer } from '../http.js';
import { NasError } from '../nas.js';
import type { Log, Login, Nas, Status } from '../nas.js';
import { toStatus } from './model.js';
import type { Pages } from './model.js';
import { find, parseXml, toObject, value } from './xml.js';
import type { XmlNode } from './xml.js';

const LOGIN = '/cgi-bin/authLogin.cgi';
/** The pages that the web interface of QTS reads. Nothing here starts a test. */
const PAGES = {
  system: '/cgi-bin/management/manaRequest.cgi?subfunc=sysinfo&hd=no&multicpu=1',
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
  private refreshUsed = false;

  constructor(private readonly login: Login, private readonly log: Log) {}

  async read(): Promise<Status> {
    const { pages, notes } = await this.pages();
    return toStatus(pages, this.login.language, notes);
  }

  /** The pages as objects: the name of an element is the key and its text the value. */
  async raw(): Promise<Record<string, unknown>> {
    const { pages, notes } = await this.pages();
    const answers: Record<string, unknown> = {};
    for (const [page, root] of Object.entries(pages)) {
      if (root) {
        answers[page] = toObject(root);
      }
    }
    return { ...answers, notes };
  }

  close(): void {
    this.stop.abort();
  }

  private async pages(): Promise<{ pages: Pages; notes: string[] }> {
    this.refreshUsed = false;
    // Without this page, it is not a QNAP NAS that we may read.
    const pages: Pages = { system: await this.get('system') };
    const notes: string[] = ['Drive SMART data is not queried because the QTS SMART endpoint may wake sleeping disks.'];
    for (const page of ['volumes'] as const) {
      try {
        pages[page] = await this.get(page);
      } catch (error) {
        if (!(error instanceof NasError) || !['failed', 'other-device', 'no-permission'].includes(error.kind)) {
          throw error;
        }
        notes.push(`The page "${page}" could not be read: ${error.message}`);
      }
    }
    return { pages, notes };
  }

  private async get(page: Page): Promise<XmlNode> {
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
      if (fresh || this.refreshUsed) {
        throw new NasError('no-permission', 'The NAS accepted the login, but does not let this account read the values.');
      }
      this.refreshUsed = true;
      this.log.debug('The login has expired. Signing in once more.');
      return this.get(page);
    }
    if (answer.status !== 200) {
      throw new NasError('failed', `QNAP answered with status ${answer.status}.`);
    }
    return root;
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
    const passed = value(root, 'authPassed');
    const sid = value(root, 'authSid');
    if (passed === '1' && sid) {
      this.sid = sid;
      this.log.debug('The NAS accepted the login.');
      return;
    }
    // Without both, the NAS has said no. Trying again every minute could lock the account.
    if (passed === '0' || (passed === undefined && sid === undefined)) {
      throw new NasError('refused', 'The NAS refused the user name or password.');
    }
    throw new NasError('failed', 'The login to the NAS did not work.');
  }
}
