import { request as httpRequest } from 'node:http';
import type { IncomingHttpHeaders, RequestOptions } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { NasError } from './nas.js';

/** The lists of a large NAS have less than 100 kB. */
const MAX_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

export interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

export interface Ask {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  /** Is sent as JSON. A text is sent as it is: set its Content-Type in the headers, for example for a form. */
  body?: unknown;
  signal?: AbortSignal | undefined;
  timeoutMs?: number;
  /** Verify the server certificate for HTTPS requests. Defaults to false for compatibility. */
  rejectUnauthorized?: boolean;
}

/** Opens a request. HTTPS certificate verification is configurable; HTTP is unaffected. */
export function open(url: URL, options: RequestOptions & { rejectUnauthorized?: boolean }) {
  return url.protocol === 'https:' ? httpsRequest(url, { ...options, rejectUnauthorized: options.rejectUnauthorized ?? false }) : httpRequest(url, options);
}

function reason(error: unknown): string {
  const { code, message } = error as { code?: unknown; message?: unknown };
  return typeof code === 'string' ? code : String(message);
}

/** One request to the NAS. The error never contains the address with its token. */
export function ask(url: URL, { method = 'GET', headers = {}, body, signal, timeoutMs = TIMEOUT_MS, rejectUnauthorized = false }: Ask = {}): Promise<Answer> {
  const text = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
  const fail = (error: unknown): NasError => new NasError('unreachable', `The NAS does not answer (${reason(error)}).`);
  return new Promise((resolve, reject) => {
    const request = open(url, {
      method,
      signal,
      timeout: timeoutMs,
      rejectUnauthorized,
      headers: {
        Accept: 'application/json',
        ...(typeof body === 'string' || text === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
        ...(text === undefined ? {} : { 'Content-Length': String(Buffer.byteLength(text)) }),
      },
    });
    request.on('response', response => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BYTES) {
          request.destroy(new Error('the answer is too long'));
        }
        chunks.push(chunk);
      });
      response.on('error', error => reject(fail(error)));
      response.on('end', () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    request.on('timeout', () => request.destroy(new Error('no answer in time')));
    request.on('error', error => reject(fail(error)));
    request.end(text);
  });
}
