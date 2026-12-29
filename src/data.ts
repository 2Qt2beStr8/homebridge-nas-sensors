/** Small helpers for data that can be anything: settings and the answers of a NAS. */

export function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Some answers contain a single entry where others contain a list. */
export function list(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  return typeof value === 'object' && value !== null ? [value] : [];
}

/** Trimmed text. Undefined if there is none. */
export function text(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  return String(value).trim() || undefined;
}

/** A number, also from a text such as "13,09" or "100%". */
export function number(value: unknown): number | undefined {
  const entered = Number(text(value)?.replace(/\s*%$/, '').replace(',', '.') ?? NaN);
  return Number.isFinite(entered) ? entered : undefined;
}
