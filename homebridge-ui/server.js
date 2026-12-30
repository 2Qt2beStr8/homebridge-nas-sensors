import { readFileSync } from 'node:fs';
import { HomebridgePluginUiServer } from '@homebridge/plugin-ui-utils';
import { readBrand } from '../dist/brand.js';
import { readLanguage, readLogin } from '../dist/config.js';
import { createNas } from '../dist/connect.js';
import { CONCURRENCY, candidates, discover, makeProbe, typedPort } from '../dist/discover.js';
import { NasError } from '../dist/nas.js';
import { toReport } from '../dist/report.js';
import { describe, fanText } from '../dist/values.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const quietLog = { debug() {}, info() {}, warn() {} };

class NasSensorsUiServer extends HomebridgePluginUiServer {
  constructor() {
    super();
    this.onRequest('/test', payload => this.withNas(payload, async (nas, language) => {
      const status = await nas.read();
      return {
        model: status.model,
        version: status.version ?? '',
        values: describe(status, language),
        fan: fanText(status, language) ?? '',
        faults: (status.faults ?? []).map(({ text }) => text),
      };
    }));
    this.onRequest('/report', payload => this.withNas(payload, async (nas, _language, brand) => ({ report: toReport(await nas.raw(), version, brand) })));
    // Only when the button "Search for NAS" is tapped. The requests carry no login.
    this.onRequest('/discover', async payload => {
      try {
        const custom = typedPort(readBrand(payload?.brand), payload?.address);
        return { found: await discover(candidates(), makeProbe(), CONCURRENCY, custom) };
      } catch (error) {
        return { failure: 'failed', message: error instanceof Error ? error.message : String(error) };
      }
    });
    this.ready();
  }

  /** Opens a connection only for this request. The page translates the kind of an error. */
  async withNas(payload, action) {
    const language = readLanguage(payload?.language);
    const brand = readBrand(payload?.brand);
    const login = readLogin(payload, language);
    if (typeof login === 'string') {
      return { failure: 'settings', message: login };
    }
    const nas = createNas(brand, login, quietLog);
    try {
      return await action(nas, language, brand);
    } catch (error) {
      return { failure: error instanceof NasError ? error.kind : 'failed', message: error instanceof Error ? error.message : String(error) };
    } finally {
      nas.close();
    }
  }
}

new NasSensorsUiServer();
