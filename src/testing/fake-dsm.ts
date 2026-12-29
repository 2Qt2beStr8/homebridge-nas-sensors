import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export class FakeDsm {
  readonly username = 'homebridge';
  readonly password = 'correct horse';
  readonly requests: string[] = [];
  logins = 0;
  expire = false;
  forbidden = false;
  private readonly server: Server;
  private readonly sessions = new Set<string>();
  private constructor() {
    this.server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', this.address);
      this.requests.push(`${req.method} ${url.pathname}`);
      const json = (body: unknown): void => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (url.searchParams.get('api') === 'SYNO.API.Auth' && url.searchParams.get('method') === 'login') {
        this.logins++;
        if (url.searchParams.get('account') !== this.username || url.searchParams.get('passwd') !== this.password) { json({ success: false, error: { code: 400 } }); return; }
        const sid = `sid-${this.logins}`; this.sessions.add(sid); json({ success: true, data: { sid } }); return;
      }
      const sid = url.searchParams.get('_sid');
      if (this.expire || !sid || !this.sessions.has(sid)) { this.expire = false; json({ success: false, error: { code: 105 } }); return; }
      if (this.forbidden) { json({ success: false, error: { code: 106 } }); return; }
      switch (url.searchParams.get('api')) {
        case 'SYNO.Core.System': json({ success: true, data: { model: 'DS923+', version: '7.2.1', serial: 'ABC123' } }); break;
        case 'SYNO.Storage.CGI.Storage':
          json({ success: true, data: url.searchParams.get('method') === 'load_info' ? { disks: [{ id: '1', name: 'Drive 1', status: 'normal', temp: 32 }] } : { volumes: [{ name: 'volume_1', size: 1000, used_size: 250, status: 'normal' }] } }); break;
        default: json({ success: false, error: { code: 103 } });
      }
    });
  }
  static async start(): Promise<FakeDsm> {
    const fake = new FakeDsm(); await new Promise<void>(resolve => fake.server.listen(0, '127.0.0.1', resolve)); return fake;
  }
  get address(): string { return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`; }
  async stop(): Promise<void> { this.server.closeAllConnections(); await new Promise<void>(resolve => this.server.close(() => resolve())); }
}
