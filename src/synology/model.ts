import { list, number, record, text } from '../data.js';
import type { Drive, Language, State, Status, Volume } from '../nas.js';
import { nameOf } from '../texts.js';

export interface SynologyPages {
  info?: unknown;
  disks?: unknown;
  volumes?: unknown;
  storage?: unknown;
}
const driveStates: Record<string, State> = { normal: 'ok', initialized: 'ok', repairing: 'busy', migrating: 'busy', crashed: 'failed', failing: 'failed', warning: 'warning' };
const volumeStates: Record<string, State> = { normal: 'ok', healthy: 'ok', repairing: 'busy', expanding: 'busy', warning: 'warning', crashed: 'failed', degraded: 'warning' };
const state = (value: unknown, map: Record<string, State>, name: string, notes: string[]): State => {
  const raw = text(value)?.toLowerCase();
  if (!raw) return 'unknown';
  const result = map[raw];
  if (!result) notes.push(`${name} has the unknown state ${raw}.`);
  return result ?? 'unknown';
};
const temp = (value: unknown): number | undefined => {
  const n = number(value);
  return n !== undefined && n > 0 && n < 150 ? n : undefined;
};
const simple = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function rows(value: unknown): Record<string, unknown>[] {
  const r = record(value);
  return list(r['items'] ?? r['volumes'] ?? r['disks'] ?? value).map(record);
}
export function toStatus(pages: SynologyPages, language: Language, notes: string[] = []): Status {
  const info = record(pages.info);
  const model = text(info['model']) ?? text(info['model_name']) ?? 'Synology NAS';
  const disks = pages.disks === undefined ? undefined : rows(pages.disks).filter(d => !/usb|external/i.test(text(d['diskType']) ?? text(d['type']) ?? '')).map((d, i): Drive => {
    const slot = text(d['id']) ?? text(d['name']) ?? String(i + 1);
    const name = text(d['name']) ?? text(d['display_name']) ?? `${nameOf('drive', language)} ${i + 1}`;
    return { key: `drive-${simple(slot) || i + 1}`, name, celsius: temp(d['temp'] ?? d['temperature']), state: state(d['status'] ?? d['health'], driveStates, name, notes) };
  });
  const volumeRows = pages.volumes === undefined ? undefined : rows(pages.volumes);
  const volumes: Volume[] | undefined = volumeRows?.map((v, i) => {
    const name = text(v['display_name']) ?? text(v['name']) ?? `${nameOf('volume', language)} ${i + 1}`;
    const total = number(v['size'] ?? v['total']);
    const used = number(v['used_size'] ?? v['used']);
    return { key: simple(text(v['name']) ?? name) || `volume-${i + 1}`, name, percent: total && total > 0 && used !== undefined ? Math.max(0, Math.min(100, used / total * 100)) : undefined, state: state(v['status'] ?? v['fs_status'], volumeStates, name, notes) };
  });
  return { model, version: text(info['version']) ?? text(info['firmware_version']), serial: text(info['serial']) ?? text(info['serial_number']), temperatures: [], drives: disks, volumes, faults: pages.storage === undefined ? undefined : [], fanSpeed: undefined, ups: undefined, notes };
}
