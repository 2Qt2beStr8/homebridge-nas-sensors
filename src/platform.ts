import type { API, DynamicPlatformPlugin, Logging, PlatformAccessory, PlatformConfig } from 'homebridge';
import { NasDevice } from './device.js';
import { readSettings } from './config.js';
import type { NasSettings, Settings } from './config.js';
import type { Log, Nas } from './nas.js';
import { PLATFORM_NAME, PLUGIN_NAME } from './settings.js';
import { QnapNas } from './qnap/client.js';
import { SynologyNas } from './synology/client.js';
import { UgreenNas } from './ugreen/client.js';

export class NasSensorsPlatform implements DynamicPlatformPlugin {
  private readonly cached = new Map<string, PlatformAccessory>();
  private readonly settings: Settings;
  private readonly devices: NasDevice[] = [];
  private readonly log: Log;

  constructor(
    homebridgeLog: Logging,
    config: PlatformConfig,
    private readonly api: API,
  ) {
    this.settings = readSettings(config);
    this.log = {
      info: message => homebridgeLog.info(message),
      warn: message => homebridgeLog.warn(message),
      // Without the setting, the lines still appear in the debug mode of Homebridge.
      debug: message => this.settings.debug ? homebridgeLog.info(`[debug] ${message}`) : homebridgeLog.debug(message),
    };
    api.on('didFinishLaunching', () => this.start());
    api.on('shutdown', () => this.devices.forEach(device => device.stop()));
  }

  configureAccessory(accessory: PlatformAccessory): void {
    this.cached.set(accessory.UUID, accessory);
  }

  protected connect(settings: NasSettings, log: Log): Nas {
    switch (settings.brand) {
      case 'synology':
        return new SynologyNas(settings, log);
      case 'qnap':
        return new QnapNas(settings, log);
      default:
        return new UgreenNas(settings, log);
    }
  }

  private start(): void {
    const { devices, problems, complete } = this.settings;
    problems.forEach(problem => this.log.warn(problem));
    for (const settings of devices) {
      const log: Log = {
        debug: message => this.log.debug(`${settings.name}: ${message}`),
        info: message => this.log.info(`${settings.name}: ${message}`),
        warn: message => this.log.warn(`${settings.name}: ${message}`),
      };
      const device = new NasDevice(this.api, this.accessoryFor(settings), settings, this.connect(settings, log), log);
      this.devices.push(device);
      device.start();
    }
    if (complete) {
      this.removeUnused();
    }
    if (devices.length === 0 && complete) {
      this.log.info('There is no NAS yet. Open the plugin settings and add the first one.');
    }
  }

  /** The accessory from the cache, or a new one. */
  private accessoryFor({ id, name }: NasSettings): PlatformAccessory {
    const uuid = this.api.hap.uuid.generate(`${PLUGIN_NAME}:${id}`);
    const existing = this.cached.get(uuid);
    if (existing) {
      // Homebridge 1.8 does not have updateDisplayName().
      if (existing.displayName !== name && typeof existing.updateDisplayName === 'function') {
        existing.updateDisplayName(name);
      }
      return existing;
    }
    const accessory = new this.api.platformAccessory(name, uuid, this.api.hap.Categories.SENSOR);
    this.cached.set(uuid, accessory);
    this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
    return accessory;
  }

  private removeUnused(): void {
    const used = new Set(this.devices.map(({ uuid }) => uuid));
    const unused = [...this.cached.values()].filter(({ UUID }) => !used.has(UUID));
    if (unused.length > 0) {
      unused.forEach(({ UUID }) => this.cached.delete(UUID));
      this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, unused);
      this.log.info(`Removed from HomeKit: ${unused.map(({ displayName }) => displayName).join(', ')}.`);
    }
  }
}
