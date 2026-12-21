/**
 * On-device sound detectors.
 *
 * Built-in detectors are rule-based on spectral features: they need no download, work offline
 * and are explainable, which matters when a deaf person has to trust them. They were designed
 * from the acoustic shape of each sound and tested on synthetic signals; they must be tuned on
 * real recordings from Indian homes (see docs/sound-detection.md). For any sound that differs
 * between homes (doorbells, a ventilator's alarm) the person teaches it with 3-5 examples.
 */
import { frameFeatures, MEL_BANDS, type FrameFeatures } from './dsp';
import type { CustomSound } from '../core/types';

export const FRAME_SIZE = 2048;

export interface Detection {
  code: string;
  label?: string;
  score: number;
  at: number;
  /** For the cooker whistle: whistles counted so far. */
  count?: number;
}

export interface EngineOptions {
  sampleRate: number;
  enabled: Record<string, boolean>;
  /** 0.5 (fewer, surer alerts) .. 2 (more alerts, more false ones). */
  sensitivity: number;
  custom: CustomSound[];
}

interface Pulse {
  start: number;
  end: number;
  hz: number;
}

/** Follows the background level slowly so detectors react to sounds that stand out. */
class NoiseFloor {
  value = -70;
  private warm = 0;
  update(db: number, frameSec: number) {
    this.warm++;
    if (this.warm < 5) {
      this.value = this.warm === 1 ? db : Math.min(this.value, db);
      return;
    }
    // Fall quickly, rise slowly (about 3 dB per second).
    if (db < this.value) this.value += (db - this.value) * 0.3;
    else this.value += Math.min(db - this.value, 3 * frameSec);
    this.value = Math.max(-90, this.value);
  }
}

export class SoundEngine {
  readonly floor = new NoiseFloor();
  level = -90;
  /** Recent frame features, for custom-sound matching and the live meter. */
  private history: { t: number; f: FrameFeatures; active: boolean }[] = [];
  private pulses: Pulse[] = [];
  private currentPulse: Pulse | null = null;
  private whistleRun = { start: -1, last: -1, counted: false };
  private lastWhistleEnd = -Infinity;
  private whistleCount = 0;
  private onsets: number[] = [];
  private pendingHit: { t: number; db: number } | null = null;
  private chimes: { t: number; hz: number }[] = [];
  private loudSince = -1;
  private lastFired = new Map<string, number>();
  private prevDb = -90;
  private frameSec: number;

  constructor(private opts: EngineOptions) {
    this.frameSec = FRAME_SIZE / opts.sampleRate;
  }

  update(opts: Partial<EngineOptions>) {
    this.opts = { ...this.opts, ...opts };
    this.frameSec = FRAME_SIZE / this.opts.sampleRate;
  }

  resetWhistles() {
    this.whistleCount = 0;
  }

  get whistles(): number {
    return this.whistleCount;
  }

  /** Margin above the background a sound needs, in dB. Higher sensitivity, smaller margin. */
  private get margin(): number {
    return 14 / Math.max(0.5, this.opts.sensitivity);
  }

  private on(code: string): boolean {
    return this.opts.enabled[code] !== false;
  }

  private fire(code: string, t: number, cooldownSec: number, score: number, extra: Partial<Detection> = {}): Detection | null {
    const last = this.lastFired.get(code) ?? -Infinity;
    if (t - last < cooldownSec) return null;
    this.lastFired.set(code, t);
    return { code, score: Math.max(0, Math.min(1, score)), at: t, ...extra };
  }

