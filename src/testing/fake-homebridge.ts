import { EventEmitter } from 'node:events';
import * as hap from '@homebridge/hap-nodejs';
import type { API, Logging, PlatformAccessory, PlatformConfig } from 'homebridge';
import type { Nas, Status } from '../nas.js';
import { NasSensorsPlatform } from '../platform.js';

/** A NAS whose values a test can change. */
export class FakeNas implements Nas {
  readings = 0;
  isClosed = false;
  error: Error | undefined;
  status: Status = {
    model: 'DXP2800',
    version: '1.22.1.0022',
    serial: 'EC123',
    temperatures: [{ key: 'cpu', name: 'CPU', celsius: 45 }],
    drives: [{ key: 'drive-1', name: 'Drive 1', celsius: 36, state: 'ok' }, { key: 'drive-2', name: 'Drive 2', celsius: 37, state: 'ok' }],
    volumes: [{ key: 'volume1', name: 'Volume 1', percent: 47.2, state: 'ok' }],
    faults: [],
    fanSpeed: 640,
    ups: undefined,
    notes: [],
  };

  async read(): Promise<Status> {
    this.readings += 1;
    if (this.error) {
      throw this.error;
    }
    return structuredClone(this.status);
  }

  async raw(): Promise<Record<string, unknown>> {
    return {};
  }

  close(): void {
    this.isClosed = true;
  }
}

/** The part of PlatformAccessory that the plugin uses, on top of the real HomeKit classes. */
class FakeAccessory {
  context: Record<string, unknown> = {};
  readonly hapAccessory: hap.Accessory;

  constructor(public displayName: string, public readonly UUID: string, public readonly category?: number) {
    this.hapAccessory = new hap.Accessory(displayName, UUID);
  }

  getService(type: Parameters<hap.Accessory['getService']>[0]): hap.Service | undefined {
    return this.hapAccessory.getService(type);
  }

  getServiceById(type: typeof hap.Service.Switch, subtype: string): hap.Service | undefined {
    return this.hapAccessory.getServiceById(type, subtype);
  }

  addService(type: typeof hap.Service.Switch, name: string, subtype?: string): hap.Service {
    return this.hapAccessory.addService(type, name, subtype);
  }

  removeService(service: hap.Service): void {
    this.hapAccessory.removeService(service);
  }

  updateDisplayName(name: string): void {
    this.displayName = name;
  }
}

/** Homebridge as the plugin sees it. The accessories survive a restart, as in the cache of Homebridge. */
export class FakeHomebridge {
  readonly accessories = new Map<string, PlatformAccessory>();
  readonly lines: string[] = [];
  readonly nas = new FakeNas();
  private events = new EventEmitter();

  start(config: Record<string, unknown>): void {
    this.events = new EventEmitter();
    const { events, nas } = this;
    const api = {
      hap,
      platformAccessory: FakeAccessory,
      on: (name: string, listener: () => void) => events.on(name, listener),
      registerPlatformAccessories: (_plugin: string, _platform: string, items: PlatformAccessory[]) => {
        items.forEach(item => this.accessories.set(item.UUID, item));
      },
      unregisterPlatformAccessories: (_plugin: string, _platform: string, items: PlatformAccessory[]) => {
        items.forEach(item => this.accessories.delete(item.UUID));
      },
      // Homebridge writes the accessories to a file, so only plain data survives.
      updatePlatformAccessories: (items: PlatformAccessory[]) => {
        items.forEach(item => {
          item.context = JSON.parse(JSON.stringify(item.context)) as typeof item.context;
        });
      },
    } as unknown as API;
    const write = (level: string) => (text: string): void => {
      this.lines.push(`${level}: ${text}`);
    };
    const log = { info: write('info'), warn: write('warn'), error: write('error'), debug: () => undefined } as unknown as Logging;
    class TestPlatform extends NasSensorsPlatform {
      protected override connect(): Nas {
        return nas;
      }
    }
    const platform = new TestPlatform(log, { platform: 'NasSensors', ...config } as PlatformConfig, api);
    this.accessories.forEach(accessory => platform.configureAccessory(accessory));
    events.emit('didFinishLaunching');
  }

  stop(): void {
    this.events.emit('shutdown');
  }

  names(): string[] {
    return [...this.accessories.values()].map(accessory => accessory.displayName).sort();
  }

  /** All sensors of the first NAS, without the technical information. */
  services(): hap.Service[] {
    const [accessory] = [...this.accessories.values()] as unknown as FakeAccessory[];
    return accessory?.hapAccessory.services.filter(({ UUID }) => ![hap.Service.AccessoryInformation.UUID, hap.Service.ProtocolInformation.UUID].includes(UUID)) ?? [];
  }

  service(name: string): hap.Service {
    const service = this.services().find(item => item.getCharacteristic(hap.Characteristic.Name).value === name);
    if (!service) {
      throw new Error(`There is no sensor called ${name}.`);
    }
    return service;
  }

  sensorNames(): unknown[] {
    return this.services().map(service => service.getCharacteristic(hap.Characteristic.Name).value);
  }

  /** The value that HomeKit and other plugins get. */
  value(name: string, characteristic: string): unknown {
    return this.service(name).characteristics.find(({ displayName }) => displayName === characteristic)?.value;
  }

  /** What HomeKit gets when it asks. */
  ask(name: string, characteristic: string): Promise<unknown> {
    const found = this.service(name).characteristics.find(({ displayName }) => displayName === characteristic);
    return found ? found.handleGetRequest() : Promise.reject(new Error(`${name} has no ${characteristic}.`));
  }
}
