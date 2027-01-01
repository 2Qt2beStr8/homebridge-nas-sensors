import type { Brand } from './brand.js';
import type { Log, Login, Nas } from './nas.js';
import type { SessionStore } from './session.js';
import { QnapNas } from './qnap/client.js';
import { SynologyNas } from './synology/client.js';
import { UgreenNas } from './ugreen/client.js';

/** The connection to a NAS of this brand. */
export function createNas(brand: Brand, login: Login, log: Log, store?: SessionStore): Nas {
  switch (brand) {
    case 'synology':
      return new SynologyNas(login, log, store);
    case 'qnap':
      return new QnapNas(login, log);
    default:
      return new UgreenNas(login, log, undefined, undefined, store);
  }
}
