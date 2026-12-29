import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export class FakeQts {
  readonly username = 'homebridge';
  readonly password = 'correct horse';
  readonly requests: string[] = [];
  logins = 0;
  forbidden = false;
  expired = false;
  private readonly sessions = new Set<string>();
  private readonly server: Server;
  private constructor() {
    this.server = createServer((req, res) => {
      let body = ''; req.on('data', chunk => { body += String(chunk); });
      req.on('end', () => {
        const url = new URL(req.url ?? '/', this.address); this.requests.push(`${req.method} ${url.pathname}`);
        const json = (value: unknown): void => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
        if (url.pathname === '/cgi-bin/authLogin.cgi') {
          this.logins++;
          const data = JSON.parse(body) as Record<string, unknown>;
          if (data['user'] !== this.username || data['password'] !== this.password) { json({ error: 'authentication failed' }); return; }
          const sid = `qts-${this.logins}`; this.sessions.add(sid); json({ authSid: sid }); return;
        }
        const sid = url.searchParams.get('sid');
        if (this.expired || !sid || !this.sessions.has(sid)) { this.expired = false; res.writeHead(401); res.end('session expired'); return; }
        if (this.forbidden) { json({ error: 'permission denied' }); return; }
        if (url.pathname === '/cgi-bin/sys/sysinfo.cgi') json({ model: 'TS-464', version: '5.2.0', serial: 'Q123' });
        else if (url.pathname === '/cgi-bin/hd_get_info.cgi') json([{ port: '1', model: 'Disk A', temperature: 33, status: 'Ready' }]);
        else if (url.pathname === '/cgi-bin/volume_get_info.cgi') json([{ name: 'DataVol1', total: 1000, used: 400, status: 'Ready' }]);
        else json({ error: 'not found' });
      });
    });
  }
  static async start(): Promise<FakeQts> { const fake = new FakeQts(); await new Promise<void>(resolve => fake.server.listen(0, '127.0.0.1', resolve)); return fake; }
  get address(): string { return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`; }
  async stop(): Promise<void> { this.server.closeAllConnections(); await new Promise<void>(resolve => this.server.close(() => resolve())); }
}
