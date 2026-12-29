import type { Language, Status } from './nas.js';
import { nameOf, stateText } from './texts.js';

/** Something is wrong. The text is for the log and the settings page. */
export interface Problem {
  /** The part before the colon says which part of the NAS it belongs to. */
  key: string;
  text: string;
}

/** So much space has to be free again until a full volume is forgotten. */
const FULL_MARGIN = 2;

export interface Limits {
  /** A volume counts as full from this percentage. Undefined: never. */
  full: number | undefined;
}

/** What is wrong right now. */
export function findProblems(status: Status, { full }: Limits, active: ReadonlySet<string>, language: Language): Problem[] {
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
