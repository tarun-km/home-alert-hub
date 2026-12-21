/**
 * Small, dependency-free signal processing: FFT, frame features and log-mel bands.
 * Runs on any phone or PC in plain JavaScript, offline, with no model download.
 */

/** In-place radix-2 FFT. re and im must have the same power-of-two length. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar;
        im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar;
        im[i + k] += ai;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

const hannCache = new Map<number, Float64Array>();
function hann(n: number): Float64Array {
  let w = hannCache.get(n);
  if (!w) {
    w = new Float64Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    hannCache.set(n, w);
  }
  return w;
}

/** Power spectrum (bins 0..n/2) of one frame. */
export function powerSpectrum(frame: Float32Array | Float64Array): Float64Array {
  const n = frame.length;
  const w = hann(n);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = frame[i] * w[i];
  fft(re, im);
  const out = new Float64Array(n / 2 + 1);
  for (let i = 0; i <= n / 2; i++) out[i] = (re[i] * re[i] + im[i] * im[i]) / n;
  return out;
}

export const MEL_BANDS = 32;

function hzToMel(hz: number) {
  return 2595 * Math.log10(1 + hz / 700);
}
function melToHz(mel: number) {
  return 700 * (10 ** (mel / 2595) - 1);
}

const melCache = new Map<string, { start: number; peak: number; end: number }[]>();
function melFilters(bins: number, sampleRate: number, bands = MEL_BANDS, fMin = 100, fMax = 8000) {
  const key = `${bins}:${sampleRate}:${bands}`;
  let f = melCache.get(key);
  if (f) return f;
  const top = Math.min(fMax, sampleRate / 2);
  const mels = Array.from({ length: bands + 2 }, (_, i) => hzToMel(fMin) + ((hzToMel(top) - hzToMel(fMin)) * i) / (bands + 1));
  const binOf = (hz: number) => Math.round((hz / (sampleRate / 2)) * (bins - 1));
  const edges = mels.map((m) => binOf(melToHz(m)));
  f = Array.from({ length: bands }, (_, b) => ({ start: edges[b], peak: Math.max(edges[b + 1], edges[b] + 1), end: Math.max(edges[b + 2], edges[b] + 2) }));
  melCache.set(key, f);
  return f;
}

export interface FrameFeatures {
  /** Level in dBFS (0 = full scale). */
  db: number;
  /** Spectral centroid in Hz, over 50 Hz - 8 kHz. */
  centroid: number;
  /** Spectral flatness 0..1: near 0 is a pure tone, near 1 is noise. */
  flatness: number;
  /** Strongest frequency in Hz. */
  peakHz: number;
  /** How far the peak stands above the median of the band 300-8000 Hz, in dB. */
  peakProminence: number;
  /** Share of energy (below 8 kHz) that is in 1-6 kHz. */
  highShare: number;
  /** Share of energy (below 8 kHz) that is below 1 kHz. */
  lowShare: number;
  /** log-mel band energies. */
  mel: Float64Array;
}

export function frameFeatures(frame: Float32Array | Float64Array, sampleRate: number): FrameFeatures {
  let sum = 0;
  for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
  const rms = Math.sqrt(sum / frame.length);
  const db = 20 * Math.log10(rms + 1e-9);

  const p = powerSpectrum(frame);
  const binHz = sampleRate / 2 / (p.length - 1);
  let total = 0;
  let weighted = 0;
  let high = 0;
  let low = 0;
  let logSum = 0;
  let count = 0;
  let peakBin = 0;
  let peakVal = 0;
  const lo = Math.max(1, Math.floor(300 / binHz));
  const hi = Math.min(p.length - 1, Math.floor(8000 / binHz));
  const band: number[] = [];
  // Phone microphones and real household sounds carry little above 8 kHz, so shares and the
  // centroid are measured on 50 Hz - 8 kHz.
  const top = Math.min(p.length - 1, Math.floor(8000 / binHz));
  for (let i = 1; i <= top; i++) {
    const hz = i * binHz;
    const v = p[i];
    if (hz < 50) continue;
    total += v;
    weighted += v * hz;
    if (hz >= 1000 && hz <= 6000) high += v;
    if (hz < 1000) low += v;
    if (i >= lo && i <= hi) {
      logSum += Math.log(v + 1e-20);
      count++;
      band.push(v);
      if (v > peakVal) {
        peakVal = v;
        peakBin = i;
      }
    }
  }
  const arith = count ? band.reduce((a, b) => a + b, 0) / count : 0;
  const geo = count ? Math.exp(logSum / count) : 0;
  band.sort((a, b) => a - b);
  const median = band.length ? band[Math.floor(band.length / 2)] : 0;

  const filters = melFilters(p.length, sampleRate);
  const mel = new Float64Array(filters.length);
  filters.forEach((f, b) => {
    let e = 0;
    for (let i = f.start; i <= f.end && i < p.length; i++) {
      const wgt = i <= f.peak ? (i - f.start) / Math.max(1, f.peak - f.start) : (f.end - i) / Math.max(1, f.end - f.peak);
      e += Math.max(0, wgt) * p[i];
    }
    mel[b] = Math.log10(e + 1e-12);
  });

  return {
    db,
    centroid: total ? weighted / total : 0,
    flatness: arith ? geo / arith : 1,
    peakHz: peakBin * binHz,
    peakProminence: 10 * Math.log10((peakVal + 1e-20) / (median + 1e-20)),
    highShare: total ? high / total : 0,
    lowShare: total ? low / total : 0,
    mel,
  };
}

/** Synthesis helpers, used by tests and by the in-app "simulate a sound" demo. */
export function tone(hz: number, seconds: number, sampleRate: number, amp = 0.5): Float32Array {
  const n = Math.round(seconds * sampleRate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = amp * Math.sin((2 * Math.PI * hz * i) / sampleRate);
  return out;
}

export function noise(seconds: number, sampleRate: number, amp = 0.05, seed = 1): Float32Array {
  const n = Math.round(seconds * sampleRate);
  const out = new Float32Array(n);
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    out[i] = amp * ((s / 4294967296) * 2 - 1);
  }
  return out;
}

export function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function mix(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(Math.max(a.length, b.length));
  for (let i = 0; i < out.length; i++) out[i] = (a[i] ?? 0) + (b[i] ?? 0);
  return out;
}