  /** Process one frame of FRAME_SIZE samples captured at time t (seconds). */
  process(frame: Float32Array, t: number): Detection[] {
    const f = frameFeatures(frame, this.opts.sampleRate);
    this.level = f.db;
    const loudEnough = f.db > this.floor.value + this.margin && f.db > -65;
    this.history.push({ t, f, active: loudEnough });
    if (this.history.length > 120) this.history.shift();
    const out: Detection[] = [];
    const push = (d: Detection | null) => d && out.push(d);

    const smoke = this.tonalPulses(f, t, loudEnough);
    if (this.on('smoke-alarm')) push(smoke);
    if (!smoke && this.on('appliance-beep')) push(this.applianceBeep(t));
    if (this.on('cooker-whistle')) push(this.cookerWhistle(f, t, loudEnough, !!smoke));
    if (this.on('knock')) push(this.knock(f, t, loudEnough, attackDb(frame)));
    if (this.on('doorbell')) push(this.doorbell(f, t, loudEnough));
    if (this.on('loud-sound')) push(this.loud(f, t));
    out.push(...this.custom(t));

    // Learn the background only from frames that are not part of a sound.
    if (!loudEnough || f.db < this.floor.value + 6) this.floor.update(f.db, this.frameSec);
    this.prevDb = f.db;
    return out;
  }

  // ---- tonal pulses: smoke / CO alarms and appliance beeps ----
  private tonalPulses(f: FrameFeatures, t: number, loud: boolean): Detection | null {
    const s = this.opts.sensitivity;
    const tonal = loud && f.peakProminence > 22 / s && f.flatness < 0.2 && f.peakHz > 900 && f.peakHz < 5000;
    if (tonal) {
      if (this.currentPulse && Math.abs(f.peakHz - this.currentPulse.hz) / this.currentPulse.hz < 0.08) {
        this.currentPulse.end = t + this.frameSec;
      } else {
        this.closePulse();
        this.currentPulse = { start: t, end: t + this.frameSec, hz: f.peakHz };
      }
    } else this.closePulse();
    this.pulses = this.pulses.filter((p) => t - p.end < 6);

    // Smoke and CO alarms: 2.7-3.8 kHz, pulses of 0.2-1 s in a steady rhythm (T3 / T4 patterns).
    const smokePulses = this.pulses.filter((p) => p.hz > 2600 && p.hz < 3900 && p.end - p.start >= 0.2 && p.end - p.start <= 1.1);
    const needed = s >= 1.5 ? 2 : 3;
    if (smokePulses.length >= needed) {
      const gaps = smokePulses.slice(1).map((p, i) => p.start - smokePulses[i].end);
      if (gaps.every((g) => g > 0.15 && g < 2)) return this.fire('smoke-alarm', t, 8, 0.6 + 0.1 * smokePulses.length);
    }
    // Some alarms sound continuously.
    const cur = this.currentPulse;
    if (cur && cur.hz > 2600 && cur.hz < 3900 && cur.end - cur.start > 3) return this.fire('smoke-alarm', t, 8, 0.8);
    return null;
  }

  private closePulse() {
    if (this.currentPulse) {
      if (this.currentPulse.end - this.currentPulse.start >= this.frameSec * 1.5 - 1e-6) this.pulses.push(this.currentPulse);
      this.currentPulse = null;
    }
  }

  private applianceBeep(t: number): Detection | null {
    const beeps = this.pulses.filter((p) => t - p.end < 5 && p.end - p.start <= 1.2 && !(p.hz > 2600 && p.hz < 3900));
    if (beeps.length < (this.opts.sensitivity >= 1.5 ? 2 : 3)) return null;
    const ref = beeps[beeps.length - 1].hz;
    const same = beeps.filter((p) => Math.abs(p.hz - ref) / ref < 0.1);
    if (same.length < (this.opts.sensitivity >= 1.5 ? 2 : 3)) return null;
    const d = this.fire('appliance-beep', t, 10, 0.5 + 0.1 * same.length);
    if (d) this.pulses = [];
    return d;
  }

