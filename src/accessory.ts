import type { API, Characteristic, PlatformAccessory, Service } from 'homebridge';
import { BRANDS, firmwareOf } from './brand.js';
import { homeName } from './config.js';
import type { NasSettings } from './config.js';
import { list, record, text } from './data.js';
import type { Status } from './nas.js';
import type { Problem } from './problem.js';
import { nameOf } from './texts.js';
import { couldRead, isUseful, readingsOf } from './values.js';
import type { Item } from './values.js';

/** When another problem appears, the sensor goes off for this long. Otherwise the Home app would not send a new notification. */
export const AGAIN_MS = 5_000;
const LOW_BATTERY = 20;
/**
 * HomeKit has no type for the speed of a fan. This one is used by several plugins ("Motor Speed").
 * The Home app does not show it, but Homebridge and plugins such as Smart Sensors know it.
 */
export const FAN_SPEED_UUID = '00000072-0000-1000-8000-656261617577';

const KINDS = ['temperature', 'volume', 'battery'] as const satisfies Item['kind'][];

function readItems(value: unknown): Item[] {
  return list(value).map(record).flatMap(entry => {
    const key = text(entry['key']);
    const name = text(entry['name']);
    const kind = KINDS.find(item => item === entry['kind']);
    return key && name && kind ? [{ key, name, kind }] : [];
  });
}

function readProblems(value: unknown): Problem[] {
  return list(value).map(record).flatMap(entry => {
    const key = text(entry['key']);
    return key ? [{ key, text: text(entry['text']) ?? key }] : [];
  });
}

interface Sensor extends Item {
  service: Service;
  value: number | undefined;
  /** False while the NAS does not know the value. */
  active: boolean;
}

/** One NAS in the Home app: a sensor for problems and one for every value. */
export class NasAccessory {
  /** The problems that were there before the restart. */
  readonly known: Problem[];
  private readonly sensors = new Map<string, Sensor>();
  private readonly problem: Service;
  private on: boolean;
  private silent = false;
  private isFirst = true;
  private again: NodeJS.Timeout | undefined;

  constructor(private readonly api: API, readonly accessory: PlatformAccessory, private readonly settings: NasSettings) {
    const { Service: S } = api.hap;
    this.known = readProblems(accessory.context['problems']);
    this.on = this.known.length > 0;
    this.describe('NAS', undefined, undefined);
    // The kind of sensor can be changed in the settings.
    const [type, other] = settings.show === 'leak' ? [S.LeakSensor, S.ContactSensor] : [S.ContactSensor, S.LeakSensor];
    const old = accessory.getService(other);
    if (old) {
      accessory.removeService(old);
    }
    const name = homeName(`${settings.name} ${nameOf('problem', settings.language)}`);
    this.problem = accessory.getService(type) ?? accessory.addService(type, name, 'problem');
    this.label(this.problem, name);
    this.problemState().onGet(() => Number(this.on));
    this.pushProblem();
    for (const item of readItems(accessory.context['items'])) {
      if (settings.hide.has(item.key)) {
        this.remove(item);
      } else {
        this.add(item);
      }
    }
  }

  /** Shows a new reading. */
  update(status: Status, problems: Problem[], hasNew: boolean): void {
    this.silent = false;
    this.describe(status.model, status.serial, status.version);
    const readings = new Map(readingsOf(status).filter(isUseful).filter(({ key }) => !this.settings.hide.has(key)).map(reading => [reading.key, reading]));
    for (const sensor of [...this.sensors.values()]) {
      const reading = readings.get(sensor.key);
      if (!reading && this.isFirst && couldRead(sensor.key, status) && !sensor.key.startsWith('temperature:')) {
        // A drive or a volume that is gone only disappears with a restart. It could come back.
        this.remove(sensor);
      } else {
        this.set(sensor, reading?.value, reading?.value !== undefined);
      }
    }
    for (const reading of readings.values()) {
      const sensor = this.sensors.get(reading.key) ?? this.add(reading);
      if (sensor.name !== reading.name) {
        this.label(sensor.service, this.sensorName(reading.name));
        sensor.name = reading.name;
      }
      this.set(sensor, reading.value, reading.value !== undefined);
    }
    this.isFirst = false;
    if (status.fanSpeed !== undefined) {
      this.fanSpeed().updateValue(Math.round(status.fanSpeed));
    }
    this.showProblems(problems, hasNew);
  }

  /** The NAS does not answer. After some time, old values would be misleading. */
  silence(): void {
    this.silent = true;
    this.sensors.forEach(sensor => this.set(sensor, undefined, false));
    this.problem.updateCharacteristic(this.api.hap.Characteristic.StatusActive, false);
  }

  /** @param hasNew There is a problem that was not there before. */
  showProblems(problems: Problem[], hasNew: boolean): void {
    clearTimeout(this.again);
    const { context } = this.accessory;
    context['problems'] = problems.map(({ key, text: reason }) => ({ key, text: reason }));
    context['items'] = [...this.sensors.values()].map(({ key, kind, name }) => ({ key, kind, name }));
    if (this.on && hasNew) {
      this.on = false;
      this.again = setTimeout(() => {
        this.on = true;
        this.pushProblem();
      }, AGAIN_MS);
    } else {
      this.on = problems.length > 0;
    }
    this.pushProblem();
    this.api.updatePlatformAccessories([this.accessory]);
  }

