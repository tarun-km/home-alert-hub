/**
 * Alarm and feedback sounds, synthesised with Web Audio: no audio files, works offline,
 * and the patterns are easy to change for the A/B alarm experiment.
 *
 * A: rising siren, continuous.          (classic, hard to sleep through)
 * B: triple pulses that get louder each cycle, with the alert spoken in between.
 */
import type { AlarmVariant } from '../core/types';

let ctx: AudioContext | null = null;

export function audioContext(): AudioContext {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
  }
  return ctx;
}

/** Call from a tap so the browser lets the alarm play later without one. */
export async function unlockAudio(): Promise<boolean> {
  try {
    const c = audioContext();
    // Some devices never answer resume() (no audio output, or no tap yet). Never wait for them:
    // setup and calls must go on without sound.
    if (c.state !== 'running') await Promise.race([c.resume(), new Promise((r) => setTimeout(r, 700))]);
    // A silent blip keeps some WebViews from suspending again.
    const g = c.createGain();
    g.gain.value = 0;
    const o = c.createOscillator();
    o.connect(g).connect(c.destination);
    o.start();
    o.stop(c.currentTime + 0.05);
    return c.state === 'running';
  } catch {
    return false;
  }
}

export function audioUnlocked(): boolean {
  return !!ctx && ctx.state === 'running';
}

interface Running {
  stop(): void;
}

let alarm: Running | null = null;
let siren: Running | null = null;

function startPattern(variant: AlarmVariant, volume: number, onCycle?: (cycle: number) => void): Running {
  const c = audioContext();
  void c.resume();
  const master = c.createGain();
  master.gain.value = Math.max(0.05, Math.min(1, volume));
  const comp = c.createDynamicsCompressor();
  master.connect(comp).connect(c.destination);
  let stopped = false;
  let cycle = 0;
  const timers: ReturnType<typeof setTimeout>[] = [];

  const sweep = (at: number) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(650, at);
    o.frequency.exponentialRampToValueAtTime(1500, at + 1.1);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.9, at + 0.05);
    g.gain.setValueAtTime(0.9, at + 1.05);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 1.2);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + 1.25);
  };

  const pulse = (at: number, level: number) => {
    for (let i = 0; i < 3; i++) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'square';
      o.frequency.value = 2000;
      const t0 = at + i * 0.32;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(level, t0 + 0.02);
      g.gain.setValueAtTime(level, t0 + 0.18);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      o.connect(g).connect(master);
      o.start(t0);
      o.stop(t0 + 0.25);
    }
  };

  const tick = () => {
    if (stopped) return;
    const at = c.currentTime + 0.02;
    if (variant === 'A') {
      sweep(at);
      timers.push(setTimeout(tick, 1250));
    } else {
      pulse(at, Math.min(1, 0.35 + cycle * 0.15));
      timers.push(setTimeout(tick, 2600));
    }
    onCycle?.(cycle++);
  };
  tick();

  return {
    stop() {
      stopped = true;
      timers.forEach(clearTimeout);
      master.gain.setTargetAtTime(0, c.currentTime, 0.05);
      setTimeout(() => master.disconnect(), 300);
    },
  };
}

/** Caregiver alarm: runs until stopAlarm(). */
export function startAlarm(variant: AlarmVariant, volume: number, onCycle?: (cycle: number) => void): void {
  stopAlarm();
  try {
    alarm = startPattern(variant, volume, onCycle);
  } catch {
    alarm = null;
  }
}

export function stopAlarm(): void {
  alarm?.stop();
  alarm = null;
}

/** Local siren on the person's device, an escalation step to wake someone in the house. */
export function setSiren(on: boolean): void {
  if (on && !siren) {
    try {
      siren = startPattern('A', 1);
    } catch {
      siren = null;
    }
  } else if (!on && siren) {
    siren.stop();
    siren = null;
  }
}

/** Short, friendly two-note chimes for feedback: "sent" goes up, "coming" goes up twice. */
export function chime(kind: 'sent' | 'coming' | 'tap' | 'error'): void {
  try {
    const c = audioContext();
    void c.resume();
    const notes: Record<typeof kind, number[]> = {
      sent: [660, 880],
      coming: [660, 880, 1320],
      tap: [880],
      error: [440, 330],
    };
    notes[kind].forEach((hz, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.value = hz;
      const t0 = c.currentTime + i * 0.16;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.4, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
      o.connect(g).connect(c.destination);
      o.start(t0);
      o.stop(t0 + 0.32);
    });
  } catch {
    /* no audio output: visual feedback still shows */
  }
}
