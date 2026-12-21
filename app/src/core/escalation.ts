/**
 * Escalation ladder. When nobody acknowledges an alert, it gets louder and reaches more people.
 * Timers are injected so tests can run the whole ladder instantly.
 */
import type { EscalationStep } from './types';

export interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const realTimers: Timers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
};

export const DEFAULT_LADDER: EscalationStep[] = [
  { afterSec: 0, push: true, siren: false, sms: false },
  { afterSec: 45, push: true, siren: true, sms: false },
  { afterSec: 120, push: true, siren: true, sms: true },
];

/** After the last step, repeat it every this many seconds, at most this many times. */
export const REPEAT_EVERY_SEC = 180;
export const MAX_REPEATS = 5;

export type StepHandler = (stepIndex: number, step: EscalationStep, attempt: number) => void;

export class Escalation {
  private handles: unknown[] = [];
  private stopped = false;

  constructor(
    private readonly ladder: EscalationStep[],
    private readonly onStep: StepHandler,
    private readonly timers: Timers = realTimers,
  ) {
    if (ladder.length === 0) throw new Error('Escalation ladder needs at least one step');
  }

  start(): void {
    const steps = [...this.ladder].sort((a, b) => a.afterSec - b.afterSec);
    steps.forEach((step, index) => {
      const run = () => {
        if (!this.stopped) this.onStep(index, step, index);
      };
      if (step.afterSec <= 0) run();
      else this.handles.push(this.timers.setTimeout(run, step.afterSec * 1000));
    });
    const last = steps[steps.length - 1];
    for (let r = 1; r <= MAX_REPEATS; r++) {
      const at = (last.afterSec + r * REPEAT_EVERY_SEC) * 1000;
      this.handles.push(
        this.timers.setTimeout(() => {
          if (!this.stopped) this.onStep(steps.length - 1, last, steps.length - 1 + r);
        }, at),
      );
    }
  }

  stop(): void {
    this.stopped = true;
    this.handles.forEach((h) => this.timers.clearTimeout(h));
    this.handles = [];
  }

  get isStopped(): boolean {
    return this.stopped;
  }
}

/** Plain-language summary of a ladder for settings screens and docs. */
export function describeLadder(ladder: EscalationStep[]): string[] {
  return [...ladder]
    .sort((a, b) => a.afterSec - b.afterSec)
    .map((s) => {
      const what = [s.push && 'push to phones', s.siren && 'loud siren here', s.sms && 'SMS to backup numbers']
        .filter(Boolean)
        .join(' + ');
      return s.afterSec === 0 ? `At once: ${what}` : `After ${formatSeconds(s.afterSec)} with no answer: ${what}`;
    });
}

export function formatSeconds(sec: number): string {
  if (sec < 60) return `${sec} s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? `${m} min ${s} s` : `${m} min`;
}
