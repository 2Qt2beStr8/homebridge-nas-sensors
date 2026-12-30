import type { Brand } from './brand.js';
import type { Log, Login, Nas } from './nas.js';
import { QnapNas } from './qnap/client.js';
import { SynologyNas } from './synology/client.js';
import { UgreenNas } from './ugreen/client.js';

/** The connection to a NAS of this brand. */
export function createNas(brand: Brand, login: Login, log: Log): Nas {
  switch (brand) {
    case 'synology':
      return new SynologyNas(login, log);
    case 'qnap':
      return new QnapNas(login, log);
    default:
      return new UgreenNas(login, log);
  }
}