  // ---- pressure cooker whistle: loud, high, hissy, 1-6 s long ----
  private cookerWhistle(f: FrameFeatures, t: number, loud: boolean, smoke: boolean): Detection | null {
    const s = this.opts.sensitivity;
    const whistleFrame = loud && !smoke && f.highShare > 0.55 && f.centroid > 1700 && f.lowShare < 0.25;
    const run = this.whistleRun;
    if (whistleFrame) {
      if (run.start < 0 || t - run.last > this.frameSec * 3) {
        if (t - this.lastWhistleEnd < 1.5 && run.start >= 0) {
          // A short dropout inside one whistle: keep the same run.
        } else {
          run.start = t;
          run.counted = false;
        }
      }
      run.last = t;
      const minSec = 1.2 / Math.min(1.5, s);
      if (!run.counted && t - run.start >= minSec) {
        run.counted = true;
        this.whistleCount++;
        return this.fire('cooker-whistle', t, 0, 0.75, { count: this.whistleCount });
      }
    } else if (run.start >= 0 && t - run.last > this.frameSec * 3) {
      if (run.counted) this.lastWhistleEnd = run.last;
      run.start = -1;
    }
    return null;
  }

  // ---- knocking: three or more short, sharp hits ----
  private knock(f: FrameFeatures, t: number, loud: boolean, attack: number): Detection | null {
    const jump = f.db - this.prevDb;
    // A hit rises within a few milliseconds and dies away within about 130 ms.
    // Speech and chimes rise more slowly and last longer.
    const sens = Math.max(0.75, this.opts.sensitivity);
    if (loud && jump > 12 / sens && attack > 18 / sens && f.centroid < 3500) {
      this.pendingHit = { t, db: f.db };
    } else if (this.pendingHit) {
      if (f.db < this.pendingHit.db - 10) {
        const last = this.onsets[this.onsets.length - 1];
        if (last === undefined || this.pendingHit.t - last > 0.1) this.onsets.push(this.pendingHit.t);
        this.pendingHit = null;
      } else if (t - this.pendingHit.t > this.frameSec * 3.5) this.pendingHit = null;
    }
    this.onsets = this.onsets.filter((x) => t - x < 2.5);
    if (this.onsets.length >= 3) {
      const gaps = this.onsets.slice(1).map((x, i) => x - this.onsets[i]);
      if (gaps.every((g) => g >= 0.1 && g <= 0.9)) {
        const d = this.fire('knock', t, 6, 0.55 + 0.1 * this.onsets.length);
        if (d) this.onsets = [];
        return d;
      }
    }
    return null;
  }

  // ---- doorbell (beta): two chime tones in a row, 400-2500 Hz ----
  private doorbell(f: FrameFeatures, t: number, loud: boolean): Detection | null {
    const jump = f.db - this.prevDb;
    if (loud && jump > 8 && f.peakProminence > 15 && f.peakHz > 400 && f.peakHz < 2500) {
      const last = this.chimes[this.chimes.length - 1];
      if (!last || t - last.t > 0.2) this.chimes.push({ t, hz: f.peakHz });
    }
    this.chimes = this.chimes.filter((c) => t - c.t < 2);
    if (this.chimes.length >= 2) {
      const [a, b] = this.chimes.slice(-2);
      const ratio = Math.max(a.hz, b.hz) / Math.min(a.hz, b.hz);
      if (ratio > 1.1 && b.t - a.t > 0.2) {
        const d = this.fire('doorbell', t, 6, 0.55);
        if (d) this.chimes = [];
        return d;
      }
    }
    return null;
  }

  // ---- anything very loud for half a second ----
  private loud(f: FrameFeatures, t: number): Detection | null {
    const threshold = Math.max(this.floor.value + 25 / this.opts.sensitivity, -28);
    if (f.db > threshold) {
      if (this.loudSince < 0) this.loudSince = t;
      if (t - this.loudSince >= 0.5) return this.fire('loud-sound', t, 10, 0.6);
    } else this.loudSince = -1;
    return null;
  }

  // ---- custom sounds taught by the person ----
  private custom(t: number): Detection[] {
    if (!this.opts.custom.length || this.history.length < 6) return [];
    const last = this.history[this.history.length - 1];
    if (!last.active) return [];
    const out: Detection[] = [];
    for (const sound of this.opts.custom) {
      const win = this.history.slice(-24).filter((h) => h.active);
      if (win.length < 3) continue;
      const emb = embedFrames(win.map((h) => h.f.mel));
      const score = Math.max(...sound.embeddings.map((e) => cosine(e, emb)));
      if (score >= customThreshold(this.opts.sensitivity)) {
        const d = this.fire('custom:' + sound.id, t, 5, score, { label: sound.name });
        if (d) out.push(d);
      }
    }
    return out;
  }
}

