import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** SYNO.DSM.Info getinfo of a DS918+ with DSM 7 (py-synologydsm-api, tests/api_data/dsm_7). */
export const INFO = {
  codepage: 'fre',
  model: 'DS918+',
  ram: 4096,
  serial: '1920PDN001501',
  temperature: 40,
  temperature_warn: false,
  time: 'Sun Mar 29 19:33:41 2020',
  uptime: 155084,
  version: '24922',
  version_string: 'DSM 7.0-41222',
};

const container = { order: 0, str: 'DS1819+', supportPwrBtnDisable: false, type: 'internal' };
const disk = (order: number, temp: number) => ({
  container,
  device: `/dev/sd${String.fromCharCode(96 + order)}`,
  diskType: 'SATA',
  id: `sd${String.fromCharCode(96 + order)}`,
  longName: `Drive ${order}`,
  name: `Drive ${order}`,
  num_id: order,
  order,
  overview_status: 'normal',
  smart_status: 'normal',
  status: 'normal',
  temp,
  used_by: 'reuse_1',
});

/** SYNO.Storage.CGI.Storage load_info of a DS1819+ with DSM 6 (py-synologydsm-api, tests/api_data/dsm_6), cut down to four of the eight drives and the fields that the plugin reads. */
export const STORAGE = {
  disks: [disk(1, 39), disk(2, 40), disk(3, 40), disk(4, 41)],
  storagePools: [{
    container: 'internal',
    desc: 'SHR-2',
    disks: ['sda', 'sdb', 'sdc', 'sdd'],
    id: 'reuse_1',
    pool_child: [{ id: 'volume_1', size: { total: '39978088267776' } }],
    pool_path: 'reuse_1',
    size: { total: '39978100850688', used: '39978100850688' },
    status: 'normal',
  }],
  volumes: [{
    device_type: 'shr_with_2_disk_protect',
    fs_type: 'btrfs',
    id: 'volume_1',
    num_id: 1,
    pool_path: 'reuse_1',
    size: { free_inode: '0', total: '38378964738048', total_device: '39978088267776', total_inode: '0', used: '26724878606336' },
    status: 'normal',
    vol_path: '/volume1',
  }],
};

/** The version of each API that this DSM knows: SYNO.DSM.Info has only version 2 (py-synologydsm-api, tests/api_data/dsm_7). */
const VERSIONS = new Map([['SYNO.API.Auth', '6'], ['SYNO.DSM.Info', '2'], ['SYNO.Storage.CGI.Storage', '1']]);

/** A DSM that answers like the real one: form bodies, JSON with "success", numbered errors. */
export class FakeDsm {
  readonly username = 'homebridge';
  readonly password = 'correct horse battery';
  /** Method and path of every request. */
  readonly requests: string[] = [];
  /** The address of every request, with its query. */
  readonly urls: string[] = [];
  /** The API and method of every request. */
  readonly calls: string[] = [];
  /** The API and version of every request. */
  readonly versions: string[] = [];
  /** Every session ID that has been handed out. */
  readonly issued: string[] = [];
  logins = 0;
  /** DSM 6: the login is only known at /webapi/auth.cgi. */
  dsm6 = false;
  /** Login answers with this error code. */
  loginError: number | undefined;
  twoFactor = false;
  forbidden = false;
  /** No session is accepted, even a new one. */
  rejectSessions = false;
  /** The storage page answers with an error. */
  breakStorage = false;
  /** Not a NAS: the answer is a web page. */
  webPage = false;
  /** A JSON object with "success", but nothing that makes sense. */
  nonsense = false;
  private readonly sessions = new Set<string>();
  private readonly server: Server;

  private constructor() {
    this.server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
        this.requests.push(`${request.method ?? ''} ${new URL(request.url ?? '/', this.address).pathname}`);
        this.urls.push(request.url ?? '');
        this.calls.push(`${form.get('api') ?? ''}.${form.get('method') ?? ''}`);
        this.versions.push(`${form.get('api') ?? ''}@${form.get('version') ?? ''}`);
        response.setHeader('content-type', this.webPage ? 'text/html' : 'application/json');
        response.end(this.answer(form, new URL(request.url ?? '/', this.address).pathname));
      });
    });
  }

  static async start(): Promise<FakeDsm> {
    const fake = new FakeDsm();
    await new Promise<void>(resolve => fake.server.listen(0, '127.0.0.1', resolve));
    return fake;
  }

  get address(): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  /** The sessions end, as if the NAS had been restarted. */
  expire(): void {
    this.sessions.clear();
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>(resolve => this.server.close(() => resolve()));
  }

  private answer(form: URLSearchParams, path: string): string {
    if (this.webPage) {
      return '<html>Not a NAS</html>';
    }
    const fail = (code: number): string => JSON.stringify({ error: { code }, success: false });
    const api = form.get('api') ?? '';
    if (api === 'SYNO.API.Auth') {
      if (this.dsm6 && path !== '/webapi/auth.cgi') {
        return fail(102);
      }
      this.logins++;
      if (form.get('version') !== VERSIONS.get(api)) {
        return fail(104);
      }
      if (this.loginError !== undefined) {
        return fail(this.loginError);
      }
      if (this.twoFactor) {
        return fail(403);
      }
      if (form.get('account') !== this.username || form.get('passwd') !== this.password) {
        return fail(400);
      }
      const sid = randomUUID();
      this.sessions.add(sid);
      this.issued.push(sid);
      return JSON.stringify({ data: { is_portal_port: false, sid }, success: true });
    }
    const sid = form.get('_sid');
    if (this.rejectSessions || sid === null || !this.sessions.has(sid)) {
      return fail(119);
    }
    if (this.forbidden) {
      return fail(105);
    }
    const version = VERSIONS.get(api);
    if (version === undefined) {
      return fail(103);
    }
    if (form.get('version') !== version) {
      return fail(104);
    }
    if (this.nonsense) {
      return JSON.stringify({ data: 'x', success: true });
    }
    if (api === 'SYNO.DSM.Info' && form.get('method') === 'getinfo') {
      return JSON.stringify({ data: INFO, success: true });
    }
    if (api === 'SYNO.Storage.CGI.Storage' && form.get('method') === 'load_info' && !this.breakStorage) {
      return JSON.stringify({ data: STORAGE, success: true });
    }
    return fail(103);
  }
}
