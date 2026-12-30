import type { API, PlatformAccessory } from 'homebridge';
import { NasAccessory } from './accessory.js';
import type { NasSettings } from './config.js';
import { needsUser } from './nas.js';
import type { Log, Nas, Status } from './nas.js';
import { ProblemList, findProblems, offlineProblem } from './problem.js';
import type { HotSince } from './problem.js';
import { describe, fanText } from './values.js';

const MINUTE_MS = 60_000;
export const READ_MS = MINUTE_MS;
/** After a wrong login, the plugin waits. Otherwise the NAS would lock it out. */
export const REFUSED_MS = 30 * MINUTE_MS;
/** A restart of the NAS or a short break in the network is not worth a message. */
export const SILENT_MS = 5 * MINUTE_MS;
export const OFFLINE_MS = 10 * MINUTE_MS;

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Reads one NAS again and again and shows it in the Home app. */
export class NasDevice {
  private readonly shown: NasAccessory;
  private readonly problems: ProblemList;
  /** Since when a temperature has been too high without a break. */
  private readonly hotSince: HotSince = new Map();
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;
  private isFirst = true;
  /** Since when the NAS does not answer. */
  private failing: number | undefined;
  private lastFailure = '';
  private readonly noted = new Set<string>();

  constructor(api: API, accessory: PlatformAccessory, private readonly settings: NasSettings, private readonly nas: Nas, private readonly log: Log) {
    this.shown = new NasAccessory(api, accessory, settings);
    this.problems = new ProblemList(this.shown.known);
  }

  get uuid(): string {
    return this.shown.accessory.UUID;
  }

  start(): void {
    void this.poll();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.nas.close();
    this.shown.stop();
  }

  private async poll(): Promise<void> {
    let pause = READ_MS;
    try {
      const status = await this.nas.read();
      if (this.stopped) {
        return;
      }
      this.success(status);
    } catch (error) {
      if (this.stopped) {
        return;
      }
      pause = needsUser(error) ? REFUSED_MS : READ_MS;
      this.failure(error, pause);
    }
    this.timer = setTimeout(() => void this.poll(), pause);
  }

  private success(status: Status): void {
    const { language } = this.settings;
    if (this.failing !== undefined) {
      this.failing = undefined;
      this.lastFailure = '';
      this.log.info('The NAS answers again.');
    }
    const found = findProblems(status, this.settings, this.problems.keys, language, this.hotSince, Date.now());
    const { added, gone } = this.problems.update(found, status);
    this.shown.update(status, this.problems.all, added.length > 0);
    const lines = [...describe(status, 'en').map(({ name, text }) => `${name} ${text}`), fanText(status, 'en')].filter(line => line !== undefined);
    if (this.isFirst) {
      this.isFirst = false;
      this.log.info(`${status.model}${status.version ? `, version ${status.version}` : ''}: ${lines.join('; ')}.`);
    } else {
      this.log.debug(`${lines.join('; ')}.`);
    }
    for (const note of status.notes.filter(item => !this.noted.has(item))) {
      this.noted.add(note);
      this.log.debug(note);
    }
    added.forEach(({ text }) => this.log.warn(`Problem: ${text}.`));
    gone.forEach(({ text }) => this.log.info(`Solved: ${text}.`));
  }

  private failure(error: unknown, pause: number): void {
    const { offline, language } = this.settings;
    const now = Date.now();
    // Nobody knows what the temperature did meanwhile, so it has to be too high for ten minutes again.
    this.hotSince.clear();
    this.failing ??= now;
    const message = reason(error);
    if (message === this.lastFailure) {
      this.log.debug(message);
    } else {
      this.lastFailure = message;
      const hint = needsUser(error) ? ` Correct it in the plugin settings and restart Homebridge. So that the NAS does not lock out the plugin, it only tries again in ${pause / MINUTE_MS} minutes.` : '';
      this.log.warn(`${message}${hint}`);
    }
    const duration = now - this.failing;
    if (duration >= SILENT_MS || needsUser(error)) {
      this.shown.silence();
    }
    if (offline && duration >= OFFLINE_MS) {
      const { added } = this.problems.update([offlineProblem(language)], undefined);
      if (added.length > 0) {
        added.forEach(({ text }) => this.log.warn(`Problem: ${text}.`));
        this.shown.showProblems(this.problems.all, true);
      }
    }
  }
}
