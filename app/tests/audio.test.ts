import { describe, expect, it } from 'vitest';
import { concat, frameFeatures, mix, noise, tone } from '../src/audio/dsp';
import { SoundEngine, embedExample, exampleAgreement, runBuffer, FRAME_SIZE } from '../src/audio/detectors';
import { SOUNDS } from '../src/core/catalog';

const SR = 48000;
const silence = (s: number) => noise(s, SR, 0.002, 7);
const allOn = Object.fromEntries(SOUNDS.map((s) => [s.code, true]));

function engine(extra: Partial<ConstructorParameters<typeof SoundEngine>[0]> = {}) {
  return new SoundEngine({ sampleRate: SR, enabled: allOn, sensitivity: 1, custom: [], ...extra });
}

/** Band-limited noise between lo and hi Hz (sum of random-phase partials), like steam hiss. */
function bandNoise(seconds: number, lo: number, hi: number, amp: number, seed = 3): Float32Array {
  const n = Math.round(seconds * SR);
  const out = new Float32Array(n);
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const partials = Array.from({ length: 120 }, () => ({ hz: lo + rnd() * (hi - lo), ph: rnd() * 2 * Math.PI }));
  for (const p of partials) for (let i = 0; i < n; i++) out[i] += Math.sin((2 * Math.PI * p.hz * i) / SR + p.ph);
  let max = 0;
  for (let i = 0; i < n; i++) max = Math.max(max, Math.abs(out[i]));
  for (let i = 0; i < n; i++) out[i] = (out[i] / max) * amp;
  return out;
}

/** Low-frequency thud with a fast decay, like a knuckle on a wooden door. */
function thud(): Float32Array {
  const t = bandNoise(0.06, 80, 900, 0.6, 11);
  for (let i = 0; i < t.length; i++) t[i] *= Math.exp(-i / (SR * 0.012));
  return t;
}

function codes(dets: { code: string }[]) {
  return [...new Set(dets.map((d) => d.code))];
}

/** Speech-like: a 140 Hz voice with harmonics that fall off, syllables of 200 ms. */
function speech(seconds: number): Float32Array {
  const n = Math.round(seconds * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = Math.sin(Math.PI * ((t * 5) % 1)) ** 2;
    let v = 0;
    for (let h = 1; h <= 12; h++) v += Math.sin(2 * Math.PI * 140 * h * t * (1 + 0.02 * Math.sin(t * 3))) / (h * h);
    out[i] = 0.3 * env * v;
  }
  return out;
}

describe('features', () => {
  it('finds the frequency of a pure tone and calls it tonal', () => {
    const f = frameFeatures(tone(3100, FRAME_SIZE / SR, SR), SR);
    expect(Math.abs(f.peakHz - 3100)).toBeLessThan(30);
    expect(f.flatness).toBeLessThan(0.05);
    expect(f.peakProminence).toBeGreaterThan(30);
  });

  it('calls white noise flat', () => {
    const f = frameFeatures(noise(FRAME_SIZE / SR, SR, 0.3), SR);
    expect(f.flatness).toBeGreaterThan(0.4);
  });
});

describe('built-in detectors on synthetic sounds', () => {
  it('detects a smoke alarm (T3 pattern at 3.1 kHz)', () => {
    const beep = () => mix(tone(3100, 0.5, SR, 0.4), noise(0.5, SR, 0.002));
    const gap = () => silence(0.5);
    const t3 = concat(beep(), gap(), beep(), gap(), beep(), silence(1.5));
    const dets = runBuffer(engine(), concat(silence(2), t3, t3), SR);
    expect(codes(dets)).toContain('smoke-alarm');
    expect(codes(dets)).not.toContain('cooker-whistle');
  });

  it('detects appliance beeps (microwave: three short beeps)', () => {
    const b = () => tone(2000, 0.25, SR, 0.3);
    const dets = runBuffer(engine(), concat(silence(2), b(), silence(0.25), b(), silence(0.25), b(), silence(1)), SR);
    expect(codes(dets)).toContain('appliance-beep');
    expect(codes(dets)).not.toContain('smoke-alarm');
  });

  it('counts pressure cooker whistles', () => {
    const whistle = () => mix(bandNoise(2.2, 1500, 6000, 0.3), tone(2900, 2.2, SR, 0.15));
    const e = engine();
    const dets = runBuffer(e, concat(silence(2), whistle(), silence(4), whistle(), silence(4), whistle(), silence(2)), SR);
    const w = dets.filter((d) => d.code === 'cooker-whistle');
    expect(w.length).toBe(3);
    expect(w[2].count).toBe(3);
  });

  it('detects knocking', () => {
    const hit = () => concat(thud(), silence(0.3));
    const dets = runBuffer(engine(), concat(silence(2), hit(), hit(), hit(), hit(), silence(1)), SR);
    expect(codes(dets)).toContain('knock');
  });

  it('stays quiet for normal speech', () => {
    const dets = runBuffer(engine(), concat(silence(1), speech(6)), SR);
    expect(codes(dets).filter((c) => c !== 'loud-sound')).toEqual([]);
  });

  it('respects sounds the person switched off', () => {
    const b = () => tone(2000, 0.25, SR, 0.3);
    const e = engine({ enabled: { ...allOn, 'appliance-beep': false } });
    const dets = runBuffer(e, concat(silence(2), b(), silence(0.25), b(), silence(0.25), b(), silence(1)), SR);
    expect(codes(dets)).not.toContain('appliance-beep');
  });
});

describe('custom sounds (few-shot)', () => {
  // A two-note "ding-dong" at 660/520 Hz with a decay, like many doorbells.
  const dingDong = (amp = 0.4) => {
    const note = (hz: number) => {
      const t = tone(hz, 0.6, SR, amp);
      for (let i = 0; i < t.length; i++) t[i] *= Math.exp(-i / (SR * 0.25));
      return t;
    };
    return concat(note(660), note(520));
  };

  it('learns a sound from examples and recognises it again', () => {
    const examples = [0.4, 0.3, 0.5].map((a) => embedExample(concat(silence(0.5), dingDong(a), silence(0.5)), SR)!);
    expect(examples.every(Boolean)).toBe(true);
    expect(exampleAgreement(examples.map((e) => e.embedding))).toBeGreaterThan(0.9);

    const e = engine({ custom: [{ id: 'bell', name: 'Our doorbell', embeddings: examples.map((x) => x.embedding), relay: false, urgent: false }] });
    const dets = runBuffer(e, concat(silence(2), dingDong(0.35), silence(1)), SR);
    expect(dets.find((d) => d.code === 'custom:bell')?.label).toBe('Our doorbell');
  });

  it('does not confuse a different sound with the taught one', () => {
    const examples = [0.4, 0.3, 0.5].map((a) => embedExample(concat(silence(0.5), dingDong(a), silence(0.5)), SR)!.embedding);
    const e = engine({ custom: [{ id: 'bell', name: 'Our doorbell', embeddings: examples, relay: false, urgent: false }] });
    const dets = runBuffer(e, concat(silence(2), tone(3100, 1.5, SR, 0.4), silence(1)), SR);
    expect(codes(dets)).not.toContain('custom:bell');
  });

  it('rejects an example that is too quiet to learn from', () => {
    expect(embedExample(silence(2), SR)).toBeNull();
  });
});
