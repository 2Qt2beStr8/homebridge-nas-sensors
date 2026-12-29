import { list, number, record, text } from '../data.js';
import type { Drive, Language, State, Status, Volume } from '../nas.js';
import { nameOf } from '../texts.js';
import type { XmlNode } from './xml.js';
import { descendants } from './xml.js';

export interface QnapPages { system?: unknown; disks?: unknown; volumes?: unknown; }
const map: Record<string, State> = { ready: 'ok', good: 'ok', normal: 'ok', mounted: 'ok', rebuilding: 'busy', synchronizing: 'busy', warning: 'warning', degraded: 'warning', error: 'failed', abnormal: 'failed', unmounted: 'failed' };
const state = (v: unknown, name: string, notes: string[]): State => { const raw = text(v)?.toLowerCase(); if (!raw) return 'unknown'; if (map[raw]) return map[raw] as State; notes.push(`${name} has the unknown state ${raw}.`); return 'unknown'; };
const temp = (v: unknown): number | undefined => { const n = number(v); return n !== undefined && n > 0 && n < 150 ? n : undefined; };
const rows = (v: unknown): Record<string, unknown>[] => list(record(v)['items'] ?? record(v)['data'] ?? v).map(record);
const xmlRows = (v: unknown): Record<string, unknown>[] => {
  if (!v || typeof v !== 'object' || !('children' in v)) return [];
  const node = v as XmlNode;
  return descendants(node, 'Disk').map(d => Object.fromEntries(d.children.map(c => [c.name, c.text])));
};
export function toStatus(pages: QnapPages, language: Language, notes: string[] = []): Status {
  const system = record(pages.system);
  const diskRows = pages.disks === undefined ? undefined : (Array.isArray(pages.disks) ? rows(pages.disks) : xmlRows(pages.disks));
  const drives: Drive[] | undefined = diskRows?.filter(d => !/usb|external/i.test(text(d['type']) ?? text(d['model']) ?? '')).map((d, i) => {
    const slot = text(d['port']) ?? text(d['id']) ?? String(i + 1);
    const name = text(d['model']) ?? `${nameOf('drive', language)} ${slot}`;
    return { key: `drive-${slot.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name, celsius: temp(d['temperature'] ?? d['temp']), state: state(d['status'] ?? d['health'], name, notes) };
  });
  const volumeRows = pages.volumes === undefined ? undefined : rows(pages.volumes);
  const volumes: Volume[] | undefined = volumeRows?.map((v, i) => {
    const name = text(v['name']) ?? `${nameOf('volume', language)} ${i + 1}`;
    const total = number(v['total'] ?? v['capacity']); const used = number(v['used'] ?? v['used_size']);
    return { key: name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || `volume-${i + 1}`, name, percent: total && total > 0 && used !== undefined ? Math.min(100, Math.max(0, used / total * 100)) : undefined, state: state(v['status'] ?? v['health'], name, notes) };
  });
  return { model: text(system['model']) ?? text(system['model_name']) ?? 'QNAP NAS', version: text(system['version']) ?? text(system['firmware']), serial: text(system['serial']) ?? text(system['serial_no']), temperatures: [], drives, volumes, faults: undefined, fanSpeed: undefined, ups: undefined, notes };
}
