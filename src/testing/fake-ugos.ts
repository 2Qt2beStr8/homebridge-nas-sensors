import { constants, createHash, generateKeyPairSync, privateDecrypt, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';

/** An anonymized snapshot of a DXP2800 with two hard drives, two M.2 drives and two volumes. */
function pages() {
  return {
    '/ugreen/v1/sysinfo/machine/common': {
      common: { nas_name: 'Test-NAS', nas_owner: 'test@example.invalid', model: 'DXP2800', serial: 'TEST000000', mac: ['02:00:00:00:00:01'], system_version: '1.22.1.0022', run_time: 200_635 },
      hardware: { cpu: [{ model: 'Intel(R) N100', temperature: 58 }], net: [{ model: 'eth0', ip: '192.0.2.20', mac: '02:00:00:00:00:01' }], ups: null as unknown, usb: null },
    },
    '/ugreen/v1/taskmgr/stat/get_all': {
      overview: { cpu: [{ used_percent: 4.2, temp: 58 }], mem: [{ used_percent: 31 }], cpu_fan: null as unknown, device_fan: [{ speed: 865, status: 1 }] as unknown },
    },
    '/ugreen/v1/desktop/components/data?id=desktop.component.TemperatureMonitoring': {
      cpu_status: 0, cpu_temperature: 58, disk_list: [], fan_speed: 865, fan_status: 0, message: 'The temperature is normal, and the heat dissipation is good.', status: 0, type: 6,
    },
    '/ugreen/v1/storage/pool/list': {
      result: [
        { name: 'pool1', label: 'Storage Pool 1', level: 'raid1', status: 0, volumes: [{ name: 'volume1', label: 'Volume 1', status: 0, total: 1_000_000_000_000, used: 420_000_000_000, filesystem: 'btrfs' }] },
        { name: 'pool2', label: 'Storage Pool 2', level: 'basic', status: 0, volumes: [{ name: 'volume2', label: 'Volume 2', status: 0, total: 1_000_000_000_000, used: 270_000_000_000, filesystem: 'ext4' }] },
      ],
    },
    '/ugreen/v2/storage/disk/list': {
      result: [
        { name: 'Hard drive 1', dev_name: 'sda', label: 'Hard drive 1', slot: 1, type: 0, interface_type: 'SATA', model: 'Test SATA drive', serial: 'TEST-HDD-1', status: 1, temperature: 49 },
        { name: 'Hard drive 2', dev_name: 'sdb', label: 'Hard drive 2', slot: 2, type: 0, interface_type: 'SATA', model: 'Test SATA drive', serial: 'TEST-HDD-2', status: 1, temperature: 47 },
        { name: 'M.2 drive 1', dev_name: 'nvme0n1', label: 'M.2 drive 1', slot: 1, type: 2, interface_type: 'NVMe', model: 'Test NVMe drive', serial: 'TEST-NVME-1', status: 1, temperature: 39 },
        { name: 'M.2 drive 2', dev_name: 'nvme1n1', label: 'M.2 drive 2', slot: 2, type: 2, interface_type: 'NVMe', model: 'Test NVMe drive', serial: 'TEST-NVME-2', status: 1, temperature: 39 },
      ],
    },
  };
}

/** Stands in for a UGREEN NAS: login with an encrypted password, the pages of its web interface and the live connection. */
export class FakeUgos {
  readonly username = 'homebridge';
  readonly password = 'correct horse – ßäö';
  readonly pages = pages();
  /** All requests, without the token. */
  readonly requests: string[] = [];
  readonly messages: string[] = [];
  readonly controls: number[] = [];
  logins = 0;
  liveConnections = 0;
  twoFactor = false;
  /** Like an account without administrator rights. */
  forbidden = false;
  /** Sends every request to this address. */
  redirect: string | undefined;
  private readonly keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  private readonly tokens = new Set<string>();
  private readonly sockets = new Set<Duplex>();
  private readonly server: Server;

  private constructor() {
    this.server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      request.on('end', () => this.answer(request, response, body));
    });
    this.server.on('upgrade', (request: IncomingMessage, socket: Duplex) => this.upgrade(request, socket));
  }

  static async start(port = 0): Promise<FakeUgos> {
    const fake = new FakeUgos();
    await new Promise<void>(resolve => fake.server.listen(port, '127.0.0.1', resolve));
    return fake;
  }

  get address(): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async stop(): Promise<void> {
    this.sockets.forEach(socket => socket.destroy());
    this.server.closeAllConnections();
    await new Promise(resolve => this.server.close(resolve));
  }

  /** All logins are forgotten, as after a restart of the NAS. */
  expire(): void {
    this.tokens.clear();
  }

  /** Sends a frame over the live connection. */
  send(opcode: number, content = Buffer.alloc(0)): void {
    const length = content.length < 126 ? [content.length] : [126, content.length >> 8, content.length & 0xff];
    this.sockets.forEach(socket => socket.write(Buffer.concat([Buffer.from([0x80 | opcode, ...length]), content])));
  }

  private answer(request: IncomingMessage, response: ServerResponse, body: string): void {
    const url = new URL(request.url ?? '/', this.address);
    const token = url.searchParams.get('token');
    url.searchParams.delete('token');
    const path = decodeURIComponent(`${url.pathname}${url.search}`);
    this.requests.push(`${request.method} ${path}`);
    const reply = (code: number, data: unknown = {}, headers: Record<string, string> = {}): void => {
      response.writeHead(200, { 'Content-Type': 'application/json', ...headers });
      response.end(JSON.stringify({ code, msg: code === 200 ? 'success' : 'error', data, time: 0.001 }));
    };
    if (this.redirect) {
      response.writeHead(307, { Location: `${this.redirect}${request.url}` });
      response.end();
      return;
    }
    if (path === '/ugreen/v1/verify/check') {
      // UGOS puts a key in the general format under the wrong headline.
      const pem = this.keys.publicKey.export({ type: 'spki', format: 'pem' }).toString().replaceAll('PUBLIC KEY', 'RSA PUBLIC KEY');
      reply(200, {}, { 'x-rsa-token': Buffer.from(pem).toString('base64') });
      return;
    }
    if (path === '/ugreen/v1/verify/login') {
      this.signIn(JSON.parse(body) as Record<string, unknown>, reply);
      return;
    }
    if (token === null || !this.tokens.has(token)) {
      reply(1024);
      return;
    }
    if (!Object.hasOwn(this.pages, path) || (this.forbidden && !path.includes('sysinfo'))) {
      reply(1003);
      return;
    }
    const page = this.pages[path as keyof FakeUgos['pages']];
    // UGOS writes its names in the language of the web interface.
    reply(200, request.headers['x-specify-language'] === 'de-DE'
      ? JSON.parse(JSON.stringify(page).replaceAll('Hard drive', 'Festplatte').replaceAll('M.2 drive', 'M.2-Festplatte'))
      : page);
  }

  private signIn({ username, password }: Record<string, unknown>, reply: (code: number, data?: unknown) => void): void {
    this.logins += 1;
    const typed = privateDecrypt({ key: this.keys.privateKey, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(String(password), 'base64')).toString('utf8');
    if (username !== this.username || typed !== this.password) {
      reply(1002);
      return;
    }
    if (this.twoFactor) {
      reply(200, { enable_otp: true, token_id: 'x' });
      return;
    }
    const token = randomUUID();
    this.tokens.add(token);
    reply(200, { token, role: 'admin', model: 'DXP2800' });
  }

  private upgrade(request: IncomingMessage, socket: Duplex): void {
    const token = new URL(request.url ?? '/', this.address).searchParams.get('token');
    if (token === null || !this.tokens.has(token)) {
      socket.end('HTTP/1.1 401 Unauthorized\\r\\nContent-Length: 0\\r\\n\\r\\n');
      return;
    }
    this.liveConnections += 1;
    this.sockets.add(socket);
    socket.on('close', () => this.sockets.delete(socket));
    socket.on('error', () => undefined);
    const accept = createHash('sha1').update(`${request.headers['sec-websocket-key'] ?? ''}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\nSec-WebSocket-Accept: ${accept}\\r\\n\\r\\n`);
    let waiting = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      waiting = Buffer.concat([waiting, chunk]);
      while (waiting.length >= 6) {
        const short = waiting.readUInt8(1) & 0x7f;
        const start = short === 126 ? 8 : 6;
        const length = short === 126 ? waiting.readUInt16BE(2) : short;
        if (waiting.length < start + length) {
          return;
        }
        const mask = waiting.subarray(start - 4, start);
        const content = Buffer.from(waiting.subarray(start, start + length).map((byte, index) => byte ^ (mask[index % 4] ?? 0)));
        const opcode = waiting.readUInt8(0) & 0x0f;
        if (opcode === 1) {
          this.messages.push(content.toString());
        } else {
          this.controls.push(opcode);
          if (opcode === 9) {
            this.send(10, content);
          }
        }
        waiting = Buffer.from(waiting.subarray(start + length));
      }
    });
  }
}