/** Steepest rise between consecutive 5 ms blocks inside a frame, in dB. Knocks are steep. */
export function attackDb(frame: Float32Array, block = 256): number {
  let prev: number | null = null;
  let best = 0;
  for (let i = 0; i + block <= frame.length; i += block) {
    let e = 0;
    for (let j = i; j < i + block; j++) e += frame[j] * frame[j];
    const db = 10 * Math.log10(e / block + 1e-12);
    if (prev !== null) best = Math.max(best, db - prev);
    prev = db;
  }
  return best;
}

export function customThreshold(sensitivity: number): number {
  return Math.min(0.97, Math.max(0.8, 0.92 - 0.06 * (sensitivity - 1)));
}

/** Embedding for few-shot matching: per-band mean and spread of log-mel, gain-normalised, unit length. */
export function embedFrames(frames: Float64Array[]): number[] {
  const n = frames.length;
  const mean = new Array(MEL_BANDS).fill(0);
  const sd = new Array(MEL_BANDS).fill(0);
  for (const m of frames) for (let b = 0; b < MEL_BANDS; b++) mean[b] += m[b] / n;
  for (const m of frames) for (let b = 0; b < MEL_BANDS; b++) sd[b] += (m[b] - mean[b]) ** 2 / n;
  const avg = mean.reduce((a, b) => a + b, 0) / MEL_BANDS;
  const v = [...mean.map((x) => x - avg), ...sd.map((x) => Math.sqrt(x) * 0.5)];
  const norm = Math.sqrt(v.reduce((a, b) => a + b * b, 0)) || 1;
  return v.map((x) => x / norm);
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na * nb) || 1);
}

/**
 * Turns one recorded example (a few seconds) into an embedding, using only its loud part.
 * Returns null when the example is too quiet to learn from.
 */
export function embedExample(samples: Float32Array, sampleRate: number): { embedding: number[]; activeSec: number; peakDb: number } | null {
  const frames: FrameFeatures[] = [];
  for (let i = 0; i + FRAME_SIZE <= samples.length; i += FRAME_SIZE) frames.push(frameFeatures(samples.subarray(i, i + FRAME_SIZE), sampleRate));
  if (frames.length < 3) return null;
  const dbs = frames.map((f) => f.db).sort((a, b) => a - b);
  const floor = dbs[Math.floor(dbs.length * 0.2)];
  const peakDb = dbs[dbs.length - 1];
  if (peakDb - floor < 8 || peakDb < -60) return null;
  const active = frames.filter((f) => f.db > floor + Math.max(6, (peakDb - floor) * 0.4));
  if (active.length < 2) return null;
  return {
    embedding: embedFrames(active.slice(0, 24).map((f) => f.mel)),
    activeSec: (active.length * FRAME_SIZE) / sampleRate,
    peakDb,
  };
}

/** How alike the examples are (0..1). Low agreement means the person should re-record. */
export function exampleAgreement(embeddings: number[][]): number {
  if (embeddings.length < 2) return 1;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < embeddings.length; i++)
    for (let j = i + 1; j < embeddings.length; j++) {
      sum += cosine(embeddings[i], embeddings[j]);
      n++;
    }
  return sum / n;
}

/** Runs a whole buffer through an engine: used by tests and the teach-a-sound check. */
export function runBuffer(engine: SoundEngine, samples: Float32Array, sampleRate: number, t0 = 0): Detection[] {
  const out: Detection[] = [];
  for (let i = 0; i + FRAME_SIZE <= samples.length; i += FRAME_SIZE) {
    out.push(...engine.process(samples.subarray(i, i + FRAME_SIZE), t0 + i / sampleRate));
  }
  return out;
}
