import type { Language, Status } from './nas.js';
import { stateText } from './texts.js';
import { readingsOf } from './values.js';

/** Something is wrong. The text is for the log and the settings page. */
export interface Problem {
  /** The part before the colon says which part of the NAS it belongs to. */
  key: string;
  text: string;
}

/** So much space has to be free again until a full volume is forgotten. */
const FULL_MARGIN = 2;
/** A temperature has to be too high for this long without a break, so that a short peak does not send a message. */
export const HOT_MS = 10 * 60_000;
/** So many degrees below the limit until a temperature that was too high is forgotten. */
export const HOT_MARGIN = 3;

export interface Limits {
  /** A volume counts as full from this percentage. Undefined: never. */
  full: number | undefined;
  /** A temperature counts as too high from this value, in °C. Undefined or 0: never. For the temperatures of the NAS itself, such as CPU and system. */
  hotCpu?: number | undefined;
  /** The same for hard drives and SATA SSDs. */
  hotDrive?: number | undefined;
  /** The same for M.2 drives, whose key starts with "m2-". */
  hotM2?: number | undefined;
}

/** Since when a value has been too high without a break, in ms, by the key of the value. */
export type HotSince = Map<string, number>;

function hotLimit(key: string, { hotCpu, hotDrive, hotM2 }: Limits): number | undefined {
  if (key.startsWith('temperature:')) {
    return hotCpu;
  }
  if (key.startsWith('drive:')) {
    return key.startsWith('drive:m2-') ? hotM2 : hotDrive;
  }
  return undefined;
}

/**
 * What is wrong right now.
 * @param since Remembers since when a temperature has been too high. The caller keeps it between two readings.
 */
export function findProblems(status: Status, limits: Limits, active: ReadonlySet<string>, language: Language, since: HotSince = new Map(), now = Date.now()): Problem[] {
  const { full } = limits;
  const problems: Problem[] = [];
  for (const { key, name, state } of status.drives ?? []) {
    if (state === 'warning' || state === 'failed') {
      problems.push({ key: `drive:${key}`, text: `${name}: ${stateText(state, language)}` });
    }
  }
  for (const { key, name, state, percent } of status.volumes ?? []) {
    if (state === 'warning' || state === 'failed') {
      problems.push({ key: `volume:${key}`, text: `${name}: ${stateText(state, language)}` });
    }
    const fullKey = `full:${key}`;
    if (full !== undefined && percent !== undefined && percent >= full - (active.has(fullKey) ? FULL_MARGIN : 0)) {
      problems.push({ key: fullKey, text: `${name}: ${Math.round(percent)} % ${language === 'de' ? 'belegt' : 'used'}` });
    }
  }
  // Hidden values count, too: the settings of the Home app do not matter here.
  for (const { key, name, kind, value } of readingsOf(status)) {
    const limit = kind === 'temperature' ? hotLimit(key, limits) : undefined;
    if (!limit) {
      since.delete(key);
      continue;
    }
    // A value that could not be read, for example of a sleeping drive, changes nothing.
    if (value === undefined) {
      continue;
    }
    const hotKey = `hot:${key}`;
    const text = `${name}: ${Math.round(value)} °C, ${language === 'de' ? 'zu heiß' : 'too hot'}`;
    if (active.has(hotKey)) {
      since.delete(key);
      if (value > limit - HOT_MARGIN) {
        problems.push({ key: hotKey, text });
      }
    } else if (value >= limit) {
      const first = since.get(key) ?? now;
      since.set(key, first);
      if (now - first >= HOT_MS) {
        problems.push({ key: hotKey, text });
      }
    } else {
      since.delete(key);
    }
  }
  for (const { key, text } of status.faults ?? []) {
    problems.push({ key: `fault:${key}`, text });
  }
  return problems;
}

/** Whether this part of the NAS could be read. If not, nothing is known about its problems. */
function wasRead(key: string, status: Status | undefined): boolean {
  switch (key.split(':')[0]) {
    case 'drive': return status?.drives !== undefined;
    case 'volume':
    case 'full': return status?.volumes !== undefined;
    case 'fault': return status?.faults !== undefined;
    case 'hot': {
      if (status === undefined) {
        return false;
      }
      const value = key.slice('hot:'.length);
      const reading = readingsOf(status).find(item => item.key === value);
      // A value that is there without a number could not be read. A value that is gone is no problem any more.
      return reading ? reading.value !== undefined : wasRead(value, status);
    }
    default: return status !== undefined;
  }
}

export const OFFLINE = 'offline';

export function offlineProblem(language: Language): Problem {
  return { key: OFFLINE, text: language === 'de' ? 'Das NAS antwortet nicht' : 'The NAS does not answer' };
}

export interface Change {
  added: Problem[];
  gone: Problem[];
}

/** Remembers what is wrong. A new problem has to be there in two readings, so a single wrong value does not send a message. */
export class ProblemList {
  private readonly active = new Map<string, Problem>();
  private seenOnce = new Set<string>();

  constructor(known: Problem[] = []) {
    known.forEach(problem => this.active.set(problem.key, problem));
  }

  get keys(): ReadonlySet<string> {
    return new Set(this.active.keys());
  }

  get all(): Problem[] {
    return [...this.active.values()];
  }

  /** @param status Undefined if the NAS did not answer. Then only the message about that can change. */
  update(found: Problem[], status: Status | undefined): Change {
    const change: Change = { added: [], gone: [] };
    const now = new Map(found.map(problem => [problem.key, problem]));
    for (const problem of this.all) {
      // While the NAS does not answer, the other problems stay as they are.
      if (!now.has(problem.key) && wasRead(problem.key, status)) {
        this.active.delete(problem.key);
        change.gone.push(problem);
      }
    }
    for (const problem of found) {
      const isKnown = this.active.has(problem.key);
      if (isKnown || problem.key === OFFLINE || this.seenOnce.has(problem.key)) {
        this.active.set(problem.key, problem);
        if (!isKnown) {
          change.added.push(problem);
        }
      }
    }
    this.seenOnce = new Set(now.keys());
    return change;
  }
}
