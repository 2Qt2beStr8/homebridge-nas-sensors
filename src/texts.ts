import type { Language, State } from './nas.js';

/** Names of the sensors in the Home app, in the language of the settings page. */
const NAMES = {
  drive: { en: 'Drive', de: 'Festplatte' },
  volume: { en: 'Volume', de: 'Volume' },
  problem: { en: 'Problem', de: 'Problem' },
  ups: { en: 'UPS', de: 'USV' },
  fanSpeed: { en: 'Fan speed', de: 'Lüfterdrehzahl' },
  usedSpace: { en: 'Used space', de: 'Belegter Speicher' },
  fanFault: { en: 'The NAS reports a problem with the fan', de: 'Das NAS meldet ein Problem mit dem Lüfter' },
  coolingFault: { en: 'The NAS reports a problem with the temperature', de: 'Das NAS meldet ein Problem mit der Temperatur' },
} as const;

export function nameOf(what: keyof typeof NAMES, language: Language): string {
  return NAMES[what][language];
}

const STATES: Record<State, Record<Language, string>> = {
  ok: { en: 'ok', de: 'in Ordnung' },
  busy: { en: 'working', de: 'arbeitet' },
  warning: { en: 'warning', de: 'Warnung' },
  failed: { en: 'failed', de: 'defekt' },
  unknown: { en: 'state unknown', de: 'Zustand unbekannt' },
};

export function stateText(state: State, language: Language): string {
  return STATES[state][language];
}
