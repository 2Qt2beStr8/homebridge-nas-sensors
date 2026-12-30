import { randomBytes } from 'node:crypto';
import type { Duplex } from 'node:stream';
import { open } from '../http.js';

const PING_MS = 15_000;
/** Without a sign of life for this long, the connection is dead. */
const SILENCE_MS = 50_000;
const CONNECT_MS = 10_000;

const TEXT = 1;
const CLOSE = 8;
const PING = 9;
const PONG = 10;

/** One WebSocket frame from the plugin to the NAS. The standard wants it to be masked. */
export function frame(opcode: number, content: Uint8Array = Buffer.alloc(0)): Buffer {
  const mask = randomBytes(4);
  const length = content.length < 126
    ? Buffer.from([0x80 | content.length])
    : Buffer.from([0x80 | 126, content.length >> 8, content.length & 0xff]);
  return Buffer.concat([Buffer.from([0x80 | opcode]), length, mask, content.map((byte, index) => byte ^ (mask[index % 4] ?? 0))]);
}

/** Finds the frames from the NAS. Only the content of short control frames is kept, because the messages are not needed. */
export class FrameReader {
  private waiting: Buffer = Buffer.alloc(0);
  private skip = 0;

  constructor(private readonly onControl: (opcode: number, content: Buffer) => void) {}

  add(chunk: Buffer): void {
    let data: Buffer = Buffer.concat([this.waiting, chunk]);
    for (;;) {
      const skipped = Math.min(this.skip, data.length);
      this.skip -= skipped;
      data = data.subarray(skipped);
      const head = readHead(data);
      if (this.skip > 0 || !head) {
        break;
      }
      if (head.opcode < CLOSE) {
        this.skip = head.start + head.length;
        continue;
      }
      if (data.length < head.start + head.length) {
        break;
      }
      this.onControl(head.opcode, data.subarray(head.start, head.start + head.length));
      data = data.subarray(head.start + head.length);
    }
    this.waiting = data;
  }
}

function readHead(data: Buffer): { opcode: number; start: number; length: number } | undefined {
  if (data.length < 2) {
    return undefined;
  }
  const opcode = data.readUInt8(0) & 0x0f;
  const short = data.readUInt8(1) & 0x7f;
  const masked = data.readUInt8(1) & 0x80 ? 4 : 0;
  const extra = short === 126 ? 2 : short === 127 ? 8 : 0;
  if (data.length < 2 + extra) {
    return undefined;
  }
  const length = extra === 0 ? short : extra === 2 ? data.readUInt16BE(2) : Number(data.readBigUInt64BE(2));
  return { opcode, start: 2 + extra + masked, length };
}

/**
 * The live connection of the UGOS desktop. The messages are not needed, but UGOS only measures some values while a desktop is open.
 */
export class LiveConnection {
  private socket: Duplex | undefined;
  private timer: NodeJS.Timeout | undefined;
  private heard = 0;

  /** Opens the connection. False if it is already open, or if the NAS does not want it. */
  async open(url: URL, signal: AbortSignal, verifyTls = false): Promise<boolean> {
    if (this.socket) {
      return false;
    }
    const socket = await connect(url, signal, verifyTls);
    if (!socket) {
      return false;
    }
    if (signal.aborted) {
      socket.destroy();
      return false;
    }
    this.socket = socket;
    this.heard = Date.now();
    const reader = new FrameReader((opcode, content) => {
      if (opcode === PING) {
        this.send(PONG, content);
      } else if (opcode === CLOSE) {
        this.close();
      }
    });
    socket.on('data', (chunk: Buffer) => {
      this.heard = Date.now();
      reader.add(chunk);
    });
    // The next reading opens a new connection.
    socket.on('error', () => this.drop(socket));
    socket.on('close', () => this.drop(socket));
    this.timer = setInterval(() => {
      if (Date.now() - this.heard > SILENCE_MS) {
        this.close();
      } else {
        this.send(PING);
      }
    }, PING_MS);
    this.send(TEXT, Buffer.from(JSON.stringify({ op: 'subscribe', topics: ['cpu_usage', 'cpu_temp'], ts: Date.now() })));
    return true;
  }

  close(): void {
    const { socket } = this;
    if (socket) {
      this.drop(socket);
      socket.destroy();
    }
  }

  private drop(socket: Duplex): void {
    if (this.socket === socket) {
      this.socket = undefined;
      clearInterval(this.timer);
    }
  }

  private send(opcode: number, content?: Buffer): void {
    this.socket?.write(frame(opcode, content));
  }
}

function connect(url: URL, signal: AbortSignal, verifyTls: boolean): Promise<Duplex | undefined> {
  return new Promise(resolve => {
    const request = open(url, {
      signal,
      timeout: CONNECT_MS,
      rejectUnauthorized: verifyTls,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': randomBytes(16).toString('base64'),
        Origin: url.origin,
      },
    });
    const none = (): void => resolve(undefined);
    request.on('upgrade', (_response, socket: Duplex, first: Buffer) => {
      if (first.length > 0) {
        socket.unshift(first);
      }
      // The time limit was only for the start.
      (socket as Duplex & { setTimeout?(ms: number): void }).setTimeout?.(0);
      resolve(socket);
    });
    request.on('response', response => {
      response.resume();
      none();
    });
    request.on('timeout', () => request.destroy());
    request.on('error', none);
    request.on('close', none);
    request.end();
  });
}
