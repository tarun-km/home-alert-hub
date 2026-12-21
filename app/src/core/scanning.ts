/**
 * Switch access. People who cannot use a touch screen use one or two switches (a button,
 * a sip-puff tube, a head switch). Switch interfaces appear to the device as key presses,
 * so every key counts as a switch.
 *
 * - direct: any switch press raises the call. One press, one job.
 * - scan:   the highlight moves by itself; a press picks the highlighted item.
 * - step:   switch 1 (Space, Tab, arrow) moves; switch 2 (Enter) picks.
 *
 * A press filter handles tremor and spasms: presses closer together than `debounceMs`
 * are ignored, and with `holdMs` a switch must be held that long to count.
 */

export interface PressFilterOptions {
  debounceMs: number;
  holdMs: number;
}

/** Turns raw down/up signals into accepted presses. Time is passed in, so it is testable. */
export class PressFilter {
  private downAt: number | null = null;
  private lastAccepted = -Infinity;

  constructor(private opts: PressFilterOptions) {}

  update(opts: PressFilterOptions) {
    this.opts = opts;
  }

  /** Returns true when this down event is accepted as a press (holdMs = 0). */
  down(now: number): boolean {
    if (this.downAt !== null) return false; // key repeat while held
    this.downAt = now;
    if (this.opts.holdMs > 0) return false;
    return this.accept(now);
  }

  /** Returns true when this up event completes an accepted hold press. */
  up(now: number): boolean {
    const started = this.downAt;
    this.downAt = null;
    if (started === null || this.opts.holdMs <= 0) return false;
    if (now - started < this.opts.holdMs) return false;
    return this.accept(now);
  }

  /** Progress of a hold press, 0..1, for a visible ring. */
  holdProgress(now: number): number {
    if (this.downAt === null || this.opts.holdMs <= 0) return 0;
    return Math.min(1, (now - this.downAt) / this.opts.holdMs);
  }

  private accept(now: number): boolean {
    if (now - this.lastAccepted < this.opts.debounceMs) return false;
    this.lastAccepted = now;
    return true;
  }
}

export interface ScanState {
  index: number;
  cycles: number;
}

/**
 * Auto-scan over `count` items. After `idleCycles` full cycles with no press, it parks on
 * item 0 (the call button), so the most important choice is always one press away.
 */
export class Scanner {
  state: ScanState = { index: 0, cycles: 0 };
  parked = false;

  constructor(
    private count: number,
    private idleCycles = 2,
  ) {}

  setCount(count: number) {
    this.count = Math.max(1, count);
    if (this.state.index >= this.count) this.state = { index: 0, cycles: 0 };
  }

  tick(): ScanState {
    if (this.parked) return this.state;
    const next = (this.state.index + 1) % this.count;
    const cycles = next === 0 ? this.state.cycles + 1 : this.state.cycles;
    this.state = { index: next, cycles };
    if (cycles >= this.idleCycles && next === 0) this.parked = true;
    return this.state;
  }

  /** Step scanning: move one item. */
  step(): ScanState {
    this.parked = false;
    this.state = { index: (this.state.index + 1) % this.count, cycles: 0 };
    return this.state;
  }

  /** A press: returns the picked index and restarts scanning at the top. */
  pick(): number {
    const picked = this.state.index;
    this.reset();
    return picked;
  }

  reset() {
    this.state = { index: 0, cycles: 0 };
    this.parked = false;
  }

  /** Any press while parked wakes the scanner without picking, except item 0 which is picked. */
  wake() {
    this.parked = false;
  }
}

/** Dwell selection for eye-gaze and head-pointer users. */
export class Dwell {
  private target: string | null = null;
  private since = 0;

  constructor(private dwellMs: number) {}

  setDwell(ms: number) {
    this.dwellMs = ms;
  }

  /** Call on every pointer move with the item under the pointer. Returns the item when dwell completes. */
  over(target: string | null, now: number): string | null {
    if (target !== this.target) {
      this.target = target;
      this.since = now;
      return null;
    }
    if (target && now - this.since >= this.dwellMs) {
      this.since = now + 1e9; // fire once until the pointer leaves
      return target;
    }
    return null;
  }

  progress(now: number): number {
    if (!this.target) return 0;
    return Math.max(0, Math.min(1, (now - this.since) / this.dwellMs));
  }

  get current(): string | null {
    return this.target;
  }
}