  stop(): void {
    clearTimeout(this.again);
  }

  private describe(model: string, serial: string | undefined, version: string | undefined): void {
    const { Service: S, Characteristic: C } = this.api.hap;
    const info = this.accessory.getService(S.AccessoryInformation) ?? this.accessory.addService(S.AccessoryInformation);
    info.updateCharacteristic(C.Manufacturer, BRANDS[this.settings.brand].manufacturer);
    if (model !== 'NAS' || !this.accessory.context['items']) {
      info.updateCharacteristic(C.Model, model);
      // HomeKit needs more than one character.
      info.updateCharacteristic(C.SerialNumber, serial && serial.length > 1 ? serial : `nas-${this.settings.id}`);
      // HomeKit only knows versions with three numbers: 1.22.1.0022 becomes 1.22.1, and "DSM 7.2.1-69057" becomes 7.2.1.
      info.updateCharacteristic(C.FirmwareRevision, firmwareOf(version));
    }
  }

  private typeOf(kind: Item['kind']) {
    const { Service: S } = this.api.hap;
    return { temperature: S.TemperatureSensor, volume: S.HumiditySensor, battery: S.Battery }[kind];
  }

  private valueOf({ service, kind }: Pick<Sensor, 'service' | 'kind'>): Characteristic {
    const { Characteristic: C } = this.api.hap;
    return service.getCharacteristic({ temperature: C.CurrentTemperature, volume: C.CurrentRelativeHumidity, battery: C.BatteryLevel }[kind]);
  }

  private add({ key, kind, name }: Item): Sensor {
    const { hap } = this.api;
    const { Characteristic: C } = hap;
    const service = this.accessory.getServiceById(this.typeOf(kind), key) ?? this.accessory.addService(this.typeOf(kind), this.sensorName(name), key);
    const sensor: Sensor = { key, kind, name, service, value: undefined, active: true };
    this.sensors.set(key, sensor);
    this.label(service, this.sensorName(name));
    const value = this.valueOf(sensor);
    if (kind === 'volume') {
      // HomeKit has no type for used space. In other plugins, the value at least has the right name.
      value.setProps({ description: nameOf('usedSpace', this.settings.language) });
    }
    value.onGet(() => {
      if (this.silent) {
        throw new hap.HapStatusError(hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
      }
      return value.value as number;
    });
    if (kind !== 'battery') {
      service.getCharacteristic(C.StatusActive).onGet(() => sensor.active);
    }
    return sensor;
  }

  private remove({ key, kind }: Item): void {
    this.sensors.delete(key);
    const service = this.accessory.getServiceById(this.typeOf(kind), key);
    if (service) {
      this.accessory.removeService(service);
    }
  }

  private set(sensor: Sensor, value: number | undefined, active: boolean): void {
    const { Characteristic: C } = this.api.hap;
    const { service, kind } = sensor;
    if (value !== undefined) {
      sensor.value = kind === 'temperature' ? Math.round(value * 10) / 10 : Math.round(value);
      this.valueOf(sensor).updateValue(sensor.value);
    }
    if (kind === 'battery') {
      if (sensor.value !== undefined) {
        service.updateCharacteristic(C.StatusLowBattery, Number(sensor.value <= LOW_BATTERY));
      }
    } else {
      service.updateCharacteristic(C.StatusActive, active);
    }
    sensor.active = active;
  }

  private problemState(): Characteristic {
    const { Characteristic: C } = this.api.hap;
    return this.problem.getCharacteristic(this.settings.show === 'leak' ? C.LeakDetected : C.ContactSensorState);
  }

  /** In HomeKit, 1 stands for an open contact and for water. */
  private pushProblem(): void {
    this.problemState().updateValue(Number(this.on));
    this.problem.updateCharacteristic(this.api.hap.Characteristic.StatusActive, !this.silent);
  }

  private fanSpeed(): Characteristic {
    const { Characteristic: C, Formats, Perms } = this.api.hap;
    const existing = this.problem.characteristics.find(({ UUID }) => UUID === FAN_SPEED_UUID);
    return existing ?? this.problem.addCharacteristic(new C(nameOf('fanSpeed', this.settings.language), FAN_SPEED_UUID, {
      format: Formats.UINT16, perms: [Perms.PAIRED_READ, Perms.NOTIFY], unit: 'rpm', minValue: 0, maxValue: 65_535, minStep: 1,
    }));
  }

  /** With several NAS, the name says which one the value is from. */
  private sensorName(name: string): string {
    return this.settings.prefix ? homeName(`${this.settings.name} ${name}`) : name;
  }

  /** A name that the user has given in the Home app stays. */
  private label(service: Service, name: string): void {
    const { Characteristic: C } = this.api.hap;
    const before: unknown = service.getCharacteristic(C.Name).value;
    service.addOptionalCharacteristic(C.ConfiguredName);
    const shown: unknown = service.getCharacteristic(C.ConfiguredName).value;
    service.updateCharacteristic(C.Name, name);
    if (!shown || shown === before) {
      service.updateCharacteristic(C.ConfiguredName, name);
    }
  }
}
