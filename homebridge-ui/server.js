import { readFileSync } from 'node:fs';
import { HomebridgePluginUiServer } from '@homebridge/plugin-ui-utils';
import { readLanguage, readLogin } from '../dist/config.js';
import { NasError } from '../dist/nas.js';
import { toReport } from '../dist/report.js';
import { UgreenNas } from '../dist/ugreen/client.js';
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
    this.onRequest('/report', payload => this.withNas(payload, async nas => ({ report: toReport(await nas.raw(), version) })));
    this.ready();
  }

  /** Opens a connection only for this request. The page translates the kind of an error. */
  async withNas(payload, action) {
    const language = readLanguage(payload?.language);
    const login = readLogin(payload, language);
    if (typeof login === 'string') {
      return { failure: 'settings', message: login };
    }
    const nas = new UgreenNas(login, quietLog);
    try {
      return await action(nas, language);
    } catch (error) {
      return { failure: error instanceof NasError ? error.kind : 'failed', message: error instanceof Error ? error.message : String(error) };
    } finally {
      nas.close();
    }
  }
}

new NasSensorsUiServer();
