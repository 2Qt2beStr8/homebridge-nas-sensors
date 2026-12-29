import type { Language, State, Status } from './nas.js';
import { nameOf, stateText } from './texts.js';

/** A value that gets its own sensor in the Home app. */
export interface Item {
  /** The part before the colon says which part of the NAS it belongs to. */
  key: string;
  kind: 'temperature' | 'volume' | 'battery';
  name: string;
}

export type Reading = Item & { value: number | undefined };

/** Everything that can be shown, with its value. */
export function readingsOf(status: Status): Reading[] {
  return [
    ...status.temperatures.map(({ key, name, celsius }): Reading => ({ key: `temperature:${key}`, kind: 'temperature', name, value: celsius })),
    ...(status.drives ?? []).map(({ key, name, celsius }): Reading => ({ key: `drive:${key}`, kind: 'temperature', name, value: celsius })),
    ...(status.volumes ?? []).map(({ key, name, percent }): Reading => ({ key: `volume:${key}`, kind: 'volume', name, value: percent })),
    ...status.ups ? [{ key: 'ups:battery', kind: 'battery', name: status.ups.name, value: status.ups.percent } satisfies Reading] : [],
  ];
}

/** False if this part of the NAS could not be read. Then nobody knows whether the thing still exists. */
export function couldRead(key: string, status: Status): boolean {
  return key.startsWith('drive:') ? status.drives !== undefined : key.startsWith('volume:') ? status.volumes !== undefined : true;
}

/** Sensors without a temperature do not exist in this model, for example a CPU without a sensor. */
export function isUseful(reading: Reading): boolean {
  return !reading.key.startsWith('temperature:') || reading.value !== undefined;
}

export interface Line {
  key: string;
  name: string;
  text: string;
}

/** The values as text, for the settings page. */
export function describe(status: Status, language: Language): Line[] {
  const show = (value: number, places = 0): string => {
    const text = String(Number(value.toFixed(places)));
    return language === 'de' ? text.replace('.', ',') : text;
  };
  const states = new Map<string, State>([
    ...(status.drives ?? []).map(({ key, state }) => [`drive:${key}`, state] as const),
    ...(status.volumes ?? []).map(({ key, state }) => [`volume:${key}`, state] as const),
  ]);
  return readingsOf(status).filter(isUseful).map(({ key, kind, name, value }) => {
    const state = states.get(key);
    const missing = language === 'de' ? 'kein Wert' : 'no value';
    const number = value === undefined ? missing : kind === 'temperature' ? `${show(value, 1)} °C` : `${show(value)} %`;
    const used = kind === 'volume' && value !== undefined ? ` ${language === 'de' ? 'belegt' : 'used'}` : '';
    return { key, name, text: [`${number}${used}`, ...state === undefined ? [] : [stateText(state, language)]].join(', ') };
  });
}

/** The fan has no sensor of its own, so it gets a line of its own on the settings page. */
export function fanText({ fanSpeed }: Status, language: Language): string | undefined {
  return fanSpeed === undefined ? undefined : `${nameOf('fanSpeed', language)}: ${Math.round(fanSpeed)} ${language === 'de' ? 'U/min' : 'rpm'}`;
}
